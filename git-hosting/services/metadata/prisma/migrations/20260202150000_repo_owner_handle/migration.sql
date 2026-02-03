-- Add optional owner handle to support pretty clone URLs
ALTER TABLE "Repo"
ADD COLUMN "ownerHandle" TEXT;

CREATE INDEX "Repo_ownerType_ownerHandle_name_idx" ON "Repo"("ownerType", "ownerHandle", "name");
