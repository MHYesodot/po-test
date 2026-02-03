-- Add event envelope fields to OutboxEvent
ALTER TABLE "OutboxEvent"
ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "aggregateType" TEXT,
ADD COLUMN "aggregateId" TEXT,
ADD COLUMN "idempotencyKey" TEXT,
ADD COLUMN "traceId" TEXT;

-- Indexes for querying/uniqueness
CREATE INDEX "OutboxEvent_aggregateId_createdAt_idx" ON "OutboxEvent"("aggregateId", "createdAt");
CREATE UNIQUE INDEX "OutboxEvent_idempotencyKey_key" ON "OutboxEvent"("idempotencyKey");
