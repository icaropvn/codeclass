ALTER TYPE "SubmissionStatus" ADD VALUE 'QUEUED';
ALTER TYPE "SubmissionStatus" ADD VALUE 'RUNNING';
ALTER TYPE "SubmissionStatus" ADD VALUE 'ACCEPTED';
ALTER TYPE "SubmissionStatus" ADD VALUE 'WRONG_ANSWER';
ALTER TYPE "SubmissionStatus" ADD VALUE 'TIME_LIMIT';
ALTER TYPE "SubmissionStatus" ADD VALUE 'COMPILATION_ERROR';
ALTER TYPE "SubmissionStatus" ADD VALUE 'RUNTIME_ERROR';
ALTER TYPE "SubmissionStatus" ADD VALUE 'EXECUTOR_ERROR';
ALTER TYPE "SubmissionStatus" ADD VALUE 'UNKNOWN';

CREATE TYPE "SubmissionCaseStatus" AS ENUM ('PENDING', 'SENDING', 'SENT', 'ACCEPTED');
ALTER TABLE "Submission" ADD COLUMN "leaseOwner" UUID, ADD COLUMN "leaseUntil" TIMESTAMP(3), ADD COLUMN "nextCheckAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "SubmissionTestCase" ADD COLUMN "status" "SubmissionCaseStatus" NOT NULL DEFAULT 'PENDING', ADD COLUMN "executorToken" TEXT, ADD COLUMN "sentAt" TIMESTAMP(3);
CREATE INDEX "Submission_status_nextCheckAt_idx" ON "Submission"("status", "nextCheckAt");

CREATE TABLE "ActivityCompletion" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "activityId" UUID NOT NULL,
  "submissionId" UUID,
  "xp" INTEGER NOT NULL,
  "points" INTEGER NOT NULL,
  "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ActivityCompletion_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ActivityCompletion_userId_activityId_key" ON "ActivityCompletion"("userId", "activityId");
CREATE UNIQUE INDEX "ActivityCompletion_submissionId_key" ON "ActivityCompletion"("submissionId");
ALTER TABLE "ActivityCompletion" ADD CONSTRAINT "ActivityCompletion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ActivityCompletion" ADD CONSTRAINT "ActivityCompletion_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ActivityCompletion" ADD CONSTRAINT "ActivityCompletion_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "Submission"("id") ON DELETE SET NULL ON UPDATE CASCADE;
