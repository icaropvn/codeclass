import type { Prisma } from '../../generated/prisma/client';
import { generalChallengeProgress } from './general-challenges';
export async function awardAchievements(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  const first = await tx.activityCompletion.findFirst({
    where: { userId },
    orderBy: { completedAt: 'asc' },
    select: { completedAt: true },
  });
  if (first)
    await tx.userAchievement.createMany({
      data: [{ userId, key: 'FIRST_ACTIVITY', awardedAt: first.completedAt }],
      skipDuplicates: true,
    });
  const tracks = await tx.$queryRaw<Array<{ completedAt: Date }>>`
    SELECT max(c."completedAt") AS "completedAt" FROM "LearningTrack" t
    JOIN "Activity" a ON a."trackId" = t.id AND a.published = true
    LEFT JOIN "ActivityCompletion" c ON c."activityId" = a.id AND c."userId" = ${userId}::uuid
    WHERE t.published = true GROUP BY t.id HAVING count(*) = count(c.id)
    ORDER BY max(c."completedAt") LIMIT 1
  `;
  if (tracks[0])
    await tx.userAchievement.createMany({
      data: [{ userId, key: 'FIRST_TRACK', awardedAt: tracks[0].completedAt }],
      skipDuplicates: true,
    });
  await generalChallengeProgress(tx, userId);
}
