import { awardAchievements } from '../../assessments/achievements';
import { recordDailyActivity } from '../../assessments/daily-challenges';
import { ContentAccessService } from '../../plans/application/content-access.service';
import { PlansService } from '../../plans/application/plans.service';
import { randomUUID } from 'node:crypto';
import {
  Prisma,
  type SubmissionStatus,
} from '../../../generated/prisma/client';
import { PrismaService } from '../../../platform/database/prisma.service';
import {
  POINTS_PER_ACTIVITY,
  XP_PER_ACTIVITY,
} from '../../progress/application/rewards';
import {
  ExecutionConfigurationError,
  ExecutionRequestError,
  type ExecutionStatus,
} from '../infrastructure/judge0-client';

import {
  deferredAssessmentGrading,
  gradingCapacity,
  gradingOccupancy,
  saturatedGradingUsers,
} from './queue-admission';

export interface CodeExecutor {
  findCLanguageId(): Promise<number>;
  submit(input: {
    languageId: number;
    sourceCode: string;
    stdin: string;
  }): Promise<string>;
  status(
    id: string,
    expectedOutput: string,
    captureOutput?: (output: Buffer) => void,
  ): Promise<ExecutionStatus>;
}

export interface SynchronousCodeExecutor {
  verifyConfiguration(): Promise<void>;
  executeCase(
    input: { sourceCode: string; stdin: string; expectedOutput: string },
    captureOutput?: (output: Buffer) => void,
  ): Promise<ExecutionStatus>;
}

const leaseMs = 90_000;
const pollMs = 1_000;
const unavailableMs = 5_000;
const feedbackLimit = 16_384;

function wrongAnswerFeedback(input: string, expected: string, actual: Buffer) {
  function bounded(value: Buffer) {
    return {
      base64: value.subarray(0, feedbackLimit).toString('base64'),
      truncated: value.length > feedbackLimit,
    };
  }
  return {
    input: bounded(Buffer.from(input, 'utf8')),
    expected: bounded(Buffer.from(expected, 'utf8')),
    actual: bounded(actual),
  };
}
const terminalStatuses: Partial<Record<ExecutionStatus, SubmissionStatus>> = {
  wrong_answer: 'WRONG_ANSWER',
  time_limit: 'TIME_LIMIT',
  compilation_error: 'COMPILATION_ERROR',
  runtime_error: 'RUNTIME_ERROR',
  executor_error: 'EXECUTOR_ERROR',
};

class LeaseLostError extends Error {}

export class GradingWorker {
  private readonly capacity = gradingCapacity();
  private readonly access: ContentAccessService;
  constructor(
    private readonly prisma: PrismaService,
    private readonly executor: CodeExecutor | SynchronousCodeExecutor,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.access = new ContentAccessService(prisma, new PlansService(prisma));
  }

