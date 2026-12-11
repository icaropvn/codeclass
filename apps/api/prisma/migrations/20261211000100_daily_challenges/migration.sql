CREATE TABLE "DailyChallengeDay" (
    "userId" UUID NOT NULL,
    "day" VARCHAR(10) NOT NULL,
    "missionKeys" TEXT[],
    "completedKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "theoryIds" UUID[] DEFAULT ARRAY[]::UUID[],
    "choiceIds" UUID[] DEFAULT ARRAY[]::UUID[],
    "codingIds" UUID[] DEFAULT ARRAY[]::UUID[],
    CONSTRAINT "DailyChallengeDay_pkey" PRIMARY KEY ("userId", "day"),
    CONSTRAINT "DailyChallengeDay_userId_fkey" FOREIGN KEY ("userId")
        REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
