-- CreateEnum
CREATE TYPE "ReactionType" AS ENUM ('LIKE', 'LOVE', 'CELEBRATE', 'SUPPORT', 'INSIGHTFUL', 'FUNNY');

-- AlterTable
ALTER TABLE "PostLike" ADD COLUMN     "reaction" "ReactionType" NOT NULL DEFAULT 'LIKE';

-- AlterTable
ALTER TABLE "ProjectLike" ADD COLUMN     "reaction" "ReactionType" NOT NULL DEFAULT 'LIKE';
