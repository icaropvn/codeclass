import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../platform/database/prisma.service';
import { ContentAccessService } from '../../plans/application/content-access.service';

const MAX_INTERVAL_MS = 30_000;

@Injectable()
export class ActiveTimeService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ContentAccessService) private readonly access: ContentAccessService,
  ) {}

  async record(
    userId: string,
    trackId: string,
    activityId: string,
    sessionId: string,
    sequence: number,
    active: boolean,
  ) {
    return this.access.transaction(
      async (tx) => {
        // Serialize all timer events for this user, including distinct tabs.
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
        await this.access.require(userId, trackId, activityId, tx);
        const activity = await tx.activity.findFirst({
          where: { id: activityId, kind: 'CODING' },
          select: { id: true },
        });
        if (!activity) throw new NotFoundException('Atividade não encontrada.');
        const completion = await tx.activityCompletion.findUnique({
          where: { userId_activityId: { userId, activityId } },
          select: { id: true },
        });
        if (completion) return { recorded: true };
        const waiting = await tx.submission.findFirst({
          where: {
            userId,
            activityId,
            rewardEligible: true,
            status: { in: ['QUEUED', 'RUNNING'] },
          },
          select: { id: true },
        });
        const effectiveActive = active && !waiting;
        const [{ now }] = await tx.$queryRaw<
          Array<{ now: Date }>
        >`SELECT clock_timestamp() AT TIME ZONE 'UTC' AS now`;
        const session = await tx.activityTimeSession.findUnique({
          where: { id: sessionId },
        });
        if (
          session &&
          (session.userId !== userId || session.activityId !== activityId)
        )
          throw new NotFoundException('Sessão não encontrada.');
        if (!session) {
          if (sequence !== 0)
            throw new ConflictException('Sequência inválida.');
          await tx.activityTimeSession.create({
            data: {
              id: sessionId,
              userId,
              activityId,
              lastSequence: 0,
              lastSeenAt: effectiveActive ? now : null,
            },
          });
          return { recorded: true };
        }
        if (sequence <= session.lastSequence) return { recorded: true };
        const elapsed =
          session.lastSeenAt && !waiting
            ? now.getTime() - session.lastSeenAt.getTime()
            : 0;
        const incomplete =
          session.incomplete ||
          sequence !== session.lastSequence + 1 ||
          elapsed < 0 ||
          elapsed > MAX_INTERVAL_MS;
        if (!incomplete && !waiting && session.lastSeenAt && elapsed > 0) {
          await tx.activityTimeInterval.create({
            data: {
              sessionId,
              userId,
              activityId,
              startedAt: session.lastSeenAt,
              endedAt: now,
            },
          });
        }
        await tx.activityTimeSession.update({
          where: { id: sessionId },
          data: {
            lastSequence: sequence,
            lastSeenAt: effectiveActive ? now : null,
            incomplete,
          },
        });
        return { recorded: true };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}

// Called in the same transaction that records the submission. Overlapping tabs
// are merged, and historical attempts and interrupted recordings are excluded.
export async function activeTimeSnapshot(
  tx: Prisma.TransactionClient,
  userId: string,
  activityId: string,
): Promise<number | null> {
  const rows = await tx.$queryRaw<
    Array<{ totalMs: bigint | null; invalid: boolean }>
  >`
    WITH sessions AS (
      SELECT min("createdAt") AS first, bool_or(incomplete) AS incomplete
      FROM "ActivityTimeSession" WHERE "userId" = ${userId}::uuid AND "activityId" = ${activityId}::uuid
    ), ranges AS (
      SELECT range_agg(tsrange("startedAt", "endedAt", '[)')) AS combined
      FROM "ActivityTimeInterval" WHERE "userId" = ${userId}::uuid AND "activityId" = ${activityId}::uuid
    ), merged AS (SELECT unnest(combined) AS segment FROM ranges)
    SELECT (SELECT sum(extract(epoch FROM (upper(segment) - lower(segment))) * 1000)::bigint FROM merged) AS "totalMs",
      (sessions.first IS NULL OR coalesce(sessions.incomplete, false) OR EXISTS (
        SELECT 1 FROM "Submission" s WHERE s."userId" = ${userId}::uuid AND s."activityId" = ${activityId}::uuid
          AND s."rewardEligible" AND s."createdAt" < sessions.first
      )) AS invalid
    FROM sessions
  `;
  const value = rows[0]?.totalMs;
  if (
    rows[0]?.invalid ||
    value === null ||
    value === undefined ||
    value < 1000n ||
    value > 2_147_483_647n
  )
    return null;
  return Number(value);
}
