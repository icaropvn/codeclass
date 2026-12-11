import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  BadRequestException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../platform/database/prisma.service';
import {
  activityContentVersion,
  legacyActivityContentVersion,
  previousActivityContentVersion,
  previousStarterActivityContentVersion,
} from '../../../platform/activity-content-version';
import { activeTimeSnapshot } from '../../progress/application/active-time.service';
import {
  POINTS_PER_ACTIVITY,
  XP_PER_ACTIVITY,
} from '../../progress/application/rewards';
import { recordDailyActivity } from '../../assessments/daily-challenges';
import { awardAchievements } from '../../assessments/achievements';
import { ContentAccessService } from '../../plans/application/content-access.service';
import { publicCodeExample } from '../../learning/application/public-code-examples';
import type { BrowserReport } from './browser-validation';

import {
  deferredAssessmentGrading,
  gradingCapacity,
  gradingOccupancy,
  saturatedGradingUsers,
} from '../../execution/application/queue-admission';

const responseFields = {
  id: true,
  requestKey: true,
  sourceCode: true,
  status: true,
  feedback: true,
  browserValidation: true,
  createdAt: true,
} as const;

@Injectable()
export class SubmissionsService {
  private readonly capacity = gradingCapacity();
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ContentAccessService) private readonly access: ContentAccessService,
  ) {}

  private async requireActivity(
    userId: string,
    trackId: string,
    activityId: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    await this.access.require(userId, trackId, activityId, db);
    const activity = await db.activity.findFirst({
      where: {
        id: activityId,
        trackId,
        kind: 'CODING',
        published: true,
        track: { published: true },
      },
      select: {
        id: true,
        slug: true,
        title: true,
        content: true,
        starterCode: true,
        gradingRevision: true,
        versionSecret: true,
        track: { select: { title: true, slug: true } },
      },
    });
    if (!activity) throw new NotFoundException('Atividade não encontrada.');
    return activity;
  }

  private async existing(
    userId: string,
    requestKey: string,
    activityId: string,
    sourceCode: string,
    contentVersion: string,
    db: Prisma.TransactionClient = this.prisma,
    browserReport?: BrowserReport,
  ) {
    const existing = await db.submission.findUnique({
      where: { userId_requestKey: { userId, requestKey } },
      select: {
        ...responseFields,
        rewardEligible: true,
        activityId: true,
        activityContentSnapshot: true,
        starterCodeSnapshot: true,
        contentVersionSnapshot: true,
        gradingRevision: true,
      },
    });
    if (!existing) return null;
    const browser = existing.browserValidation as
      (BrowserReport & { comparison: string }) | null;
    if (
      !existing.rewardEligible ||
      existing.activityId !== activityId ||
      existing.sourceCode !== sourceCode ||
      (browserReport
        ? browser?.outcome !== browserReport.outcome ||
          browser.stdout !== browserReport.stdout ||
          browser.stderr !== browserReport.stderr
        : browser !== null) ||
      (existing.activityContentSnapshot !== null &&
        existing.contentVersionSnapshot !== contentVersion &&
        previousStarterActivityContentVersion(
          activityId,
          existing.activityContentSnapshot,
          existing.gradingRevision,
          existing.starterCodeSnapshot,
        ) !== contentVersion &&
        previousActivityContentVersion(
          activityId,
          existing.activityContentSnapshot,
          existing.gradingRevision,
        ) !== contentVersion &&
        legacyActivityContentVersion(
          activityId,
          existing.activityContentSnapshot,
        ) !== contentVersion)
    )
      throw new ConflictException(
        'Chave de envio já utilizada para outra tentativa.',
      );
    return {
      id: existing.id,
      requestKey: existing.requestKey,
      sourceCode: existing.sourceCode,
      status: existing.status,
      feedback: existing.feedback,
      browserValidation: existing.browserValidation,
      createdAt: existing.createdAt,
    };
  }

  async record(
    userId: string,
    trackId: string,
    activityId: string,
    requestKey: string,
    sourceCode: string,
    contentVersion: string,
    activeTimeReliable = false,
    browserReport?: BrowserReport,
  ) {
    if (
      browserReport &&
      [browserReport.stdout, browserReport.stderr].some(
        (value) =>
          value.includes('\0') || Buffer.from(value).toString('utf8') !== value,
      )
    )
      throw new BadRequestException('Saída do navegador inválida.');
    try {
      return await this.access.transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
          const activity = await this.requireActivity(
            userId,
            trackId,
            activityId,
            tx,
          );
          const existing = await this.existing(
            userId,
            requestKey,
            activityId,
            sourceCode,
            contentVersion,
            tx,
            browserReport,
          );
          if (existing) return existing;
          const cases =
            activity.gradingRevision === null
              ? []
              : await tx.activityTestCase.findMany({
                  where: { activityId, revision: activity.gradingRevision },
                  orderBy: { position: 'asc' },
                  select: { position: true, stdin: true, expectedOutput: true },
                });
          if (
            activityContentVersion(
              activity.versionSecret,
              activity.id,
              activity.title,
              activity.content,
              activity.gradingRevision,
              activity.starterCode,
              cases,
            ) !== contentVersion
          )
            throw new ConflictException('A atividade foi alterada.');
          if (activity.gradingRevision !== null && cases.length === 0)
            throw new ServiceUnavailableException(
              'Casos de avaliação indisponíveis.',
            );
          const example =
            browserReport &&
            publicCodeExample(activity.track.slug, activity.slug);
          if (browserReport && !example)
            throw new BadRequestException(
              'Esta atividade não possui um exemplo público.',
            );
          const browserValidation =
            browserReport && example
              ? {
                  ...browserReport,
                  ...example,
                  comparison:
                    browserReport.outcome === 'EXITED' &&
                    browserReport.stdout === example.expectedOutput
                      ? 'MATCH'
                      : 'MISMATCH',
                }
              : undefined;
          const status = browserValidation
            ? ({
                EXITED:
                  browserValidation.comparison === 'MATCH'
                    ? 'ACCEPTED'
                    : 'WRONG_ANSWER',
                COMPILATION_ERROR: 'COMPILATION_ERROR',
                RUNTIME_ERROR: 'RUNTIME_ERROR',
                TIME_LIMIT: 'TIME_LIMIT',
                OUTPUT_LIMIT: 'RUNTIME_ERROR',
              }[
                browserValidation.outcome
              ] as Prisma.SubmissionCreateInput['status'])
            : undefined;
          const activeTimeMs = activeTimeReliable
            ? await activeTimeSnapshot(tx, userId, activityId)
            : null;
          const submission = await tx.submission.create({
            data: {
              userId,
              activityId,
              requestKey,
              sourceCode,
              activityTitle: activity.title,
              activityContentSnapshot: activity.content,
              starterCodeSnapshot: activity.starterCode,
              contentVersionSnapshot: contentVersion,
              activeTimeMsSnapshot: activeTimeMs,
              trackTitle: activity.track.title,
              gradingRevision: activity.gradingRevision,
              browserValidation,
              status,
              testCases: browserValidation ? undefined : { create: cases },
            },
            select: responseFields,
          });
          if (status === 'ACCEPTED') {
            const completion = await tx.activityCompletion.createMany({
              data: [
                {
                  userId,
                  activityId,
                  submissionId: submission.id,
                  activityTitle: activity.title,
                  trackTitle: activity.track.title,
                  xp: XP_PER_ACTIVITY,
                  points: POINTS_PER_ACTIVITY,
                  activeTimeMs,
                },
              ],
              skipDuplicates: true,
            });
            await recordDailyActivity(
              tx,
              this.access,
              userId,
              activityId,
              'CODING',
            );
            if (completion.count) await awardAchievements(tx, userId);
          }
          return submission;
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
          ...(browserReport && { timeout: 15_000 }),
        },
      );
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== 'P2002'
      )
        throw error;
      const previous = await this.access.transaction(async (tx) => {
        await this.requireActivity(userId, trackId, activityId, tx);
        return this.existing(
          userId,
          requestKey,
          activityId,
          sourceCode,
          contentVersion,
          tx,
          browserReport,
        );
      });
      if (!previous) throw error;
      return previous;
    }
  }

  async list(userId: string, trackId: string, activityId: string) {
    return this.access.transaction(
      async (tx) => {
        await this.requireActivity(userId, trackId, activityId, tx);
        return tx.submission.findMany({
          where: { userId, activityId, rewardEligible: true },
          select: responseFields,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 20,
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async get(userId: string, trackId: string, activityId: string, id: string) {
    return this.access.transaction(
      async (tx) => {
        await this.requireActivity(userId, trackId, activityId, tx);
        const submission = await tx.submission.findFirst({
          where: { id, userId, activityId, rewardEligible: true },
          select: responseFields,
        });
        if (!submission)
          throw new NotFoundException('Tentativa não encontrada.');
        return submission;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async queue(userId: string, trackId: string, activityId: string, id: string) {
    return this.access.transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
        await this.requireActivity(userId, trackId, activityId, tx);
        const submission = await tx.submission.findFirst({
          where: { id, userId, activityId, rewardEligible: true },
          select: {
            ...responseFields,
            gradingRevision: true,
            _count: { select: { testCases: true } },
          },
        });
        if (!submission)
          throw new NotFoundException('Tentativa não encontrada.');
        if (submission.status === 'RECORDED') {
          if (
            submission.gradingRevision === null ||
            submission._count.testCases === 0
          )
            throw new ConflictException(
              'Esta tentativa não possui casos de avaliação.',
            );
          const occupancy = await gradingOccupancy(tx);
          if ((occupancy.byUser.get(userId) ?? 0) >= this.capacity.perUser)
            throw new HttpException(
              {
                code: 'GRADING_QUEUE_FULL',
                message: 'Aguarde a correção de uma tentativa da sua conta.',
              },
              HttpStatus.TOO_MANY_REQUESTS,
            );
          if (
            occupancy.total >= this.capacity.total ||
            (await tx.submission.findFirst({
              where: {
                ...deferredAssessmentGrading,
                // Reserve the last slot for an eligible assessment.
                userId:
                  occupancy.total === this.capacity.total - 1
                    ? {
                        notIn: saturatedGradingUsers(
                          occupancy.byUser,
                          this.capacity.perUser,
                        ),
                      }
                    : userId,
              },
              select: { id: true },
            }))
          )
            throw new ServiceUnavailableException({
              code: 'GRADING_QUEUE_FULL',
              message:
                'A fila de correção está ocupada. Tente novamente em instantes.',
            });
          await tx.submission.updateMany({
            where: {
              id,
              userId,
              activityId,
              status: 'RECORDED',
              testCases: { some: {} },
            },
            data: { status: 'QUEUED', nextCheckAt: new Date() },
          });
        }
        const result = await tx.submission.findFirst({
          where: { id, userId, activityId, rewardEligible: true },
          select: responseFields,
        });
        if (!result) throw new NotFoundException('Tentativa não encontrada.');
        if (result.status === 'RECORDED')
          throw new ConflictException(
            'Não foi possível preparar a tentativa para correção.',
          );
        if (result.status === 'QUEUED' || result.status === 'RUNNING') {
          await tx.activityTimeSession.updateMany({
            where: { userId, activityId, lastSeenAt: { not: null } },
            data: { lastSeenAt: null },
          });
        }
        return result;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}
