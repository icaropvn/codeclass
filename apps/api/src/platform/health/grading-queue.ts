import { Prisma } from '../../generated/prisma/client';
import { deferredAssessmentGrading } from '../../modules/execution/application/queue-admission';

async function pending(
  db: Prisma.TransactionClient,
  where: Prisma.SubmissionWhereInput,
) {
  const result = await db.submission.aggregate({
    where,
    _count: { _all: true },
    _min: { createdAt: true },
  });
  return { count: result._count._all, oldest: result._min.createdAt };
}

export async function gradingQueue(db: Prisma.TransactionClient) {
  const queued = await pending(db, { status: 'QUEUED' });
  const running = await pending(db, { status: 'RUNNING' });
  const deferred = await pending(db, deferredAssessmentGrading);
  const oldest = [queued.oldest, running.oldest, deferred.oldest]
    .filter((date): date is Date => date !== null)
    .sort((first, second) => first.getTime() - second.getTime())[0];
  return {
    queued: queued.count,
    running: running.count,
    deferredAssessments: deferred.count,
    oldestQueuedAt: queued.oldest,
    oldestPendingAt: oldest ?? null,
  };
}

export async function recentGradingResults(
  db: Prisma.TransactionClient,
  now: Date,
) {
  const since = new Date(now.getTime() - 15 * 60000);
  return db.$queryRaw<
    Array<{ status: string; count: number; averageResultMs: number }>
  >`
    SELECT s.status::text AS status, count(*)::integer AS count,
      avg(extract(epoch FROM (s."nextCheckAt" - s."createdAt")) * 1000)::double precision
        AS "averageResultMs"
    FROM "Submission" s
    WHERE s.status IN ('ACCEPTED', 'WRONG_ANSWER', 'TIME_LIMIT',
      'COMPILATION_ERROR', 'RUNTIME_ERROR', 'UNKNOWN', 'EXECUTOR_ERROR')
      AND s."nextCheckAt" BETWEEN ${since} AND ${now}
      AND s."nextCheckAt" >= s."createdAt"
      AND EXISTS (SELECT 1 FROM "SubmissionTestCase" c WHERE c."submissionId" = s.id)
    GROUP BY s.status ORDER BY s.status
  `;
}
