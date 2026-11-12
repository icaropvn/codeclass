ALTER TABLE "Activity" ADD COLUMN "versionSecret" UUID NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE "Submission" ADD COLUMN "contentVersionSnapshot" TEXT;
