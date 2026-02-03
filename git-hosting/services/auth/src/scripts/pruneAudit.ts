import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Ensure local dev can run this script directly.
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env'), override: true });

import Fastify from 'fastify';

import { loadEnv } from '../env.js';
import { createPrisma } from '../db.js';

async function main() {
  const env = loadEnv(process.env);

  const app = Fastify({ logger: { level: env.LOG_LEVEL } });
  app.decorate('prisma', createPrisma());

  try {
    const cutoff = new Date(Date.now() - env.AUDIT_RETENTION_DAYS * 24 * 60 * 60 * 1000);

    const result = await app.prisma.auditEvent.deleteMany({
      where: {
        createdAt: { lt: cutoff }
      }
    });

    app.log.info({ deleted: result.count, cutoff }, 'audit prune complete');
  } finally {
    await app.prisma.$disconnect();
  }
}

main().catch(err => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exitCode = 1;
});
