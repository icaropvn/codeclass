ALTER TYPE "ActivityKind" ADD VALUE 'MULTIPLE_CHOICE';
CREATE TYPE "Difficulty" AS ENUM ('BEGINNER', 'INTERMEDIATE', 'ADVANCED');
ALTER TABLE "LearningTrack" ADD COLUMN "topic" VARCHAR(100) NOT NULL DEFAULT 'programacao', ADD COLUMN "difficulty" "Difficulty" NOT NULL DEFAULT 'BEGINNER', ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Activity" ADD COLUMN "choiceOptions" TEXT[] NOT NULL DEFAULT '{}', ADD COLUMN "correctOption" INTEGER;
ALTER TABLE "ActivityVersion" ADD COLUMN "choiceOptions" TEXT[] NOT NULL DEFAULT '{}', ADD COLUMN "correctOption" INTEGER;
ALTER TABLE "Submission" ADD COLUMN "choiceOptionsSnapshot" TEXT[] NOT NULL DEFAULT '{}', ADD COLUMN "rewardEligible" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_choice_answer" CHECK ("correctOption" IS NULL OR ("correctOption" >= 0 AND "correctOption" < cardinality("choiceOptions")));
