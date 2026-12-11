CREATE TABLE "ChallengeXpAward" (
    "userId" UUID NOT NULL,
    "key" VARCHAR(100) NOT NULL,
    "xp" INTEGER NOT NULL CHECK ("xp" > 0),
    CONSTRAINT "ChallengeXpAward_pkey" PRIMARY KEY ("userId", "key"),
    CONSTRAINT "ChallengeXpAward_userId_fkey" FOREIGN KEY ("userId")
        REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
