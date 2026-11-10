CREATE TABLE "ClassroomInvitation" (
  "id" UUID NOT NULL,
  "classroomId" UUID NOT NULL,
  "email" VARCHAR(254) NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ClassroomInvitation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ClassroomInvitation_tokenHash_key" ON "ClassroomInvitation"("tokenHash");
CREATE UNIQUE INDEX "ClassroomInvitation_classroomId_email_key" ON "ClassroomInvitation"("classroomId", "email");
ALTER TABLE "ClassroomInvitation" ADD CONSTRAINT "ClassroomInvitation_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ClassroomMember" (
  "id" UUID NOT NULL,
  "classroomId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ClassroomMember_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ClassroomMember_classroomId_userId_key" ON "ClassroomMember"("classroomId", "userId");
CREATE INDEX "ClassroomMember_userId_idx" ON "ClassroomMember"("userId");
ALTER TABLE "ClassroomMember" ADD CONSTRAINT "ClassroomMember_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClassroomMember" ADD CONSTRAINT "ClassroomMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
