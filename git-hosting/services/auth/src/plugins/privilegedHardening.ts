import type { FastifyInstance } from 'fastify';
import rateLimit from '@fastify/rate-limit';
import fastifyRedis from '@fastify/redis';

import type { Env } from '../env.js';
import { checkInternalApiKey } from '../internalKey.js';

function getInternalActorId(headers: Record<string, any>): string | null {
  const v = headers['x-internal-actor-user-id'];
  if (typeof v !== 'string') return null;
  const trimmed = v.trim();
  return trimmed ? trimmed : null;
}

export async function registerPrivilegedHardening(app: FastifyInstance, env: Env) {
  // Always expose request id for correlation.
  app.addHook('onSend', async (req, reply) => {
    try {
      reply.header('x-request-id', req.id);
    } catch {
      // ignore
    }
  });

  if (env.REDIS_URL) {
    await app.register(fastifyRedis, { url: env.REDIS_URL });
  } else {
    app.log.warn('REDIS_URL not set; rate limiting will be in-memory (not shared across instances)');
  }

  await app.register(rateLimit, {
    global: false,
    // Default values; routes opt-in via config.
    max: env.PRIVILEGED_RATE_LIMIT_MAX_PER_MINUTE,
    timeWindow: '1 minute',
    keyGenerator: (req) => {
      // Treat internal actor header as untrusted unless the internal API key is valid.
      const internalOk = checkInternalApiKey(req.headers as any).ok;
      const actorId = internalOk ? getInternalActorId(req.headers as any) : null;
      const base = actorId ?? req.ip;
      // Include method+path to avoid cross-endpoint interference.
      return `${base}:${req.method}:${req.url}`;
    },
    skipOnError: true,
    errorResponseBuilder: (_req, context) => ({
      error: 'rate_limited',
      message: `Too many requests, retry in ${context.after}`,
      retryAfterSeconds: context.ttl
    }),
    redis: (app as any).redis
  });
}
