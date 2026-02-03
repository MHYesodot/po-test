-- Drop FK to local User table; we now reference Codeza user ids directly.
ALTER TABLE "RepoGrant" DROP CONSTRAINT IF EXISTS "RepoGrant_userId_fkey";

-- Add optional userHandle for convenience/debugging.
ALTER TABLE "RepoGrant" ADD COLUMN IF NOT EXISTS "userHandle" TEXT;

-- Drop the legacy local User table (not used in integrated mode).
DROP TABLE IF EXISTS "User";

-- Add token scopes enum.
DO $$ BEGIN
  CREATE TYPE "TokenScope" AS ENUM ('REPO_READ', 'REPO_WRITE', 'REPO_ADMIN');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Create PAT table.
CREATE TABLE IF NOT EXISTS "PersonalAccessToken" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "scopes" "TokenScope"[] NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastUsedAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  CONSTRAINT "PersonalAccessToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PersonalAccessToken_tokenHash_key" ON "PersonalAccessToken"("tokenHash");
CREATE INDEX IF NOT EXISTS "PersonalAccessToken_userId_idx" ON "PersonalAccessToken"("userId");
CREATE INDEX IF NOT EXISTS "PersonalAccessToken_revokedAt_idx" ON "PersonalAccessToken"("revokedAt");
