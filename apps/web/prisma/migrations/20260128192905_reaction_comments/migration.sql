-- CreateTable
CREATE TABLE "ReactionComment" (
    "id" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "postLikeId" TEXT,
    "projectLikeId" TEXT,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReactionComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReactionComment_authorId_createdAt_idx" ON "ReactionComment"("authorId", "createdAt");

-- CreateIndex
CREATE INDEX "ReactionComment_postLikeId_createdAt_idx" ON "ReactionComment"("postLikeId", "createdAt");

-- CreateIndex
CREATE INDEX "ReactionComment_projectLikeId_createdAt_idx" ON "ReactionComment"("projectLikeId", "createdAt");

-- AddForeignKey
ALTER TABLE "ReactionComment" ADD CONSTRAINT "ReactionComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReactionComment" ADD CONSTRAINT "ReactionComment_postLikeId_fkey" FOREIGN KEY ("postLikeId") REFERENCES "PostLike"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReactionComment" ADD CONSTRAINT "ReactionComment_projectLikeId_fkey" FOREIGN KEY ("projectLikeId") REFERENCES "ProjectLike"("id") ON DELETE CASCADE ON UPDATE CASCADE;
