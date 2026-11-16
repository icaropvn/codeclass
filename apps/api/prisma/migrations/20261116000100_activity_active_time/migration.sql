ALTER TABLE "Submission" ADD COLUMN "activeTimeMsSnapshot" INTEGER;
ALTER TABLE "ActivityCompletion" ADD COLUMN "activeTimeMs" INTEGER;
ALTER TABLE "ClassroomArchivedCompletion" ADD COLUMN "activeTimeMs" INTEGER;

CREATE TABLE "ActivityTimeSession" (
  "id" UUID NOT NULL, "userId" UUID NOT NULL, "activityId" UUID NOT NULL,
  "lastSequence" INTEGER NOT NULL, "incomplete" BOOLEAN NOT NULL DEFAULT false, "lastSeenAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ActivityTimeSession_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ActivityTimeSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ActivityTimeSession_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ActivityTimeSession_userId_activityId_idx" ON "ActivityTimeSession"("userId", "activityId");
CREATE TABLE "ActivityTimeInterval" (
  "id" UUID NOT NULL, "sessionId" UUID NOT NULL, "userId" UUID NOT NULL, "activityId" UUID NOT NULL,
  "startedAt" TIMESTAMP(3) NOT NULL, "endedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ActivityTimeInterval_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ActivityTimeInterval_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ActivityTimeSession"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ActivityTimeInterval_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ActivityTimeInterval_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ActivityTimeInterval_userId_activityId_startedAt_idx" ON "ActivityTimeInterval"("userId", "activityId", "startedAt");
