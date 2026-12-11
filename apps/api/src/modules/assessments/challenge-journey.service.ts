import { Inject, Injectable } from '@nestjs/common';
import { ContentAccessService } from '../plans/application/content-access.service';
import { dailyMedals } from './challenge-catalog';
import { loadDailyMissions } from './editorial-challenge-catalog';
import type { ChallengeJourneyDto } from './challenge-journey.dto';
import {
  awardDailyXp,
  challengeDay,
  dailyCompletedTotal,
  dayCounts,
  ensureDailyChallenges,
} from './daily-challenges';
import { generalChallengeProgress } from './general-challenges';
import { dailyMissionXp } from './challenge-xp';

@Injectable()
export class ChallengeJourneyService {
  constructor(
    @Inject(ContentAccessService) private readonly access: ContentAccessService,
  ) {}

  read(userId: string): Promise<ChallengeJourneyDto> {
    return this.access.transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
      const serverTime = new Date();
      const { day, resetsAt } = await challengeDay(tx, serverTime);
      const daily = await ensureDailyChallenges(
        tx,
        this.access,
        userId,
        day,
        serverTime,
      );
      const counts = dayCounts(daily);
      const dailyMissions = await loadDailyMissions(tx);
      const dailyXpChanged = await awardDailyXp(tx, daily, dailyMissions);
      const dailyCompleted = await dailyCompletedTotal(tx, userId);
      const showGeneral = await this.access.allowsStudentFeatures(userId, tx);
      const { lists: general, xpChanged } = await generalChallengeProgress(
        tx,
        userId,
      );
      const earned = new Set(
        showGeneral
          ? (
              await tx.userAchievement.findMany({
                where: {
                  userId,
                  key: { in: general.map(({ medal }) => medal.key) },
                },
                select: { key: true },
              })
            ).map(({ key }) => key)
          : [],
      );
      return {
        serverTime,
        resetsAt,
        xpChanged: dailyXpChanged || xpChanged,
        daily: daily.missionKeys.flatMap((key) => {
          const mission = dailyMissions.find((entry) => entry.key === key);
          return mission
            ? [
                {
                  key,
                  title: mission.title,
                  xp: dailyMissionXp(mission),
                  completed: daily.completedKeys.includes(key),
                  goals: mission.goals.map(([metric, target]) => ({
                    metric,
                    target,
                    current: Math.min(counts[metric], target),
                  })),
                },
              ]
            : [];
        }),
        dailyCompletedTotal: dailyCompleted,
        dailyMedals: showGeneral ? [...dailyMedals] : [],
        general: showGeneral
          ? general.map((list) => ({
              ...list,
              medal: { ...list.medal, earned: earned.has(list.medal.key) },
            }))
          : null,
      };
    });
  }
}
