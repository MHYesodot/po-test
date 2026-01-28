-- CreateEnum
CREATE TYPE "Visibility" AS ENUM ('PRIVATE', 'FRIENDS', 'PUBLIC', 'PUBLIC_EXCEPT');

-- AlterTable
ALTER TABLE "Post" ADD COLUMN     "visibility" "Visibility" NOT NULL DEFAULT 'PUBLIC';

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "visibility" "Visibility" NOT NULL DEFAULT 'PUBLIC';

-- CreateTable
CREATE TABLE "ProjectVisibilityExclusion" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "ProjectVisibilityExclusion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PostVisibilityExclusion" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "PostVisibilityExclusion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProjectVisibilityExclusion_userId_idx" ON "ProjectVisibilityExclusion"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectVisibilityExclusion_projectId_userId_key" ON "ProjectVisibilityExclusion"("projectId", "userId");

-- CreateIndex
CREATE INDEX "PostVisibilityExclusion_userId_idx" ON "PostVisibilityExclusion"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "PostVisibilityExclusion_postId_userId_key" ON "PostVisibilityExclusion"("postId", "userId");

-- AddForeignKey
ALTER TABLE "ProjectVisibilityExclusion" ADD CONSTRAINT "ProjectVisibilityExclusion_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectVisibilityExclusion" ADD CONSTRAINT "ProjectVisibilityExclusion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostVisibilityExclusion" ADD CONSTRAINT "PostVisibilityExclusion_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostVisibilityExclusion" ADD CONSTRAINT "PostVisibilityExclusion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
