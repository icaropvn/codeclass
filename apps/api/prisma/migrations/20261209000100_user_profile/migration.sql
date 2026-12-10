ALTER TABLE "User"
  ADD COLUMN "bio" VARCHAR(160) NOT NULL DEFAULT '',
  ADD COLUMN "avatar" TEXT,
  ADD COLUMN "inviteCode" VARCHAR(23) NOT NULL
    DEFAULT ('CC-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 20)));

CREATE UNIQUE INDEX "User_inviteCode_key" ON "User"("inviteCode");
