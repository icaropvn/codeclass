import { PrismaService } from '../apps/api/dist/platform/database/prisma.service.js';
import { countRecentExecutorFailures } from '../apps/api/dist/platform/health/executor-alerts.js';
import {
  gradingQueue,
  recentGradingResults,
} from '../apps/api/dist/platform/health/grading-queue.js';
const prisma = new PrismaService();
try {
  await prisma.$connect();
  const heartbeat = await prisma.workerHeartbeat.findUnique({
    where: { name: 'grading' },
  });
  const now = new Date();
  const queue = await gradingQueue(prisma);
  const recentResults = await recentGradingResults(prisma, now);
  const recentErrors = await countRecentExecutorFailures(prisma, now);
  const expiredWhere = { expiresAt: { lte: now }, finishedAt: null };
  const expired = await prisma.assessmentRun.aggregate({
    where: expiredWhere,
    _count: { _all: true },
    _min: { expiresAt: true },
  });
  const assessmentsAwaitingRetry = await prisma.assessmentRun.count({
    where: { ...expiredWhere, sweepRetryAt: { gt: now } },
  });
  const oldestExpiredAssessmentAt = expired._min.expiresAt;
  const failed =
    !heartbeat ||
    Date.now() - heartbeat.updatedAt.getTime() > 120000 ||
    (!!queue.oldestPendingAt &&
      now.getTime() - queue.oldestPendingAt.getTime() > 10 * 60000) ||
    (!!oldestExpiredAssessmentAt &&
      now.getTime() - oldestExpiredAssessmentAt.getTime() > 10 * 60000) ||
    recentErrors > 0;
  console.log(
    JSON.stringify({
      event: failed ? 'operations_alert' : 'operations_ok',
      workerUpdatedAt: heartbeat?.updatedAt ?? null,
      ...queue,
      oldestAttemptAt: queue.oldestPendingAt,
      expiredAssessments: expired._count._all,
      assessmentsAwaitingRetry,
      oldestExpiredAssessmentAt,
      recentResults,
      recentErrors,
    }),
  );
  process.exitCode = failed ? 1 : 0;
} catch {
  console.error(JSON.stringify({ event: 'operations_unavailable' }));
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
