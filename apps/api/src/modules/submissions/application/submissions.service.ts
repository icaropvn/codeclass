import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../platform/database/prisma.service';
import {
  activityContentVersion,
  legacyActivityContentVersion,
  previousActivityContentVersion,
  previousStarterActivityContentVersion,
} from '../../../platform/activity-content-version';

const responseFields = {
  id: true,
  requestKey: true,
  sourceCode: true,
  status: true,
  createdAt: true,
} as const;

@Injectable()
export class SubmissionsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private async requireActivity(
    trackId: string,
    activityId: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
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
        title: true,
        content: true,
        starterCode: true,
        gradingRevision: true,
        versionSecret: true,
        track: { select: { title: true } },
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
  ) {
    const existing = await this.prisma.submission.findUnique({
      where: { userId_requestKey: { userId, requestKey } },
      select: {
        ...responseFields,
        activityId: true,
        activityContentSnapshot: true,
        starterCodeSnapshot: true,
        contentVersionSnapshot: true,
        gradingRevision: true,
      },
    });
    if (!existing) return null;
    if (
      existing.activityId !== activityId ||
      existing.sourceCode !== sourceCode ||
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
  ) {
    await this.requireActivity(trackId, activityId);
    const existing = await this.existing(
      userId,
      requestKey,
      activityId,
      sourceCode,
      contentVersion,
    );
    if (existing) return existing;
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const activity = await this.requireActivity(trackId, activityId, tx);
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
          return tx.submission.create({
            data: {
              userId,
              activityId,
              requestKey,
              sourceCode,
              activityTitle: activity.title,
              activityContentSnapshot: activity.content,
              starterCodeSnapshot: activity.starterCode,
              contentVersionSnapshot: contentVersion,
              trackTitle: activity.track.title,
              gradingRevision: activity.gradingRevision,
              testCases: { create: cases },
            },
            select: responseFields,
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== 'P2002'
      )
        throw error;
      const previous = await this.existing(
        userId,
        requestKey,
        activityId,
        sourceCode,
        contentVersion,
      );
      if (!previous) throw error;
      return previous;
    }
  }

  async list(userId: string, trackId: string, activityId: string) {
    await this.requireActivity(trackId, activityId);
    return this.prisma.submission.findMany({
      where: { userId, activityId },
      select: responseFields,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 20,
    });
  }

  async get(userId: string, trackId: string, activityId: string, id: string) {
    await this.requireActivity(trackId, activityId);
    const submission = await this.prisma.submission.findFirst({
      where: { id, userId, activityId },
      select: responseFields,
    });
    if (!submission) throw new NotFoundException('Tentativa não encontrada.');
    return submission;
  }

  async queue(userId: string, trackId: string, activityId: string, id: string) {
    await this.requireActivity(trackId, activityId);
    const submission = await this.prisma.submission.findFirst({
      where: { id, userId, activityId },
      select: {
        ...responseFields,
        gradingRevision: true,
        _count: { select: { testCases: true } },
      },
    });
    if (!submission) throw new NotFoundException('Tentativa não encontrada.');
    if (submission.status === 'RECORDED') {
      if (
        submission.gradingRevision === null ||
        submission._count.testCases === 0
      )
        throw new ConflictException(
          'Esta tentativa não possui casos de avaliação.',
        );
      await this.prisma.submission.updateMany({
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
    const result = await this.get(userId, trackId, activityId, id);
    if (result.status === 'RECORDED')
      throw new ConflictException(
        'Não foi possível preparar a tentativa para correção.',
      );
    return result;
  }
}
