ALTER TABLE "Classroom" ADD COLUMN "archivedAt" TIMESTAMP(3);
ALTER TABLE "ClassroomAssignment" ADD COLUMN "archivedActivityTitle" VARCHAR(200), ADD COLUMN "archivedTrackTitle" VARCHAR(100);

CREATE TABLE "ClassroomArchivedCompletion" (
  "assignmentId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "completedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ClassroomArchivedCompletion_pkey" PRIMARY KEY ("assignmentId", "userId")
);
ALTER TABLE "ClassroomArchivedCompletion" ADD CONSTRAINT "ClassroomArchivedCompletion_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "ClassroomAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClassroomArchivedCompletion" ADD CONSTRAINT "ClassroomArchivedCompletion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ClassroomArchivedAttempt" (
  "assignmentId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "submissionId" UUID NOT NULL,
  "status" "SubmissionStatus" NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ClassroomArchivedAttempt_pkey" PRIMARY KEY ("assignmentId", "userId", "submissionId")
);
CREATE INDEX "ClassroomArchivedAttempt_assignmentId_userId_createdAt_idx" ON "ClassroomArchivedAttempt"("assignmentId", "userId", "createdAt");
ALTER TABLE "ClassroomArchivedAttempt" ADD CONSTRAINT "ClassroomArchivedAttempt_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "ClassroomAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClassroomArchivedAttempt" ADD CONSTRAINT "ClassroomArchivedAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClassroomArchivedAttempt" ADD CONSTRAINT "ClassroomArchivedAttempt_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "Submission"("id") ON DELETE CASCADE ON UPDATE CASCADE;
