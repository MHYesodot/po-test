import 'dotenv/config';

import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import Redis from 'ioredis';

import { loadEnv } from './env.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerRouteRoutes } from './routes/route.js';

declare module 'fastify' {
  interface FastifyInstance {
    redis: Redis;
  }
}

const env = loadEnv(process.env);

const app = Fastify({
  logger: {
    level: env.LOG_LEVEL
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
