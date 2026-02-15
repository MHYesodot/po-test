import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Important for local dev: if DATABASE_URL (or other vars) are already set in the
// parent shell (e.g. from apps/web), we still want this service's .env to win.
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env'), override: true });

import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';

import { loadEnv } from './env.js';
import { createPrisma } from './db.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerAuthorizeRoutes } from './routes/authorize.js';
import { registerAuthorizeInternalRoutes } from './routes/authorizeInternal.js';
import { registerPdpDecideRoutes } from './routes/pdpDecide.js';
import { registerGrantRoutes } from './routes/grants.js';
import { registerPatRoutes } from './routes/pats.js';
import { registerAuditRoutes } from './routes/audit.js';
import { startAuditPruner } from './jobs/auditPruner.js';
import { registerPrivilegedHardening } from './plugins/privilegedHardening.js';
import { getLoggerOptions } from './logger.js';

declare module 'fastify' {
  interface FastifyInstance {
    prisma: ReturnType<typeof createPrisma>;
  }
}

const env = loadEnv(process.env);

const app = Fastify({
  logger: getLoggerOptions(env.LOG_LEVEL)
});

app.decorate('prisma', createPrisma());

app.addHook('onClose', async (instance: FastifyInstance) => {
  await instance.prisma.$disconnect();
});

await registerPrivilegedHardening(app, env);

await registerHealthRoutes(app);
await registerGrantRoutes(app, {
  rateLimit: { max: env.PRIVILEGED_RATE_LIMIT_MAX_PER_MINUTE, timeWindow: '1 minute' }
});
await registerPatRoutes(app, {
  hmacSecret: env.PAT_HMAC_SECRET ?? env.AUTH_JWT_SECRET,
  rateLimit: { max: env.PRIVILEGED_RATE_LIMIT_MAX_PER_MINUTE, timeWindow: '1 minute' }
});
await registerAuthorizeRoutes(app, {
  jwtSecret: env.AUTH_JWT_SECRET,
  metadataBaseUrl: env.METADATA_BASE_URL,
  internalApiKey: env.INTERNAL_API_KEY,
  rateLimit: { max: env.AUTHORIZE_RATE_LIMIT_MAX_PER_MINUTE, timeWindow: '1 minute' }
});
await registerAuthorizeInternalRoutes(app, {
  metadataBaseUrl: env.METADATA_BASE_URL,
  internalApiKey: env.INTERNAL_API_KEY,
  rateLimit: { max: env.PRIVILEGED_RATE_LIMIT_MAX_PER_MINUTE, timeWindow: '1 minute' }
});
await registerPdpDecideRoutes(app, {
  metadataBaseUrl: env.METADATA_BASE_URL,
  internalApiKey: env.INTERNAL_API_KEY,
  rateLimit: { max: env.PRIVILEGED_RATE_LIMIT_MAX_PER_MINUTE, timeWindow: '1 minute' }
});
await registerAuditRoutes(app, {
  rateLimit: { max: env.PRIVILEGED_RATE_LIMIT_MAX_PER_MINUTE, timeWindow: '1 minute' }
});

startAuditPruner(app, env);

await app.listen({ port: env.PORT, host: '0.0.0.0' });

