import 'dotenv/config';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { loadEnv } from './env.js';
import { createPrisma } from './db.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerRepoRoutes } from './routes/repos.js';

declare module 'fastify' {
  interface FastifyInstance {
    prisma: ReturnType<typeof createPrisma>;
  }
}

const env = loadEnv(process.env);

const app = Fastify({
  logger: {
    level: env.LOG_LEVEL
  }
});

app.decorate('prisma', createPrisma());

app.addHook('onClose', async (instance: FastifyInstance) => {
  await instance.prisma.$disconnect();
});

await registerHealthRoutes(app);
await registerRepoRoutes(app, { authBaseUrl: env.AUTH_BASE_URL, internalApiKey: env.INTERNAL_API_KEY });

await app.listen({ port: env.PORT, host: '0.0.0.0' });
