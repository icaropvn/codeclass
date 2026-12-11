import type { ActivityKind, Prisma } from '../../generated/prisma/client';
import { initialTrackSlugs, type GeneralMetric } from './challenge-catalog';
import { dailyCounts } from './daily-challenges';
import { loadGeneralLists } from './editorial-challenge-catalog';
import { generalChallengeXp, listCompletionXp } from './challenge-xp';

type CatalogActivity = {
  id: string;
  kind: ActivityKind;
  published: boolean;
  track: { slug: string; published: boolean };
  completions: { id: string }[];
};

function metrics(
  catalog: CatalogActivity[],
  included: (activity: CatalogActivity) => boolean,
): Record<GeneralMetric, number> {
  const tracks = new Map<
    string,
    { published: number; finished: number; visited: boolean; coding: number }
  >();
  let theory = 0;
  let choices = 0;
  let coding = 0;
  for (const activity of catalog) {
    const { slug } = activity.track;
    const track = tracks.get(slug) ?? {
      published: 0,
      finished: 0,
      visited: false,
      coding: 0,
    };
    tracks.set(slug, track);
    const published = activity.published && activity.track.published;
    if (published) track.published++;
    if (!included(activity)) continue;
    track.visited = true;
    if (published) track.finished++;
    if (activity.kind === 'THEORY') theory++;
    if (activity.kind === 'MULTIPLE_CHOICE') choices++;
    if (activity.kind === 'CODING') {
      coding++;
      track.coding++;
    }
  }
  const entries = [...tracks];
  const finished = entries.filter(
    ([, track]) => track.published > 0 && track.finished === track.published,
  );
  return {
    ...dailyCounts(theory, choices, coding),
    codingTracks: entries.filter(([, track]) => track.coding > 0).length,
    maxTrackCoding: Math.max(0, ...entries.map(([, track]) => track.coding)),
    tracksWithThreeCoding: entries.filter(([, track]) => track.coding >= 3)
      .length,
    visitedTracks: entries.filter(([, track]) => track.visited).length,
    visitedInitialTracks: entries.filter(
      ([slug, track]) => initialTrackSlugs.has(slug) && track.visited,
    ).length,
    finishedTracks: finished.length,
    finishedInitialTracks: finished.filter(([slug]) =>
      initialTrackSlugs.has(slug),
    ).length,
  };
}

export async function generalChallengeProgress(
  tx: Prisma.TransactionClient,
  userId: string,
  scope?: Prisma.ActivityWhereInput,
) {
  const completed = { some: { userId } };
  const published = { published: true, track: { published: true } };
  const catalog = await tx.activity.findMany({
    where: { OR: [published, { completions: completed }] },
    select: {
      id: true,
      kind: true,
      published: true,
      track: { select: { slug: true, published: true } },
      completions: { where: { userId }, select: { id: true } },
    },
  });
  const done = metrics(catalog, (activity) => activity.completions.length > 0);
  const potential = metrics(catalog, () => true);
  const accessible = scope
    ? new Set(
        (
          await tx.activity.findMany({
            where: { AND: [published, scope] },
            select: { id: true },
          })
        ).map(({ id }) => id),
      )
    : null;
  const available = accessible
    ? metrics(
        catalog,
        ({ id, completions }) => completions.length > 0 || accessible.has(id),
      )
    : potential;

  const definitions = await loadGeneralLists(tx);
  const lists = definitions
    .filter(({ goals }) => goals.length > 0)
    .map(({ key, title, description, medal, goals }) => ({
      key,
      title,
      description,
      medal,
      challenges: goals.map(([goalKey, goalTitle, metric, target]) => ({
        key: goalKey,
        title: goalTitle,
        metric,
        target,
        xp: generalChallengeXp(metric, target),
        current: Math.min(done[metric], target),
        completed: done[metric] >= target,
        availability:
          potential[metric] < target
            ? ('catalog' as const)
            : available[metric] < target
              ? ('plan' as const)
              : ('available' as const),
      })),
    }))
    .map((list) => ({
      ...list,
      bonusXp: listCompletionXp(
        list.key,
        list.challenges.reduce((total, goal) => total + goal.xp, 0),
      ),
    }));
  const medals = lists.filter(({ challenges }) =>
    challenges.every((goal) => goal.completed),
  );
  if (medals.length)
    await tx.userAchievement.createMany({
      data: medals.map(({ medal }) => ({ userId, key: medal.key })),
      skipDuplicates: true,
    });
  const rewards = lists.flatMap(({ key, challenges }) =>
    challenges
      .filter(({ completed }) => completed)
      .map((goal) => ({
        userId,
        key: `general:${key}:${goal.key}`,
        xp: goal.xp,
      })),
  );
  rewards.push(
    ...medals.map(({ key, bonusXp }) => ({
      userId,
      key: `list:${key}`,
      xp: bonusXp,
    })),
  );
  const xpChanged =
    rewards.length > 0 &&
    (
      await tx.challengeXpAward.createMany({
        data: rewards,
        skipDuplicates: true,
      })
    ).count > 0;
  return { lists, xpChanged };
}
