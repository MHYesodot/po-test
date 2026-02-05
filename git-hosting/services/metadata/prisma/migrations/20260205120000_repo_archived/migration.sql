-- Add archivedAt for read-only repo archive state
ALTER TABLE "Repo"
ADD COLUMN "archivedAt" TIMESTAMP(3);
