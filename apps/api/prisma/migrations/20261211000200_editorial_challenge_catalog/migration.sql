CREATE TABLE "DailyMissionDefinition" (
    "id" UUID PRIMARY KEY,
    "title" VARCHAR(200) NOT NULL,
    "activities" INTEGER NOT NULL DEFAULT 0,
    "theory" INTEGER NOT NULL DEFAULT 0,
    "choices" INTEGER NOT NULL DEFAULT 0,
    "coding" INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE "GeneralChallengeList" (
    "id" UUID PRIMARY KEY,
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "medalTitle" VARCHAR(200) NOT NULL
);

CREATE TABLE "GeneralChallengeDefinition" (
    "id" UUID PRIMARY KEY,
    "listKey" VARCHAR(36) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "metric" VARCHAR(32) NOT NULL,
    "target" INTEGER NOT NULL
);

CREATE INDEX "GeneralChallengeDefinition_listKey_idx"
    ON "GeneralChallengeDefinition"("listKey");
