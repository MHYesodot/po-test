-- Add repo-related audit actions.
-- Prisma maps this enum to the Postgres type "auth"."AuditAction".

ALTER TYPE "auth"."AuditAction" ADD VALUE IF NOT EXISTS 'REPO_CREATED';
ALTER TYPE "auth"."AuditAction" ADD VALUE IF NOT EXISTS 'REPO_UPDATED';
ALTER TYPE "auth"."AuditAction" ADD VALUE IF NOT EXISTS 'REPO_DELETED';
