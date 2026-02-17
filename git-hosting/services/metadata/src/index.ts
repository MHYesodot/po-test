import 'dotenv/config';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { loadEnv } from './env.js';
import { createPrisma } from './db.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerRepoRoutes } from './routes/repos.js';
import { getOrCreateCorrelationId } from '@po/kernel';
import { enterLogContext, getCorrelationIdFromLogContext } from '@po/kernel/logContext';

declare module 'fastify' {
  interface FastifyInstance {
    prisma: ReturnType<typeof createPrisma>;
  }
}

const env = loadEnv(process.env);

const app = Fastify({
  logger: {
    level: env.LOG_LEVEL,
    mixin() {
      const correlationId = getCorrelationIdFromLogContext();
      return correlationId ? { correlation_id: correlationId } : {};
    }
  }
});

app.addHook('onRequest', async (req, reply) => {
  const correlationId = getOrCreateCorrelationId(req.headers as any);
  enterLogContext({ correlation_id: correlationId });
  reply.header('x-correlation-id', correlationId);
  const anyLog = (req as any).log;
  if (anyLog && typeof anyLog.child === 'function') {
    (req as any).log = anyLog.child({ correlation_id: correlationId });
  }
});

app.decorate('prisma', createPrisma());

app.addHook('onClose', async (instance: FastifyInstance) => {
  await instance.prisma.$disconnect();
});

await registerHealthRoutes(app);
await registerRepoRoutes(app, { authBaseUrl: env.AUTH_BASE_URL, internalApiKey: env.INTERNAL_API_KEY });

await app.listen({ port: env.PORT, host: '0.0.0.0' });
