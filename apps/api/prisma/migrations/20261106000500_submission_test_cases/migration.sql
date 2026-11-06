ALTER TABLE "Activity" ADD COLUMN "gradingRevision" INTEGER;
ALTER TABLE "Submission" ADD COLUMN "gradingRevision" INTEGER;

CREATE TABLE "ActivityTestCase" (
    "id" UUID NOT NULL,
    "activityId" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "stdin" TEXT NOT NULL,
    "expectedOutput" TEXT NOT NULL,
    CONSTRAINT "ActivityTestCase_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SubmissionTestCase" (
    "id" UUID NOT NULL,
    "submissionId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "stdin" TEXT NOT NULL,
    "expectedOutput" TEXT NOT NULL,
    CONSTRAINT "SubmissionTestCase_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ActivityTestCase_activityId_revision_position_key" ON "ActivityTestCase"("activityId", "revision", "position");
CREATE UNIQUE INDEX "SubmissionTestCase_submissionId_position_key" ON "SubmissionTestCase"("submissionId", "position");
ALTER TABLE "ActivityTestCase" ADD CONSTRAINT "ActivityTestCase_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SubmissionTestCase" ADD CONSTRAINT "SubmissionTestCase_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "Submission"("id") ON DELETE CASCADE ON UPDATE CASCADE;
