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
import { getOrCreateCorrelationId } from '@po/kernel';
import { enterLogContext } from '@po/kernel/logContext';

declare module 'fastify' {
  interface FastifyInstance {
    prisma: ReturnType<typeof createPrisma>;
  }
}

const env = loadEnv(process.env);

const app = Fastify({
  logger: getLoggerOptions(env.LOG_LEVEL)
});

function statusClass(code: number): string {
  return `${Math.floor(code / 100)}xx`;
}

function inferErrorClass(statusCode: number): 'validation' | 'auth' | 'db' | 'upstream' | 'unknown' {
  if (statusCode === 400) return 'validation';
  if (statusCode === 401 || statusCode === 403) return 'auth';
  if (statusCode === 502 || statusCode === 503 || statusCode === 504) return 'upstream';
  return 'unknown';
}

app.addHook('onRequest', async (req, reply) => {
  const correlationId = getOrCreateCorrelationId(req.headers as any);
  enterLogContext({ correlation_id: correlationId });
  reply.header('x-correlation-id', correlationId);
  const anyLog = (req as any).log;
  if (anyLog && typeof anyLog.child === 'function') {
    (req as any).log = anyLog.child({ correlation_id: correlationId });
  }

  (req as any).__metricStartNs = process.hrtime.bigint();
});

app.addHook('onResponse', async (req, reply) => {
  const anyReq: any = req as any;
  const startNs: bigint | undefined = anyReq.__metricStartNs;
  const durationMs = startNs ? Number(process.hrtime.bigint() - startNs) / 1_000_000 : undefined;

  const route =
    (req as any).routeOptions && typeof (req as any).routeOptions.url === 'string'
      ? (req as any).routeOptions.url
      : (req.url ?? '');
  const method = req.method;
  const statusCode = reply.statusCode;
  const status_class = statusClass(statusCode);
  const reqLog = (req as any).log ?? app.log;

  reqLog.info(
    {
      event: 'metric.http_requests_total',
      metric: {
        name: 'http_requests_total',
        type: 'counter',
        inc: 1,
        labels: { method, route, status_class }
      }
    },
    'metric'
  );

  if (typeof durationMs === 'number' && Number.isFinite(durationMs)) {
    reqLog.info(
      {
        event: 'metric.http_request_duration_ms',
        metric: {
          name: 'http_request_duration_ms',
          type: 'histogram',
          observe: Math.round(durationMs),
          labels: { method, route }
        }
      },
      'metric'
    );
  }

  if (statusCode >= 400) {
    reqLog.info(
      {
        event: 'metric.http_errors_total',
        metric: {
          name: 'http_errors_total',
          type: 'counter',
          inc: 1,
          labels: { method, route, status_class, error_class: inferErrorClass(statusCode) }
        }
      },
      'metric'
    );
  }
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

