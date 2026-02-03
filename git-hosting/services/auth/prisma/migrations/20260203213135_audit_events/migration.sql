-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('PAT_CREATED', 'PAT_REVOKED', 'GRANT_UPSERTED', 'GRANT_REVOKED');

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "userHandle" TEXT,
    "actorUserId" TEXT,
    "actorUserHandle" TEXT,
    "action" "AuditAction" NOT NULL,
    "repoId" TEXT,
    "patId" TEXT,
    "subjectUserId" TEXT,
    "subjectUserHandle" TEXT,
    "ip" TEXT,
    "userAgent" TEXT,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AuditEvent_userId_createdAt_idx" ON "AuditEvent"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditEvent_action_createdAt_idx" ON "AuditEvent"("action", "createdAt");
