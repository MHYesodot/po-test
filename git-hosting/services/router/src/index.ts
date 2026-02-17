import 'dotenv/config';

import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import Redis from 'ioredis';

import { loadEnv } from './env.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerRouteRoutes } from './routes/route.js';
import { getOrCreateCorrelationId } from '@po/kernel';
import { enterLogContext } from '@po/kernel/logContext';
import { getLoggerOptions } from './logger.js';

declare module 'fastify' {
  interface FastifyInstance {
    redis: Redis;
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

app.decorate('redis', new Redis(env.REDIS_URL));

app.addHook('onClose', async (instance: FastifyInstance) => {
  await instance.redis.quit();
});

await registerHealthRoutes(app);
await registerRouteRoutes(app, {
  metadataBaseUrl: env.METADATA_BASE_URL,
  internalApiKey: env.INTERNAL_API_KEY,
  storageBaseUrl: env.STORAGE_BASE_URL,
  publicGitHttpBaseUrl: env.PUBLIC_GIT_HTTP_BASE_URL,
  cacheTtlSeconds: env.ROUTE_CACHE_TTL_SECONDS
});

await app.listen({ port: env.PORT, host: '0.0.0.0' });
