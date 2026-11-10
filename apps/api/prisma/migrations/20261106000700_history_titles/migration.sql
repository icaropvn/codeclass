ALTER TABLE "Submission" ADD COLUMN "activityTitle" VARCHAR(200), ADD COLUMN "trackTitle" VARCHAR(100);
ALTER TABLE "ActivityCompletion" ADD COLUMN "activityTitle" VARCHAR(200), ADD COLUMN "trackTitle" VARCHAR(100);

UPDATE "Submission" s SET "activityTitle" = a.title, "trackTitle" = t.title
FROM "Activity" a JOIN "LearningTrack" t ON t.id = a."trackId" WHERE a.id = s."activityId";
UPDATE "ActivityCompletion" c SET "activityTitle" = a.title, "trackTitle" = t.title
FROM "Activity" a JOIN "LearningTrack" t ON t.id = a."trackId" WHERE a.id = c."activityId";

ALTER TABLE "Submission" ALTER COLUMN "activityTitle" SET NOT NULL, ALTER COLUMN "trackTitle" SET NOT NULL;
ALTER TABLE "ActivityCompletion" ALTER COLUMN "activityTitle" SET NOT NULL, ALTER COLUMN "trackTitle" SET NOT NULL;

CREATE INDEX "Submission_userId_createdAt_idx" ON "Submission"("userId", "createdAt");
CREATE INDEX "ActivityCompletion_userId_completedAt_idx" ON "ActivityCompletion"("userId", "completedAt");
