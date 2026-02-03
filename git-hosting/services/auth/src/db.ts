import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

export function createPrisma(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set');
  }

  // NOTE: We use Prisma via `@prisma/adapter-pg` + node-postgres.
  // The Prisma-style `?schema=auth` URL param is NOT applied by node-postgres,
  // so we must set Postgres `search_path` ourselves.
  const url = new URL(connectionString);
  const schema = url.searchParams.get('schema')?.trim() || null;
  if (schema) {
    url.searchParams.delete('schema');
  }
  const pgConnectionString = url.toString();

  const pool = new Pool({ connectionString: pgConnectionString });

  if (schema && /^[A-Za-z_][A-Za-z0-9_]*$/.test(schema)) {
    pool.on('connect', (client) => {
      // Fire-and-forget; if this fails, Prisma will surface missing-table errors.
      void client.query(`SET search_path TO "${schema}"`);
    });
  }

  const adapter = new PrismaPg(pool);

  return new PrismaClient({
    adapter,
    log: []
  });
}
