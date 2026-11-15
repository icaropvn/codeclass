import { PrismaService } from '../database/prisma.service';

export function countRecentExecutorFailures(prisma: PrismaService, now: Date) {
  return prisma.submission.count({
    where: {
      status: { in: ['UNKNOWN', 'EXECUTOR_ERROR'] },
      // The worker sets nextCheckAt when it releases a terminal result.
      nextCheckAt: { gte: new Date(now.getTime() - 15 * 60000) },
    },
  });
}
