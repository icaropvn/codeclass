CREATE TABLE "ClassroomAssignment" (
  "id" UUID NOT NULL,
  "classroomId" UUID NOT NULL,
  "activityId" UUID NOT NULL,
  "dueAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ClassroomAssignment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ClassroomAssignment_classroomId_activityId_key" ON "ClassroomAssignment"("classroomId", "activityId");
CREATE INDEX "ClassroomAssignment_activityId_idx" ON "ClassroomAssignment"("activityId");
ALTER TABLE "ClassroomAssignment" ADD CONSTRAINT "ClassroomAssignment_classroomId_fkey" FOREIGN KEY ("classroomId") REFERENCES "Classroom"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClassroomAssignment" ADD CONSTRAINT "ClassroomAssignment_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
