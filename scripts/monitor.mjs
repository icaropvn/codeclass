import { PrismaService } from '../apps/api/dist/platform/database/prisma.service.js';
const prisma = new PrismaService();
try {
  await prisma.$connect();
  const heartbeat = await prisma.workerHeartbeat.findUnique({
    where: { name: 'grading' },
  });
  const oldest = await prisma.submission.findFirst({
    where: { status: { in: ['QUEUED', 'RUNNING'] } },
    orderBy: { createdAt: 'asc' },
    select: { createdAt: true },
  });
  const recentErrors = await prisma.submission.count({
    where: {
      status: { in: ['UNKNOWN', 'EXECUTOR_ERROR'] },
      createdAt: { gte: new Date(Date.now() - 15 * 60000) },
    },
  });
  const failed =
    !heartbeat ||
    Date.now() - heartbeat.updatedAt.getTime() > 120000 ||
    (!!oldest && Date.now() - oldest.createdAt.getTime() > 10 * 60000) ||
    recentErrors > 0;
  console.log(
    JSON.stringify({
      event: failed ? 'operations_alert' : 'operations_ok',
      workerUpdatedAt: heartbeat?.updatedAt ?? null,
      oldestAttemptAt: oldest?.createdAt ?? null,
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
