import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

const globalForDb = globalThis as unknown as {
  pgPool?: Pool;
};

export function createPrisma(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set');
  }

  if (!globalForDb.pgPool) {
    globalForDb.pgPool = new Pool({ connectionString });
  }

  const adapter = new PrismaPg(globalForDb.pgPool);

  return new PrismaClient({
    adapter,
    log: []
  });
}
