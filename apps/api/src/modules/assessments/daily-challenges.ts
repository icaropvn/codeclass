import { randomInt } from 'node:crypto';
import type {
  ActivityKind,
  DailyChallengeDay,
  Prisma,
} from '../../generated/prisma/client';
import type { ContentAccessService } from '../plans/application/content-access.service';
import {
  dailyMedals,
  type DailyMetric,
  type DailyMission,
} from './challenge-catalog';
import { loadDailyMissions } from './editorial-challenge-catalog';
import { dailyMissionXp } from './challenge-xp';

const fields = {
  THEORY: 'theoryIds',
  MULTIPLE_CHOICE: 'choiceIds',
  CODING: 'codingIds',
} as const;

const timeZone = 'America/Sao_Paulo';

export async function challengeDay(tx: Prisma.TransactionClient, now: Date) {
  const [window] = await tx.$queryRaw<Array<{ day: string; resetsAt: Date }>>`
    SELECT day::text AS day, (day + 1)::timestamp AT TIME ZONE ${timeZone} AS "resetsAt"
    FROM (SELECT (${now.toISOString()}::timestamptz AT TIME ZONE ${timeZone})::date AS day) local_day
  `;
  return window;
}

export function dailyCounts(
  theory: number,
  choices: number,
  coding: number,
): Record<DailyMetric, number> {
  return { activities: theory + choices + coding, theory, choices, coding };
}

export function dayCounts(day: DailyChallengeDay) {
  return dailyCounts(
    day.theoryIds.length,
    day.choiceIds.length,
    day.codingIds.length,
  );
}

function selectDailyMissions(
  missions: readonly DailyMission[],
  capacity: Record<DailyMetric, number>,
) {
  const candidates = missions.filter(({ goals }) =>
    goals.every(([metric, target]) => capacity[metric] >= target),
  );
  const selected: string[] = [];
  const families = new Set<string>();
  const deferred: string[] = [];
  while (candidates.length && selected.length < 3) {
    const [mission] = candidates.splice(randomInt(candidates.length), 1);
    const family = mission.goals.map(([metric]) => metric).join('+');
    if (families.has(family)) {
      deferred.push(mission.key);
    } else {
      families.add(family);
      selected.push(mission.key);
    }
  }
  return [...selected, ...deferred].slice(0, 3);
}

// Callers hold the same user lock used for settling activity rewards.
export async function ensureDailyChallenges(
  tx: Prisma.TransactionClient,
  access: ContentAccessService,
  userId: string,
  day: string,
  now: Date,
  acceptingCode = false,
) {
  const existing = await tx.dailyChallengeDay.findUnique({
    where: { userId_day: { userId, day } },
  });
  if (existing) return existing;

  const scope = await access.where(userId, tx);
  const heartbeats = await tx.workerHeartbeat.count({
    where: {
      name: { in: ['grading', 'grading-executor'] },
      updatedAt: { gt: new Date(now.getTime() - 120_000) },
    },
  });
  const activities = await tx.activity.groupBy({
    by: ['kind'],
    where: {
      published: true,
      track: { published: true },
      AND: [scope],
      ...(!acceptingCode && heartbeats !== 2
        ? { kind: { not: 'CODING' as const } }
        : {}),
    },
    _count: true,
  });
  const count = (kind: ActivityKind) =>
    activities.find((row) => row.kind === kind)?._count ?? 0;
  return tx.dailyChallengeDay.create({
    data: {
      userId,
      day,
      missionKeys: selectDailyMissions(
        await loadDailyMissions(tx),
        dailyCounts(count('THEORY'), count('MULTIPLE_CHOICE'), count('CODING')),
      ),
    },
  });
}

export async function dailyCompletedTotal(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  const [row] = await tx.$queryRaw<Array<{ total: number }>>`
    SELECT COALESCE(sum(cardinality("completedKeys")), 0)::int AS total
    FROM "DailyChallengeDay" WHERE "userId" = ${userId}::uuid
  `;
  return row.total;
}

export async function awardDailyXp(
  tx: Prisma.TransactionClient,
  daily: Pick<DailyChallengeDay, 'userId' | 'day' | 'completedKeys'>,
  catalog: readonly DailyMission[],
) {
  const completed = catalog.filter(({ key }) =>
    daily.completedKeys.includes(key),
  );
  if (!completed.length) return false;
  const { count } = await tx.challengeXpAward.createMany({
    data: completed.map((mission) => ({
      userId: daily.userId,
      key: `daily:${daily.day}:${mission.key}`,
      xp: dailyMissionXp(mission),
    })),
    skipDuplicates: true,
  });
  return count > 0;
}

export async function recordDailyActivity(
  tx: Prisma.TransactionClient,
  access: ContentAccessService,
  userId: string,
  activityId: string,
  kind: ActivityKind,
  now = new Date(),
) {
  const { day } = await challengeDay(tx, now);
  const daily = await ensureDailyChallenges(
    tx,
    access,
    userId,
    day,
    now,
    kind === 'CODING',
  );
  const field = fields[kind];
  if (daily[field].includes(activityId)) return;
  daily[field].push(activityId);
  const counts = dayCounts(daily);
  const catalog = await loadDailyMissions(tx);
  const completedKeys = catalog
    .filter(
      ({ key, goals }) =>
        daily.missionKeys.includes(key) &&
        goals.every(([metric, target]) => counts[metric] >= target),
    )
    .map(({ key }) => key);
  const newlyCompleted = completedKeys.some(
    (key) => !daily.completedKeys.includes(key),
  );
  const saved = await tx.dailyChallengeDay.update({
    where: { userId_day: { userId, day } },
    data: {
      [field]: daily[field],
      completedKeys: [...new Set([...daily.completedKeys, ...completedKeys])],
    },
    select: { day: true, userId: true, completedKeys: true },
  });
  if (newlyCompleted) {
    await awardDailyXp(tx, saved, catalog);
    const total = await dailyCompletedTotal(tx, userId);
    await tx.userAchievement.createMany({
      data: dailyMedals
        .filter(({ target }) => total >= target)
        .map(({ key }) => ({ userId, key, awardedAt: now })),
      skipDuplicates: true,
    });
  }
}
