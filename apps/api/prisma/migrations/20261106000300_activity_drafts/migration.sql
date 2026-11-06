-- CreateTable
CREATE TABLE "ActivityDraft" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "activityId" UUID NOT NULL,
    "sourceCode" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActivityDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ActivityDraft_activityId_idx" ON "ActivityDraft"("activityId");

-- CreateIndex
CREATE UNIQUE INDEX "ActivityDraft_userId_activityId_key" ON "ActivityDraft"("userId", "activityId");

-- AddForeignKey
ALTER TABLE "ActivityDraft" ADD CONSTRAINT "ActivityDraft_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityDraft" ADD CONSTRAINT "ActivityDraft_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
