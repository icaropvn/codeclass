import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../platform/database/prisma.service';
import { ContentAccessService } from '../plans/application/content-access.service';
import { activityContentVersion } from '../../platform/activity-content-version';
type Snapshot = {
  title: string;
  trackTitle: string;
  content: string;
  kind: string;
  starterCode: string | null;
  choiceOptions: string[];
  correctOption: number | null;
  gradingRevision: number | null;
  contentVersion: string;
  cases: Array<{ position: number; stdin: string; expectedOutput: string }>;
};
type AssessmentItem = {
  position: number;
  activity: Prisma.ActivityGetPayload<{ include: { track: true } }>;
};

const minimumTopicAttempts = 10;
const pendingStatuses = ['QUEUED', 'RUNNING', 'RECORDED'];
const failedStatuses = ['UNKNOWN', 'EXECUTOR_ERROR'];

@Injectable()
export class AssessmentsService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private busy = false;
  private readonly logger = new Logger(AssessmentsService.name);
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ContentAccessService) private readonly access: ContentAccessService,
  ) {}
  onModuleInit() {
    this.timer = setInterval(() => {
      void this.sweep().catch(() =>
        this.logger.error('Falha ao encerrar provas expiradas.'),
      );
    }, 5000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  async sweep() {
    if (this.busy) return;
    this.busy = true;
    try {
      const now = new Date();
      const rows = await this.prisma.assessmentRun.findMany({
        where: {
          finishedAt: null,
          expiresAt: { lte: now },
          OR: [{ sweepRetryAt: null }, { sweepRetryAt: { lte: now } }],
        },
        orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          userId: true,
          expiresAt: true,
          sweepFailures: true,
        },
        take: 100,
      });
      for (const row of rows) {
        try {
          await this.finish(row.userId, row.id, 'sweep');
        } catch {
          const failedAt = Date.now();
          const delay = Math.min(
            60_000 * 2 ** Math.min(row.sweepFailures, 4),
            15 * 60_000,
          );
          const retryAt = new Date(failedAt + delay);
          try {
            const updated = await this.prisma.assessmentRun.updateMany({
              where: {
                id: row.id,
                finishedAt: null,
                sweepFailures: row.sweepFailures,
              },
              data: { sweepFailures: { increment: 1 }, sweepRetryAt: retryAt },
            });
            if (updated.count)
              this.logger.warn({
                event: 'assessment_finish_retry',
                runId: row.id,
                failureCount: row.sweepFailures + 1,
                overdueMs: failedAt - row.expiresAt.getTime(),
                retryAt,
              });
          } catch {
            this.logger.error({
              event: 'assessment_retry_store_failed',
              runId: row.id,
            });
          }
        }
      }
    } finally {
      this.busy = false;
    }
  }
  async start(userId: string, assessmentId: string) {
    const id = await this.access.transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId}::uuid FOR UPDATE`;
        await this.access.requireStudentFeatures(userId, tx);
        const prior = await tx.assessmentRun.findUnique({
          where: { userId_assessmentId: { userId, assessmentId } },
        });
        if (prior) return prior.id;
        await tx.$queryRaw`SELECT id FROM "Assessment" WHERE id=${assessmentId}::uuid FOR SHARE`;
        await tx.$queryRaw`SELECT a.id FROM "Activity" a JOIN "AssessmentItem" i ON i."activityId"=a.id JOIN "LearningTrack" t ON t.id=a."trackId" WHERE i."assessmentId"=${assessmentId}::uuid FOR SHARE OF a,t`;
        const assessment = await tx.assessment.findFirst({
          where: { id: assessmentId, published: true },
          include: {
            items: {
              orderBy: { position: 'asc' },
              include: { activity: { include: { track: true } } },
            },
          },
        });
        if (!assessment || !assessment.items.length)
          throw new NotFoundException('Prova não encontrada.');
        for (const item of assessment.items) {
          await this.access.require(
            userId,
            item.activity.trackId,
            item.activity.id,
            tx,
          );
        }
        const selection = await this.selectItems(tx, userId, assessment.items);
        const items = [];
        for (const item of selection) {
          const a = item.activity;
          const cases =
            a.gradingRevision === null
              ? []
              : await tx.activityTestCase.findMany({
                  where: { activityId: a.id, revision: a.gradingRevision },
                  orderBy: { position: 'asc' },
                  select: { position: true, stdin: true, expectedOutput: true },
                });
          if (
            a.kind === 'THEORY' ||
            (a.kind === 'CODING' && !cases.length) ||
            (a.kind === 'MULTIPLE_CHOICE' && a.correctOption === null)
          )
            throw new ConflictException('Atividade sem correção disponível.');
          const snapshot: Snapshot = {
            title: a.title,
            trackTitle: a.track.title,
            content: a.content,
            kind: a.kind,
            starterCode: a.starterCode,
            choiceOptions: a.choiceOptions,
            correctOption: a.correctOption,
            gradingRevision: a.gradingRevision,
            cases,
            contentVersion: activityContentVersion(
              a.versionSecret,
              a.id,
              a.title,
              a.content,
              a.gradingRevision,
              a.starterCode,
              cases,
              a,
            ),
          };
          items.push({
            activityId: a.id,
            trackId: a.trackId,
            position: item.position,
            snapshot,
          });
        }
        const [clock] = await tx.$queryRaw<
          Array<{ now: Date }>
        >`SELECT clock_timestamp() AS now`;
        const run = await tx.assessmentRun.create({
          data: {
            userId,
            assessmentId,
            title: assessment.title,
            startedAt: clock.now,
            expiresAt: new Date(
              clock.now.getTime() + assessment.durationSeconds * 1000,
            ),
            items: { create: items },
          },
        });
        return run.id;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
    return this.read(userId, id);
  }

  private async selectItems(
    tx: Prisma.TransactionClient,
    userId: string,
    editorial: AssessmentItem[],
  ): Promise<AssessmentItem[]> {
    const scope = await this.access.where(userId, tx);
    const catalog = await tx.activity.findMany({
      where: {
        published: true,
        track: { published: true },
        AND: [scope],
        OR: [
          { kind: 'MULTIPLE_CHOICE', correctOption: { not: null } },
          { kind: 'CODING', gradingRevision: { not: null } },
        ],
      },
      select: {
        id: true,
        kind: true,
        gradingRevision: true,
        track: { select: { topic: true } },
        testCases: { distinct: ['revision'], select: { revision: true } },
      },
      orderBy: [{ track: { position: 'asc' } }, { position: 'asc' }],
    });
    if (!catalog.length) return editorial;

    const topics = await tx.$queryRaw<Array<{ topic: string }>>`
      SELECT t.topic
      FROM "Submission" s
      JOIN "Activity" a ON a.id = s."activityId"
      JOIN "LearningTrack" t ON t.id = a."trackId"
      WHERE s."userId" = ${userId}::uuid AND s."rewardEligible"
        AND s."activityId" IN (${Prisma.join(catalog.map(({ id }) => Prisma.sql`${id}::uuid`))})
        AND s.status IN ('ACCEPTED', 'WRONG_ANSWER', 'COMPILATION_ERROR', 'RUNTIME_ERROR', 'TIME_LIMIT')
      GROUP BY t.topic
      HAVING count(*) >= ${minimumTopicAttempts}
        AND count(*) FILTER (WHERE s.status <> 'ACCEPTED') > 0
      ORDER BY count(*) FILTER (WHERE s.status <> 'ACCEPTED')::numeric / count(*) DESC,
        count(*) DESC, t.topic ASC
    `;
    if (!topics.length) return editorial;

    const ranks = new Map(topics.map(({ topic }, index) => [topic, index]));
    const rank = (topic: string) => ranks.get(topic) ?? topics.length;
    const candidates = catalog
      .filter(
        ({ kind, track, testCases, gradingRevision }) =>
          ranks.has(track.topic) &&
          (kind === 'MULTIPLE_CHOICE' ||
            testCases.some(({ revision }) => revision === gradingRevision)),
      )
      .sort((left, right) => rank(left.track.topic) - rank(right.track.topic));
    const used = new Set(editorial.map(({ activity }) => activity.id));
    const replacements = new Map<number, string>();
    for (const { activity, position } of editorial) {
      const candidate = candidates.find(
        (item) =>
          item.kind === activity.kind &&
          !used.has(item.id) &&
          rank(item.track.topic) < rank(activity.track.topic),
      );
      if (candidate) {
        used.add(candidate.id);
        replacements.set(position, candidate.id);
      }
    }
    if (!replacements.size) return editorial;

    const ids = [...replacements.values()];
    await tx.$queryRaw`SELECT a.id FROM "Activity" a JOIN "LearningTrack" t ON t.id = a."trackId" WHERE a.id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}) FOR SHARE OF a,t`;
    const activities = await tx.activity.findMany({
      where: { id: { in: ids } },
      include: { track: true },
    });
    for (const activity of activities)
      await this.access.require(userId, activity.trackId, activity.id, tx);
    const byId = new Map(activities.map((activity) => [activity.id, activity]));
    return editorial.map((item) => {
      const activity = byId.get(replacements.get(item.position) ?? '');
      return activity?.kind === item.activity.kind
        ? { ...item, activity }
        : item;
    });
  }

  private async locked(
    tx: Prisma.TransactionClient,
    userId: string,
    id: string,
  ) {
    const rows = await tx.$queryRaw<
      Array<{ id: string }>
    >`SELECT id FROM "AssessmentRun" WHERE id=${id}::uuid AND "userId"=${userId}::uuid FOR UPDATE`;
    if (!rows.length) throw new NotFoundException('Tentativa não encontrada.');
    return tx.assessmentRun.findUniqueOrThrow({
      where: { id },
      include: {
        items: {
          orderBy: { position: 'asc' },
          include: { submission: { select: { status: true } } },
        },
      },
    });
  }
  async answer(userId: string, id: string, itemId: string, answer: string) {
    await this.access.transaction(async (tx) => {
      await this.access.requireStudentFeatures(userId, tx);
      const run = await this.locked(tx, userId, id);
      const item = run.items.find((i) => i.id === itemId);
      if (!item) throw new NotFoundException();
      await this.access.require(userId, item.trackId, item.activityId, tx);
      const snapshot = item.snapshot as Snapshot;
      if (
        snapshot.kind === 'MULTIPLE_CHOICE' &&
        (!/^[0-9]$/.test(answer) ||
          Number(answer) >= snapshot.choiceOptions.length)
      )
        throw new BadRequestException('Alternativa inválida.');
      const changed =
        await tx.$executeRaw`UPDATE "AssessmentRunItem" SET answer=${answer.trim() ? answer : null}, "answeredAt"=clock_timestamp() WHERE id=${itemId}::uuid AND EXISTS(SELECT 1 FROM "AssessmentRun" WHERE id=${id}::uuid AND "finishedAt" IS NULL AND "expiresAt">clock_timestamp())`;
      if (!changed) throw new ConflictException('Prazo encerrado.');
    });
    return { saved: true };
  }
  async finish(
    userId: string,
    id: string,
    mode: 'manual' | 'expired' | 'sweep' = 'manual',
  ) {
    await this.access.transaction(async (tx) => {
      if (mode !== 'sweep')
        await this.access.requireStudentFeatures(userId, tx);
      const run = await this.locked(tx, userId, id);
      if (mode === 'manual')
        for (const item of run.items)
          await this.access.require(userId, item.trackId, item.activityId, tx);
      if (run.finishedAt) return;
      const [clock] = await tx.$queryRaw<
        Array<{ now: Date }>
      >`SELECT clock_timestamp() AS now`;
      if (mode !== 'manual' && run.expiresAt > clock.now) return;
      await tx.assessmentRun.update({
        where: { id },
        data: {
          finishedAt: run.expiresAt < clock.now ? run.expiresAt : clock.now,
          sweepRetryAt: null,
        },
      });
      for (const item of run.items) {
        if (!item.answer?.trim()) continue;
        const s = item.snapshot as Snapshot;
        const submission = await tx.submission.create({
          data: {
            userId,
            activityId: item.activityId,
            requestKey: randomUUID(),
            sourceCode: item.answer,
            rewardEligible: false,
            activityTitle: s.title,
            trackTitle: s.trackTitle,
            activityContentSnapshot: s.content,
            starterCodeSnapshot: s.starterCode,
            contentVersionSnapshot: s.contentVersion,
            choiceOptionsSnapshot: s.choiceOptions,
            gradingRevision: s.gradingRevision,
            status:
              s.kind === 'CODING'
                ? 'RECORDED'
                : Number(item.answer) === s.correctOption
                  ? 'ACCEPTED'
                  : 'WRONG_ANSWER',
            testCases: { create: s.cases },
          },
        });
        await tx.assessmentRunItem.update({
          where: { id: item.id },
          data: { submissionId: submission.id },
        });
      }
    });
  }
  listRuns(userId: string) {
    return this.access.transaction(
      async (tx) => {
        await this.access.requireStudentFeatures(userId, tx);
        const runs = await tx.assessmentRun.findMany({
          where: { userId },
          orderBy: [{ startedAt: 'desc' }, { id: 'asc' }],
          select: {
            id: true,
            assessmentId: true,
            title: true,
            finishedAt: true,
            expiresAt: true,
            items: { select: { activityId: true, trackId: true } },
          },
        });
        if (!runs.length) return [];
        const scope = await this.access.where(userId, tx);
        const allowed = await tx.activity.findMany({
          where: {
            id: {
              in: [
                ...new Set(
                  runs.flatMap((run) =>
                    run.items.map((item) => item.activityId),
                  ),
                ),
              ],
            },
            published: true,
            track: { published: true },
            AND: [scope],
          },
          select: { id: true, trackId: true },
        });
        const tracksByActivity = new Map(
          allowed.map(({ id, trackId }) => [id, trackId]),
        );
        return runs.flatMap(({ items, ...run }) =>
          items.every(
            ({ activityId, trackId }) =>
              tracksByActivity.get(activityId) === trackId,
          )
            ? [run]
            : [],
        );
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  async read(userId: string, id: string) {
    await this.finish(userId, id, 'expired');
    return this.access.transaction(
      async (tx) => {
        await this.access.requireStudentFeatures(userId, tx);
        const run = await tx.assessmentRun.findFirst({
          where: { id, userId },
          include: {
            items: {
              orderBy: { position: 'asc' },
              include: { submission: { select: { status: true } } },
            },
          },
        });
        if (!run) throw new NotFoundException();
        for (const item of run.items)
          await this.access.require(userId, item.trackId, item.activityId, tx);
        const pending = run.items.some(
          (i) => i.submission && pendingStatuses.includes(i.submission.status),
        );
        const failed = run.items.some(
          (i) => i.submission && failedStatuses.includes(i.submission.status),
        );
        const status = !run.finishedAt
          ? 'ACTIVE'
          : pending
            ? 'GRADING'
            : failed
              ? 'ERROR'
              : 'FINISHED';
        const scorePercent =
          status === 'FINISHED'
            ? Math.round(
                (run.items.filter((i) => i.submission?.status === 'ACCEPTED')
                  .length /
                  run.items.length) *
                  1000,
              ) / 10
            : null;
        return {
          id: run.id,
          title: run.title,
          expiresAt: run.expiresAt,
          finishedAt: run.finishedAt,
          status,
          scorePercent,
          items: run.items.map((item) => {
            const s = item.snapshot as Snapshot;
            const answer = item.answer?.trim() ? item.answer : null;
            const submissionStatus = item.submission?.status;
            const result = !answer
              ? 'UNANSWERED'
              : !submissionStatus || failedStatuses.includes(submissionStatus)
                ? 'UNAVAILABLE'
                : pendingStatuses.includes(submissionStatus)
                  ? 'PENDING'
                  : submissionStatus === 'ACCEPTED'
                    ? 'CORRECT'
                    : 'INCORRECT';
            return {
              id: item.id,
              activityId: item.activityId,
              title: s.title,
              content: s.content,
              kind: s.kind,
              starterCode: s.starterCode,
              choiceOptions: s.choiceOptions,
              answer,
              ...(run.finishedAt && {
                result,
                ...(s.kind === 'MULTIPLE_CHOICE' &&
                  s.correctOption !== null && {
                    correctOption: s.correctOption,
                  }),
              }),
            };
          }),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}