  private async admitAssessment() {
    const waiting = await this.prisma.submission.findFirst({
      where: deferredAssessmentGrading,
      select: { id: true },
    });
    if (!waiting) return;

    await this.prisma.$transaction(
      async (tx) => {
        const occupancy = await gradingOccupancy(tx);
        if (occupancy.total >= this.capacity.total) return;
        const saturatedUsers = saturatedGradingUsers(
          occupancy.byUser,
          this.capacity.perUser,
        );
        const candidate = await tx.submission.findFirst({
          where: {
            ...deferredAssessmentGrading,
            userId: { notIn: saturatedUsers },
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { id: true },
        });
        if (!candidate) return;
        await tx.submission.updateMany({
          where: { id: candidate.id, ...deferredAssessmentGrading },
          data: { status: 'QUEUED', nextCheckAt: this.now() },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  private async claim() {
    const now = this.now();
    const eligibility: Prisma.SubmissionWhereInput = {
      status: { in: ['QUEUED', 'RUNNING'] },
      nextCheckAt: { lte: now },
      OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }],
    };
    const candidate = await this.prisma.submission.findFirst({
      where: eligibility,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
    if (!candidate) return null;
    const owner = randomUUID();
    const claimed = await this.prisma.submission.updateMany({
      where: { ...eligibility, id: candidate.id },
      data: {
        status: 'RUNNING',
        leaseOwner: owner,
        leaseUntil: new Date(now.getTime() + leaseMs),
      },
    });
    return claimed.count === 1 ? { id: candidate.id, owner } : null;
  }

  private async owned(
    tx: Prisma.TransactionClient,
    id: string,
    owner: string,
    data: Prisma.SubmissionUpdateManyMutationInput,
  ) {
    const updated = await tx.submission.updateMany({
      where: {
        id,
        status: 'RUNNING',
        leaseOwner: owner,
        leaseUntil: { gt: this.now() },
      },
      data,
    });
    if (updated.count !== 1) throw new LeaseLostError();
  }

  private async release(
    id: string,
    owner: string,
    status: SubmissionStatus,
    delayMs = 0,
    feedback?: Prisma.InputJsonValue,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await this.owned(tx, id, owner, {
        status,
        leaseOwner: null,
        leaseUntil: null,
        // Terminal executor failures use this instant for operational alerts.
        nextCheckAt: new Date(this.now().getTime() + delayMs),
        ...(feedback === undefined ? {} : { feedback }),
      });
    });
  }

  private async markSending(id: string, owner: string, caseId: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.owned(tx, id, owner, {
        leaseUntil: new Date(this.now().getTime() + leaseMs),
      });
      const updated = await tx.submissionTestCase.updateMany({
        where: { id: caseId, submissionId: id, status: 'PENDING' },
        data: { status: 'SENDING' },
      });
      if (updated.count !== 1) throw new LeaseLostError();
    });
  }

  private async afterSend(
    id: string,
    owner: string,
    caseId: string,
    token: string | null,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await this.owned(tx, id, owner, {
        status: token === null ? 'QUEUED' : 'RUNNING',
        leaseOwner: null,
        leaseUntil: null,
        nextCheckAt: new Date(
          this.now().getTime() + (token === null ? unavailableMs : pollMs),
        ),
      });
      const updated = await tx.submissionTestCase.updateMany({
        where: { id: caseId, submissionId: id, status: 'SENDING' },
        data:
          token === null
            ? { status: 'PENDING' }
            : { status: 'SENT', executorToken: token, sentAt: this.now() },
      });
      if (updated.count !== 1) throw new LeaseLostError();
    });
  }

