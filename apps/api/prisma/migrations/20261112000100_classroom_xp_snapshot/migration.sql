ALTER TABLE "Classroom" ADD COLUMN "archivedXpCaptured" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ClassroomArchivedCompletion" ADD COLUMN "xp" INTEGER;
