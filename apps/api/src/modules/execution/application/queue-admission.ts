import { Prisma } from '../../../generated/prisma/client';

export const activeGradingStatuses = ['QUEUED', 'RUNNING'] as const;
export const deferredAssessmentGrading = {
  status: 'RECORDED',
  rewardEligible: false,
  assessmentAnswer: { isNot: null },
  testCases: { some: {} },
} satisfies Prisma.SubmissionWhereInput;

export function gradingCapacity(env: NodeJS.ProcessEnv = process.env) {
  function limit(name: string, fallback: number) {
    const text = env[name];
    if (text === undefined) return fallback;
    const value = Number(text);
    if (!/^[1-9]\d*$/.test(text) || !Number.isSafeInteger(value))
      throw new Error(`${name} deve ser um inteiro positivo.`);
    return value;
  }
  const total = limit('GRADING_MAX_PENDING', 50);
  const perUser = limit('GRADING_MAX_PENDING_PER_USER', 2);
  if (perUser > total)
    throw new Error(
      'O limite por conta deve ser menor ou igual ao limite global.',
    );
  return { total, perUser };
}

// All producers acquire this transaction lock before counting and admitting work.
export async function gradingOccupancy(tx: Prisma.TransactionClient) {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(246817, 1)`;
  const users = await tx.submission.groupBy({
    by: ['userId'],
    where: { status: { in: [...activeGradingStatuses] } },
    _count: { _all: true },
  });
  return {
    total: users.reduce((sum, user) => sum + user._count._all, 0),
    byUser: new Map(users.map((user) => [user.userId, user._count._all])),
  };
}

export function saturatedGradingUsers(
  counts: Map<string, number>,
  perUser: number,
) {
  return [...counts]
    .filter(([, count]) => count >= perUser)
    .map(([userId]) => userId);
}
