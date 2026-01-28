import crypto from "crypto";

import { Prisma, PrismaClient } from ".prisma/client/default";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  pgPool?: Pool;
  prismaSchemaHash?: string;
};

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

if (!globalForPrisma.pgPool) {
  globalForPrisma.pgPool = new Pool({ connectionString });
}

const adapter = new PrismaPg(globalForPrisma.pgPool);

// In development, Next/Turbopack can keep a PrismaClient instance alive across
// HMR reloads. When the Prisma schema changes (e.g. new columns/fields), that
// stale client can throw PrismaClientValidationError at runtime.
// We fingerprint the current generated schema and recreate the client when it changes.
const schemaHash = crypto
  .createHash("sha256")
  .update(JSON.stringify(Prisma.dmmf.datamodel))
  .digest("hex");

const shouldCreateNewClient =
  !globalForPrisma.prisma ||
  (process.env.NODE_ENV === "development" && globalForPrisma.prismaSchemaHash !== schemaHash);

export const prisma: PrismaClient = shouldCreateNewClient
  ? new PrismaClient({
      adapter,
      log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    })
  : (globalForPrisma.prisma as PrismaClient);

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  globalForPrisma.prismaSchemaHash = schemaHash;
}
