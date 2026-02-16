import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getOrCreateCorrelationId } from '@po/kernel';

import { checkInternalApiKey } from '../internalKey.js';

const pdpDecideBody = z.object({
  principal_id: z.string().min(1),
  action: z.string().min(1),
  org_id: z.string().min(1),
  workspace_id: z.string().min(1),
  artifact_ref: z.object({
    type: z.string().min(1),
    id: z.string().min(1)
  }),
  correlation_id: z.string().min(1).optional(),
  causation_id: z.string().min(1).optional()
});

type RepoAction = 'repo.read' | 'repo.write' | 'repo.admin';

type RepoMeta = { ownerId?: string; ownerHandle?: string | null };

type RepoState = RepoMeta & { archivedAt?: string | null; deletedAt?: string | null };

function roleAllows(role: import('@prisma/client').RepoRole, action: RepoAction): boolean {
  const rank: Record<import('@prisma/client').RepoRole, number> = {
    OWNER: 5,
    ADMIN: 4,
    MAINTAINER: 3,
    WRITE: 2,
    READ: 1
  };

  const required = action === 'repo.read' ? 1 : action === 'repo.write' ? 2 : 4;
  return rank[role] >= required;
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

function requireInternalKey(req: { headers: Record<string, any> }, reply: any): boolean {
  const res = checkInternalApiKey(req.headers);
  if (res.ok) return true;
  reply.code(401).send({ error: res.error });
  return false;
}

export async function registerPdpDecideRoutes(
  app: FastifyInstance,
  opts: { metadataBaseUrl: string; internalApiKey: string; rateLimit: { max: number; timeWindow: string } }
) {
  app.post(
    '/pdp/decide',
    { config: { rateLimit: opts.rateLimit } },
    async (req, reply) => {
      if (!requireInternalKey(req as any, reply)) return;

      const correlationId = getOrCreateCorrelationId((req as any).headers ?? undefined);

      const parsed = pdpDecideBody.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'invalid_request' });
      }

      const decisionId = crypto.randomUUID();

      const body = parsed.data;
      if (body.artifact_ref.type !== 'repo') {
        const out = { allowed: false, decision_id: decisionId, policy_ids: [] as string[], reason: 'unsupported_artifact' };
        return reply.send(out);
      }

      const action = body.action as RepoAction;
      if (action !== 'repo.read' && action !== 'repo.write' && action !== 'repo.admin') {
        const out = { allowed: false, decision_id: decisionId, policy_ids: [] as string[], reason: 'unsupported_action' };
        return reply.send(out);
      }

      // Enforce repo lifecycle constraints via metadata.
      let state: RepoState | null = null;
      try {
        state = await getRepoState({
          metadataBaseUrl: opts.metadataBaseUrl,
          internalApiKey: opts.internalApiKey,
          repoId: body.artifact_ref.id,
          correlationId
        });
        if (!state) {
          const out = { allowed: false, decision_id: decisionId, policy_ids: [] as string[], reason: 'deleted' };
          return reply.send(out);
        }
        if (state.deletedAt) {
          const out = { allowed: false, decision_id: decisionId, policy_ids: [] as string[], reason: 'deleted' };
          return reply.send(out);
        }
        if (action === 'repo.write' && state.archivedAt) {
          const out = { allowed: false, decision_id: decisionId, policy_ids: [] as string[], reason: 'archived' };
          return reply.send(out);
        }
      } catch {
        const out = { allowed: false, decision_id: decisionId, policy_ids: [] as string[], reason: 'metadata_unavailable' };
        return reply.send(out);
      }

      const grant = await app.prisma.repoGrant.findUnique({
        where: {
          userId_repoId: {
            userId: body.principal_id,
            repoId: body.artifact_ref.id
          }
        }
      });

      const allowByGrant = grant ? roleAllows(grant.role, action) : false;
      if (allowByGrant) {
        const out = { allowed: true, decision_id: decisionId, policy_ids: [] as string[] };
        return reply.send(out);
      }

      const allowByOwner = await ownerFallbackAllow({
        metadataBaseUrl: opts.metadataBaseUrl,
        internalApiKey: opts.internalApiKey,
        repoId: body.artifact_ref.id,
        userId: body.principal_id,
        correlationId
      });
      if (!allowByOwner) {
        const out = { allowed: false, decision_id: decisionId, policy_ids: [] as string[], reason: 'forbidden' };
        return reply.send(out);
      }

      // Best-effort self-heal: ensure owners have an OWNER grant.
      try {
        const { RepoRole } = await import('@prisma/client');
        await app.prisma.repoGrant.upsert({
          where: {
            userId_repoId: {
              userId: body.principal_id,
              repoId: body.artifact_ref.id
            }
          },
          create: {
            userId: body.principal_id,
            userHandle: null,
            repoId: body.artifact_ref.id,
            role: RepoRole.OWNER
          },
          update: {
            role: RepoRole.OWNER
          }
        });
      } catch {
        // ignore
      }

      const out = { allowed: true, decision_id: decisionId, policy_ids: [] as string[] };
      return reply.send(out);
    }
  );
}
