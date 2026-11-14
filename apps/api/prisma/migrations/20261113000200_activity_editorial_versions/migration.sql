CREATE TYPE "ActivityVersionChange" AS ENUM ('BASELINE', 'EDITORIAL', 'RELEVANT');

ALTER TABLE "User" ADD COLUMN "contentAdmin" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "ActivityVersion" (
    "id" UUID NOT NULL,
    "activityId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "change" "ActivityVersionChange" NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "content" TEXT NOT NULL,
    "starterCode" TEXT,
    "gradingRevision" INTEGER,
    "testCases" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ActivityVersion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ActivityVersion_activityId_number_key" ON "ActivityVersion"("activityId", "number");
ALTER TABLE "ActivityVersion" ADD CONSTRAINT "ActivityVersion_activityId_fkey"
    FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
