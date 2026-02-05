-- Soft delete support
ALTER TABLE "Repo"
ADD COLUMN "deletedAt" TIMESTAMP(3);

CREATE INDEX "Repo_deletedAt_idx" ON "Repo"("deletedAt");
