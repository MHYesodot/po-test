import type { FastifyInstance } from 'fastify';

export async function registerHealthRoutes(app: FastifyInstance) {
  app.get('/healthz', async () => {
    return { ok: true };
  });
}
