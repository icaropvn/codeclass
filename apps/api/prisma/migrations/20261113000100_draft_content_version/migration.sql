-- Older drafts do not establish which activity version the student saw.
ALTER TABLE "ActivityDraft" ADD COLUMN "contentVersion" TEXT;
