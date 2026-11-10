CREATE TABLE "Classroom" (
  "id" UUID NOT NULL,
  "name" VARCHAR(100) NOT NULL,
  "mentorId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Classroom_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Classroom_mentorId_createdAt_idx" ON "Classroom"("mentorId", "createdAt");
ALTER TABLE "Classroom" ADD CONSTRAINT "Classroom_mentorId_fkey" FOREIGN KEY ("mentorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
