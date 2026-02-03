import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { initBareRepo, repoBarePath, pathExists } from '../git.js';

const repoIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9_-]+$/, 'invalid repoId');

export async function registerRepoAdminRoutes(
  app: FastifyInstance,
  opts: {
    gitProjectRoot: string;
    publicBaseUrl: string;
  }
) {
  const initBodySchema = z.object({
    ownerHandle: z.string().min(1).max(100).optional(),
    name: z.string().min(1).max(200).optional()
  });

  app.get<{ Params: { repoId: string } }>('/repos/:repoId', async (req: FastifyRequest<{ Params: { repoId: string } }>, reply: FastifyReply) => {
    const parsed = repoIdSchema.safeParse(req.params.repoId);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });

    const repoId = parsed.data;
    const repoPath = repoBarePath(opts.gitProjectRoot, repoId);
    const exists = await pathExists(repoPath);

    return {
      repoId,
      exists,
      repoPath,
      cloneUrls: {
        http: `${opts.publicBaseUrl}/git/${encodeURIComponent(repoId)}`
      }
    };
  });

  app.post<{ Params: { repoId: string }; Body: unknown }>(
    '/repos/:repoId/init',
    async (req: FastifyRequest<{ Params: { repoId: string }; Body: unknown }>, reply: FastifyReply) => {
    const parsed = repoIdSchema.safeParse(req.params.repoId);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });

    const repoId = parsed.data;
    const bodyParsed = initBodySchema.safeParse(req.body ?? {});
    if (!bodyParsed.success) {
      return reply.code(400).send({ error: 'invalid_request', details: bodyParsed.error.issues });
    }

    const result = await initBareRepo(opts.gitProjectRoot, repoId, {
      ownerHandle: bodyParsed.data.ownerHandle,
      repoName: bodyParsed.data.name
    });

    const pretty =
      bodyParsed.data.ownerHandle && bodyParsed.data.name
        ? `${opts.publicBaseUrl}/git/${encodeURIComponent(bodyParsed.data.ownerHandle)}/${encodeURIComponent(bodyParsed.data.name)}.git`
        : null;

    return reply.code(result.existed ? 200 : 201).send({
      repoId,
      existed: result.existed,
      repoPath: result.repoPath,
      cloneUrls: {
        http: `${opts.publicBaseUrl}/git/${encodeURIComponent(repoId)}`,
        httpPretty: pretty
      }
    });
  }
  );

  // Lightweight check used by router/provisioner
  app.get<{ Params: { repoId: string } }>('/repos/:repoId/exists', async (req: FastifyRequest<{ Params: { repoId: string } }>, reply: FastifyReply) => {
    const parsed = repoIdSchema.safeParse(req.params.repoId);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });

    const repoId = parsed.data;
    const repoPath = repoBarePath(opts.gitProjectRoot, repoId);
    const exists = await pathExists(repoPath);
    return { repoId, exists };
  });
}
