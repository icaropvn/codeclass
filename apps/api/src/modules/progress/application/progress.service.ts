import { awardAchievements } from '../../assessments/achievements';
import {
  challengeDay,
  recordDailyActivity,
} from '../../assessments/daily-challenges';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../platform/database/prisma.service';
import { validateTimeZone } from '../../../platform/time-zone';
import { POINTS_PER_ACTIVITY, XP_PER_ACTIVITY, XP_PER_LEVEL } from './rewards';
import { Prisma } from '../../../generated/prisma/client';
import { ContentAccessService } from '../../plans/application/content-access.service';

@Injectable()
export class ProgressService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ContentAccessService) private readonly access: ContentAccessService,
  ) {}

  async summary(userId: string) {
    const [aggregate, rewards] = await this.prisma.$transaction(
      [
        this.prisma.activityCompletion.aggregate({
          where: { userId },
          _sum: { xp: true, points: true },
          _avg: { activeTimeMs: true },
          _count: { _all: true, activeTimeMs: true },
        }),
        this.prisma.challengeXpAward.aggregate({
          where: { userId },
          _sum: { xp: true },
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    const xp = (aggregate._sum.xp ?? 0) + (rewards._sum.xp ?? 0);
    return {
      xp,
      points: aggregate._sum.points ?? 0,
      level: 1 + Math.floor(xp / XP_PER_LEVEL),
      completedActivityCount: aggregate._count._all,
      averageActiveTimeMs:
        aggregate._avg.activeTimeMs === null
          ? null
          : Math.round(aggregate._avg.activeTimeMs),
      timedActivityCount: aggregate._count.activeTimeMs,
    };
  }

  async trackAccuracy(userId: string) {
    const rows = await this.prisma.$queryRaw<
      Array<{
        trackId: string;
        trackTitle: string;
        attempts: number;
        correct: number;
      }>
    >`
      SELECT t.id AS "trackId", t.title AS "trackTitle", count(*)::int AS attempts,
        count(*) FILTER (WHERE s.status = 'ACCEPTED')::int AS correct
      FROM "Submission" s
      JOIN "Activity" a ON a.id = s."activityId"
      JOIN "LearningTrack" t ON t.id = a."trackId"
      WHERE s."rewardEligible" = true AND s."userId" = ${userId}::uuid
        AND s.status IN ('ACCEPTED', 'WRONG_ANSWER', 'COMPILATION_ERROR', 'RUNTIME_ERROR', 'TIME_LIMIT')
      GROUP BY t.id, t.title
      ORDER BY t.title, t.id
    `;
    return rows.map((row) => ({
      ...row,
      accuracyPercent: Math.round((row.correct / row.attempts) * 1000) / 10,
    }));
  }

  async trackCompletion(userId: string) {
    const rows = await this.prisma.$queryRaw<
      Array<{
        trackId: string;
        trackTitle: string;
        total: number;
        completed: number;
      }>
    >`
      SELECT t.id AS "trackId", t.title AS "trackTitle", count(a.id)::int AS total,
        count(c.id)::int AS completed
      FROM "LearningTrack" t
      LEFT JOIN "Activity" a ON a."trackId" = t.id AND a.published = true
      LEFT JOIN "ActivityCompletion" c ON c."activityId" = a.id AND c."userId" = ${userId}::uuid
      WHERE t.published = true
      GROUP BY t.id, t.title, t.position ORDER BY t.position, t.id
    `;
    return rows.map((row) => ({
      ...row,
      completionPercent: row.total
        ? Math.round((row.completed / row.total) * 1000) / 10
        : null,
    }));
  }

  async streak(userId: string, timeZone: string) {
    await validateTimeZone(this.prisma, timeZone);
    const rows = await this.prisma.$queryRaw<Array<{ days: number }>>`
      WITH local_days AS (
        SELECT DISTINCT ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone})::date AS day
        FROM "Submission" WHERE "rewardEligible" = true AND "userId" = ${userId}::uuid
      ), ranked AS (
        SELECT day, row_number() OVER (ORDER BY day DESC)::int AS position
        FROM local_days WHERE day <= (CURRENT_TIMESTAMP AT TIME ZONE ${timeZone})::date
      ), runs AS (
        SELECT day, position, day + position AS group_key FROM ranked
      )
      SELECT count(*)::int AS days FROM runs
      WHERE group_key = (SELECT group_key FROM runs WHERE position = 1)
        AND (SELECT day FROM runs WHERE position = 1) >= (CURRENT_TIMESTAMP AT TIME ZONE ${timeZone})::date - 1
    `;
    return { days: rows[0]?.days ?? 0 };
  }

  async studyStats(userId: string, timeZone: string) {
    await validateTimeZone(this.prisma, timeZone);
    const [rows, tracks] = await Promise.all([
      this.prisma.$queryRaw<
        Array<{ lessons: number; exercises: number; studyDays: number }>
      >`
        WITH completions AS (
          SELECT a.kind, c."completedAt"
          FROM "ActivityCompletion" c
          JOIN "Activity" a ON a.id = c."activityId"
          WHERE c."userId" = ${userId}::uuid
        ), study_days AS (
          SELECT ("completedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone})::date AS day
          FROM completions
          UNION
          SELECT ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone})::date AS day
          FROM "Submission" WHERE "rewardEligible" = true AND "userId" = ${userId}::uuid
        )
        SELECT count(*) FILTER (WHERE kind = 'THEORY')::int AS lessons,
          count(*) FILTER (WHERE kind <> 'THEORY')::int AS exercises,
          (SELECT count(*)::int FROM study_days) AS "studyDays"
        FROM completions
      `,
      this.trackCompletion(userId),
    ]);
    return {
      ...rows[0],
      tracks: tracks.filter(
        ({ total, completed }) => total > 0 && completed === total,
      ).length,
    };
  }

  private async requireActivity(
    userId: string,
    trackId: string,
    activityId: string,
    theoryOnly = false,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    await this.access.require(userId, trackId, activityId, db);
    const activity = await db.activity.findFirst({
      where: {
        id: activityId,
        trackId,
        published: true,
        track: { published: true },
        ...(theoryOnly ? { kind: 'THEORY' } : {}),
      },
      select: {
        id: true,
        title: true,
        kind: true,
        track: { select: { title: true } },
      },
    });
    if (!activity) throw new NotFoundException('Atividade não encontrada.');
    return activity;
  }

  async activity(userId: string, trackId: string, activityId: string) {
    return this.access.transaction(
      async (tx) => {
        const activity = await this.requireActivity(
          userId,
          trackId,
          activityId,
          false,
          tx,
        );
        const completion = await tx.activityCompletion.findUnique({
          where: { userId_activityId: { userId, activityId } },
          select: { id: true },
        });
        if (!completion || activity.kind !== 'THEORY')
          return { completed: completion !== null };
        const { day } = await challengeDay(tx, new Date());
        const daily = await tx.dailyChallengeDay.findUnique({
          where: { userId_day: { userId, day } },
          select: { theoryIds: true },
        });
        return {
          completed: true,
          reviewedToday: daily?.theoryIds.includes(activityId) ?? false,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async completeTheory(userId: string, trackId: string, activityId: string) {
    return this.access.transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId}::uuid FOR UPDATE`;
        const activity = await this.requireActivity(
          userId,
          trackId,
          activityId,
          true,
          tx,
        );
        await tx.activityCompletion.createMany({
          data: [
            {
              userId,
              activityId,
              xp: XP_PER_ACTIVITY,
              points: POINTS_PER_ACTIVITY,
              activityTitle: activity.title,
              trackTitle: activity.track.title,
            },
          ],
          skipDuplicates: true,
        });
        await recordDailyActivity(
          tx,
          this.access,
          userId,
          activityId,
          'THEORY',
        );
        await awardAchievements(tx, userId);
        return { completed: true, reviewedToday: true };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}
