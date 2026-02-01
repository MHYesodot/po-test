-- Make passwordHash nullable to support OAuth-only users.
ALTER TABLE "User" ALTER COLUMN "passwordHash" DROP NOT NULL;
