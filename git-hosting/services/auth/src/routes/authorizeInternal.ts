import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { RepoRole } from '@prisma/client';
import { getOrCreateCorrelationId } from '@po/kernel';

import { checkInternalApiKey } from '../internalKey.js';

const authorizeInternalBody = z.object({
  userId: z.string().min(1),
  repoId: z.string().min(1),
  action: z.enum(['repo.read', 'repo.write', 'repo.admin'])
});

type AuthorizeInternalBody = z.infer<typeof authorizeInternalBody>;

type RepoMeta = { ownerId?: string; ownerHandle?: string | null };

type RepoState = RepoMeta & { archivedAt?: string | null; deletedAt?: string | null };

function roleAllows(role: RepoRole, action: AuthorizeInternalBody['action']): boolean {
  const rank: Record<RepoRole, number> = {
    OWNER: 5,
    ADMIN: 4,
    MAINTAINER: 3,
    WRITE: 2,
    READ: 1
  };

  const required = action === 'repo.read' ? 1 : action === 'repo.write' ? 2 : 4;
  return rank[role] >= required;
}

async function ownerFallbackAllow(opts: {
  metadataBaseUrl: string;
  internalApiKey: string;
  repoId: string;
  userId: string;
  correlationId: string;
}): Promise<boolean> {
  try {
    const url = new URL(`/repos/${encodeURIComponent(opts.repoId)}`, opts.metadataBaseUrl);
    const res = await fetch(url.toString(), {
      headers: { accept: 'application/json', 'x-internal-api-key': opts.internalApiKey, 'x-correlation-id': opts.correlationId }
    });
    if (!res.ok) return false;

    const data = (await res.json()) as { repo?: RepoMeta };
    if (data?.repo?.ownerId && data.repo.ownerId === opts.userId) return true;
  } catch {
    // ignore
  }
  return false;
}

async function getRepoState(opts: {
  metadataBaseUrl: string;
  internalApiKey: string;
  repoId: string;
  correlationId: string;
}): Promise<RepoState | null> {
  const url = new URL(`/repos/${encodeURIComponent(opts.repoId)}`, opts.metadataBaseUrl);
  const res = await fetch(url.toString(), {
    headers: { accept: 'application/json', 'x-internal-api-key': opts.internalApiKey, 'x-correlation-id': opts.correlationId }
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`metadata_error:${res.status}`);
  const data = (await res.json()) as { repo?: RepoState };
  return data?.repo ?? null;
}

function requireInternalKey(req: { headers: Record<string, any> }, reply: any): boolean {
  const res = checkInternalApiKey(req.headers);
  if (res.ok) return true;
  reply.code(401).send({ error: res.error });
  return false;
}

export async function registerAuthorizeInternalRoutes(
  app: FastifyInstance,
  opts: { metadataBaseUrl: string; internalApiKey: string; rateLimit: { max: number; timeWindow: string } }
) {
  // Internal authorization helper used by trusted services (e.g. gh-browse) when they already
  // know the authenticated user id (session-based browsing, etc.).
  app.post<{ Body: AuthorizeInternalBody }>(
    '/authorize/internal',
    { config: { rateLimit: opts.rateLimit } },
    async (req, reply) => {
      if (!requireInternalKey(req as any, reply)) return;

      const correlationId = getOrCreateCorrelationId((req as any).headers ?? undefined);

      const parsed = authorizeInternalBody.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'invalid_request' });
      }

      try {
        const state = await getRepoState({
          metadataBaseUrl: opts.metadataBaseUrl,
          internalApiKey: opts.internalApiKey,
          repoId: parsed.data.repoId,
          correlationId
        });
        if (!state) return reply.send({ allow: false, reason: 'deleted' });
        if (state.deletedAt) return reply.send({ allow: false, reason: 'deleted' });
        if (parsed.data.action === 'repo.write' && state.archivedAt) return reply.send({ allow: false, reason: 'archived' });
      } catch {
        return reply.send({ allow: false, reason: 'metadata_unavailable' });
      }

      const grant = await app.prisma.repoGrant.findUnique({
        where: {
          userId_repoId: {
            userId: parsed.data.userId,
            repoId: parsed.data.repoId
          }
        }
      });

      const allowByGrant = grant ? roleAllows(grant.role, parsed.data.action) : false;
      if (allowByGrant) return reply.send({ allow: true });

      const allowByOwner = await ownerFallbackAllow({
        metadataBaseUrl: opts.metadataBaseUrl,
        internalApiKey: opts.internalApiKey,
        repoId: parsed.data.repoId,
        userId: parsed.data.userId,
        correlationId
      });

      if (!allowByOwner) return reply.send({ allow: false });

      // Best-effort self-heal: ensure owners have an OWNER grant.
      try {
        await app.prisma.repoGrant.upsert({
          where: {
            userId_repoId: {
              userId: parsed.data.userId,
              repoId: parsed.data.repoId
            }
          },
          create: {
            userId: parsed.data.userId,
            userHandle: null,
            repoId: parsed.data.repoId,
            role: RepoRole.OWNER
          },
          update: {
            role: RepoRole.OWNER
          }
        });
      } catch {
        // ignore
      }

      return reply.send({ allow: true });
    }
  );
}
