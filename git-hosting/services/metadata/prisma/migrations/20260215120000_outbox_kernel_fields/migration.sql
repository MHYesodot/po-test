-- Add kernel envelope fields to OutboxEvent
ALTER TABLE "OutboxEvent"
ADD COLUMN "principalId" TEXT NOT NULL DEFAULT 'system',
ADD COLUMN "orgId" TEXT NOT NULL DEFAULT 'local',
ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'local',
ADD COLUMN "correlationId" TEXT NOT NULL DEFAULT 'local',
ADD COLUMN "causationId" TEXT NOT NULL DEFAULT 'local',
ADD COLUMN "payloadSchema" TEXT NOT NULL DEFAULT 'v0';

CREATE INDEX "OutboxEvent_correlationId_createdAt_idx" ON "OutboxEvent"("correlationId", "createdAt");
