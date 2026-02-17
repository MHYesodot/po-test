import 'dotenv/config';

import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { loadEnv } from './env.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerGitHttpRoutes } from './routes/git-http.js';
import { registerRepoAdminRoutes } from './routes/repo-admin.js';
import { getLoggerOptions } from './logger.js';
import { getOrCreateCorrelationId } from '@po/kernel';
import { enterLogContext } from '@po/kernel/logContext';

const env = loadEnv(process.env);

const app = Fastify({
  logger: getLoggerOptions(env.LOG_LEVEL),
  // Git pushes can exceed Fastify's small default body limit.
  // NOTE: requests for Git content-types are buffered by the parser in this Fastify version.
  bodyLimit: 256 * 1024 * 1024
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

function pickClientIp(headers: Record<string, unknown>, fallback: string | undefined): string {
  const cf = typeof headers['cf-connecting-ip'] === 'string' ? headers['cf-connecting-ip'].trim() : '';
  if (cf) return cf;

  const realIp = typeof headers['x-real-ip'] === 'string' ? headers['x-real-ip'].trim() : '';
  if (realIp) return realIp;

  const xff = typeof headers['x-forwarded-for'] === 'string' ? headers['x-forwarded-for'].trim() : '';
  if (xff) return xff.split(',')[0]?.trim() || xff;

  return fallback || 'unknown';
}

const rateLimitAllowlist = new Set(
  (env.RATE_LIMIT_ALLOWLIST || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
);

await app.register(rateLimit, {
  global: false,
  skipOnError: true,
  keyGenerator: (req) => pickClientIp(req.headers as any, req.ip),
  allowList: (req) => rateLimitAllowlist.has(pickClientIp(req.headers as any, req.ip)),
  errorResponseBuilder: (_req, context) => {
    return { error: 'rate_limited', statusCode: 429, retryAfter: context.after };
  }
});

// Git Smart HTTP uses custom content-types like:
// - application/x-git-upload-pack-request
// - application/x-git-receive-pack-request
// Fastify returns 415 unless we register a parser for them.
// NOTE: This Fastify version supports only 'string'/'buffer' parsing.
// This means requests are buffered before our handler runs.
app.addContentTypeParser(
  /^application\/x-git-(upload|receive)-pack-request(?:;.*)?$/,
  { parseAs: 'buffer' },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (_req: any, payload: any, done: any) => done(null, payload)
);

await registerHealthRoutes(app);
await registerRepoAdminRoutes(app, {
  gitProjectRoot: env.GIT_PROJECT_ROOT,
  publicBaseUrl: env.PUBLIC_BASE_URL
});
await registerGitHttpRoutes(app, {
  gitProjectRoot: env.GIT_PROJECT_ROOT,
  publicBaseUrl: env.PUBLIC_BASE_URL,
  authBaseUrl: env.AUTH_BASE_URL,
  internalApiKey: env.INTERNAL_API_KEY,
  requireAuth: env.REQUIRE_AUTH,
  allowPush: env.ALLOW_PUSH,
  rateLimit:
    env.RATE_LIMIT_ENABLED
      ? {
          readMax: env.RATE_LIMIT_READ_MAX,
          writeMax: env.RATE_LIMIT_WRITE_MAX,
          missingAuthMax: env.RATE_LIMIT_MISSING_AUTH_MAX,
          timeWindow: env.RATE_LIMIT_TIME_WINDOW_MS
        }
      : null
});

await app.listen({ port: env.PORT, host: '0.0.0.0' });