  private async acceptCase(
    id: string,
    owner: string,
    caseId: string,
    final: boolean,
    userId: string,
    activityId: string,
    activityTitle: string,
    trackTitle: string,
    rewardEligible: boolean,
    caseStatus: 'SENDING' | 'SENT' = 'SENT',
  ) {
    await this.prisma.$transaction(async (tx) => {
      if (final && rewardEligible)
        await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId}::uuid FOR UPDATE`;
      await this.owned(tx, id, owner, {
        status: final ? 'ACCEPTED' : 'QUEUED',
        leaseOwner: null,
        leaseUntil: null,
        nextCheckAt: this.now(),
      });
      const updated = await tx.submissionTestCase.updateMany({
        where: { id: caseId, submissionId: id, status: caseStatus },
        data: { status: 'ACCEPTED' },
      });
      if (updated.count !== 1) throw new LeaseLostError();
      if (final && rewardEligible) {
        await tx.$executeRaw`INSERT INTO "ActivityCompletion" ("id", "userId", "activityId", "submissionId", "activityTitle", "trackTitle", "xp", "points", "activeTimeMs") SELECT ${randomUUID()}::uuid, ${userId}::uuid, ${activityId}::uuid, ${id}::uuid, ${activityTitle}, ${trackTitle}, ${XP_PER_ACTIVITY}, ${POINTS_PER_ACTIVITY}, "activeTimeMsSnapshot" FROM "Submission" WHERE id = ${id}::uuid ON CONFLICT ("userId", "activityId") DO NOTHING`;
        await tx.activityTimeSession.deleteMany({
          where: { userId, activityId },
        });
        await recordDailyActivity(
          tx,
          this.access,
          userId,
          activityId,
          'CODING',
          this.now(),
        );
        await awardAchievements(tx, userId);
      }
    });
  }

  async processOnce(): Promise<boolean> {
    await this.admitAssessment();
    const claim = await this.claim();
    if (!claim) return false;
    const { id, owner } = claim;
    try {
      const submission = await this.prisma.submission.findFirst({
        where: { id, leaseOwner: owner, status: 'RUNNING' },
        select: {
          id: true,
          rewardEligible: true,
          userId: true,
          activityId: true,
          sourceCode: true,
          activityTitle: true,
          trackTitle: true,
          testCases: {
            orderBy: { position: 'asc' },
            select: {
              id: true,
              status: true,
              stdin: true,
              expectedOutput: true,
              executorToken: true,
              sentAt: true,
            },
          },
        },
      });
      if (!submission) return true;
      const current = submission.testCases.find(
        (item) => item.status !== 'ACCEPTED',
      );
      if (!current) {
        await this.release(id, owner, 'EXECUTOR_ERROR');
        return true;
      }
      if (current.status === 'SENDING') {
        await this.release(id, owner, 'UNKNOWN');
        return true;
      }
      if (current.status === 'PENDING') {
        if ('executeCase' in this.executor) {
          try {
            await this.executor.verifyConfiguration();
          } catch {
            await this.release(id, owner, 'QUEUED', unavailableMs);
            return true;
          }
          await this.markSending(id, owner, current.id);
          let result: ExecutionStatus;
          let actualOutput: Buffer | undefined;
          try {
            result = await this.executor.executeCase(
              {
                sourceCode: submission.sourceCode,
                stdin: current.stdin,
                expectedOutput: current.expectedOutput,
              },
              (output) => {
                actualOutput = output;
              },
            );
          } catch {
            await this.release(id, owner, 'UNKNOWN');
            return true;
          }
          if (result === 'accepted') {
            await this.acceptCase(
              id,
              owner,
              current.id,
              submission.testCases.every(
                (item) => item.id === current.id || item.status === 'ACCEPTED',
              ),
              submission.userId,
              submission.activityId,
              submission.activityTitle,
              submission.trackTitle,
              submission.rewardEligible,
              'SENDING',
            );
          } else {
            await this.release(
              id,
              owner,
              terminalStatuses[result] ?? 'EXECUTOR_ERROR',
              0,
              result === 'wrong_answer' &&
                submission.rewardEligible &&
                actualOutput !== undefined
                ? wrongAnswerFeedback(
                    current.stdin,
                    current.expectedOutput,
                    actualOutput,
                  )
                : undefined,
            );
          }
          return true;
        }
        let languageId: number;
        try {
          languageId = await this.executor.findCLanguageId();
        } catch {
          await this.release(id, owner, 'QUEUED', unavailableMs);
          return true;
        }
        await this.markSending(id, owner, current.id);
        try {
          const token = await this.executor.submit({
            languageId,
            sourceCode: submission.sourceCode,
            stdin: current.stdin,
          });
          await this.afterSend(id, owner, current.id, token);
        } catch (error) {
          if (error instanceof LeaseLostError) throw error;
          if (
            error instanceof ExecutionConfigurationError ||
            (error instanceof ExecutionRequestError &&
              error.outcome === 'unavailable')
          )
            await this.afterSend(id, owner, current.id, null);
          else await this.release(id, owner, 'UNKNOWN');
        }
        return true;
      }
      if (!current.executorToken || !current.sentAt) {
        await this.release(id, owner, 'EXECUTOR_ERROR');
        return true;
      }
      const expired =
        this.now().getTime() - current.sentAt.getTime() >= 5 * 60_000;
      let result: ExecutionStatus;
      let actualOutput: Buffer | undefined;
      try {
        if ('executeCase' in this.executor) {
          // A Judge0 token cannot be queried by another executor. Preserve it
          // so switching back can still recover the already submitted case.
          await this.release(id, owner, 'RUNNING', unavailableMs);
          return true;
        }
        result = await this.executor.status(
          current.executorToken,
          current.expectedOutput,
          (output) => {
            actualOutput = output;
          },
        );
      } catch {
        await this.release(
          id,
          owner,
          expired ? 'EXECUTOR_ERROR' : 'RUNNING',
          expired ? 0 : unavailableMs,
        );
        return true;
      }
      if (result === 'queued' || result === 'running') {
        await this.release(
          id,
          owner,
          expired ? 'EXECUTOR_ERROR' : 'RUNNING',
          expired ? 0 : pollMs,
        );
      } else if (result === 'accepted') {
        await this.acceptCase(
          id,
          owner,
          current.id,
          submission.testCases.every(
            (item) => item.id === current.id || item.status === 'ACCEPTED',
          ),
          submission.userId,
          submission.activityId,
          submission.activityTitle,
          submission.trackTitle,
          submission.rewardEligible,
        );
      } else {
        await this.release(
          id,
          owner,
          terminalStatuses[result] ?? 'EXECUTOR_ERROR',
          0,
          result === 'wrong_answer' &&
            submission.rewardEligible &&
            actualOutput !== undefined
            ? wrongAnswerFeedback(
                current.stdin,
                current.expectedOutput,
                actualOutput,
              )
            : undefined,
        );
      }
      return true;
    } catch (error) {
      if (error instanceof LeaseLostError) return true;
      throw error;
    }
  }
}
