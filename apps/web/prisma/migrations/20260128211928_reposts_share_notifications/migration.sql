-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'POST_REPOSTED';
ALTER TYPE "NotificationType" ADD VALUE 'POST_SHARED';

-- AlterTable
ALTER TABLE "Post" ADD COLUMN     "repostOfId" TEXT;

-- CreateIndex
CREATE INDEX "Post_repostOfId_createdAt_idx" ON "Post"("repostOfId", "createdAt");

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_repostOfId_fkey" FOREIGN KEY ("repostOfId") REFERENCES "Post"("id") ON DELETE SET NULL ON UPDATE CASCADE;
