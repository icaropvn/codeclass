import type { Prisma } from '../../generated/prisma/client';
import {
  dailyMissions,
  generalLists,
  type DailyMetric,
  type DailyMission,
  type GeneralGoal,
  type GeneralMetric,
} from './challenge-catalog';

export async function loadDailyMissions(
  tx: Prisma.TransactionClient,
): Promise<readonly DailyMission[]> {
  const definitions = await tx.dailyMissionDefinition.findMany({
    orderBy: { title: 'asc' },
  });
  const metrics = ['activities', 'theory', 'choices', 'coding'] as const;
  return [
    ...dailyMissions,
    ...definitions.map((definition) => ({
      key: definition.id,
      title: definition.title,
      goals: metrics
        .filter((metric) => definition[metric] > 0)
        .map((metric): readonly [DailyMetric, number] => [
          metric,
          definition[metric],
        ]),
    })),
  ];
}

export async function loadGeneralLists(tx: Prisma.TransactionClient) {
  const [lists, goals] = await Promise.all([
    tx.generalChallengeList.findMany({ orderBy: { title: 'asc' } }),
    tx.generalChallengeDefinition.findMany({ orderBy: { title: 'asc' } }),
  ]);
  const allLists = [
    ...generalLists,
    ...lists.map(({ id, title, description, medalTitle }) => ({
      key: id,
      title,
      description,
      medal: { key: `LIST_${id}`, title: medalTitle },
      goals: [],
    })),
  ];
  return allLists.map((list) => ({
    ...list,
    goals: [
      ...list.goals,
      ...goals
        .filter(({ listKey }) => listKey === list.key)
        .map(({ id, title, metric, target }): GeneralGoal => [
          id,
          title,
          metric as GeneralMetric,
          target,
        ]),
    ],
  }));
}
