import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { initBareRepo, repoBarePath, pathExists, repoLegacyPath, repoByNamePath } from '../git.js';
import { rm, unlink } from 'node:fs/promises';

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

  const purgeBodySchema = z.object({
    ownerHandle: z.string().min(1).max(100).optional(),
    name: z.string().min(1).max(200).optional()
  });

  // Purge a repo from storage (best-effort). Intended for internal workers.
  app.post<{ Params: { repoId: string }; Body: unknown }>(
    '/repos/:repoId/purge',
    async (req: FastifyRequest<{ Params: { repoId: string }; Body: unknown }>, reply: FastifyReply) => {
      const parsed = repoIdSchema.safeParse(req.params.repoId);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });

      const bodyParsed = purgeBodySchema.safeParse(req.body ?? {});
      const body = bodyParsed.success ? bodyParsed.data : {};

      const repoId = parsed.data;
      const repoPath = repoBarePath(opts.gitProjectRoot, repoId);
      const legacy = repoLegacyPath(opts.gitProjectRoot, repoId);

      const removed: string[] = [];
      const errors: Array<{ path: string; error: string }> = [];

      // Remove bare repo directory.
      try {
        await rm(repoPath, { recursive: true, force: true });
        removed.push(repoPath);
      } catch (err: any) {
        errors.push({ path: repoPath, error: err?.message ?? String(err) });
      }

      // Remove legacy symlink.
      try {
        await unlink(legacy);
        removed.push(legacy);
      } catch (err: any) {
        if (err?.code !== 'ENOENT') errors.push({ path: legacy, error: err?.message ?? String(err) });
      }

      // Remove current pretty symlink when provided (aliases may still exist).
      if (body?.ownerHandle && body?.name) {
        const pretty = repoByNamePath(opts.gitProjectRoot, body.ownerHandle, body.name);
        try {
          await unlink(pretty);
          removed.push(pretty);
        } catch (err: any) {
          if (err?.code !== 'ENOENT') errors.push({ path: pretty, error: err?.message ?? String(err) });
        }
      }

      return reply.send({ ok: true, repoId, removed, errors });
    }
  );
}
