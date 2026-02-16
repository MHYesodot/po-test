import type { FastifyInstance } from 'fastify';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { RepoRole, TokenScope } from '@prisma/client';
import { getOrCreateCorrelationId } from '@po/kernel';

import { hashPatToken } from '../pat.js';

const authorizeBody = z.object({
  accessToken: z.string().min(1),
  repoId: z.string().min(1),
  action: z.enum(['repo.read', 'repo.write', 'repo.admin'])
});

type AuthorizeBody = z.infer<typeof authorizeBody>;

type Claims = {
  sub: string;
  handle: string;
};

type RepoMeta = { archivedAt?: string | null; deletedAt?: string | null };

type Principal = {
  userId: string;
  kind: 'jwt' | 'pat';
  scopes?: TokenScope[];
};

function getForwardedClientIp(headers: Record<string, any>): string | null {
  const cf = headers['cf-connecting-ip'];
  if (typeof cf === 'string' && cf.trim()) return cf.trim();

  const xri = headers['x-real-ip'];
  if (typeof xri === 'string' && xri.trim()) return xri.trim();

  const xff = headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  return null;
}

function patAllows(scopes: TokenScope[], action: AuthorizeBody['action']): boolean {
  const s = new Set(scopes);
  if (action === 'repo.read') return s.has(TokenScope.REPO_READ) || s.has(TokenScope.REPO_WRITE) || s.has(TokenScope.REPO_ADMIN);
  if (action === 'repo.write') return s.has(TokenScope.REPO_WRITE) || s.has(TokenScope.REPO_ADMIN);
  return s.has(TokenScope.REPO_ADMIN);
}

function roleAllows(role: RepoRole, action: AuthorizeBody['action']): boolean {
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

async function ownerFallbackAllow(
  opts: { metadataBaseUrl: string; internalApiKey: string; repoId: string; userId: string; correlationId: string },
  app: FastifyInstance
): Promise<{ allow: true; ownerHandle: string | null } | { allow: false }> {
  try {
    const url = new URL(`/repos/${encodeURIComponent(opts.repoId)}`, opts.metadataBaseUrl);
    const res = await fetch(url.toString(), {
      headers: { accept: 'application/json', 'x-internal-api-key': opts.internalApiKey, 'x-correlation-id': opts.correlationId }
    });
    if (!res.ok) return { allow: false };

    const data = (await res.json()) as { repo?: { ownerId?: string; ownerHandle?: string | null } };
    if (data?.repo?.ownerId && data.repo.ownerId === opts.userId) {
      return { allow: true, ownerHandle: data.repo.ownerHandle ?? null };
    }
  } catch {
    // ignore
  }

  return { allow: false };
}

async function getRepoState(opts: { metadataBaseUrl: string; internalApiKey: string; repoId: string; correlationId: string }): Promise<RepoMeta> {
  const url = new URL(`/repos/${encodeURIComponent(opts.repoId)}`, opts.metadataBaseUrl);
  const res = await fetch(url.toString(), {
    headers: { accept: 'application/json', 'x-internal-api-key': opts.internalApiKey, 'x-correlation-id': opts.correlationId }
  });
  if (res.status === 404) {
    return { deletedAt: new Date(0).toISOString() };
  }
  if (!res.ok) {
    throw Object.assign(new Error(`metadata_error:${res.status}`), { statusCode: 502 });
  }

  const data = (await res.json()) as { repo?: RepoMeta };
  return {
    archivedAt: data?.repo?.archivedAt ?? null,
    deletedAt: data?.repo?.deletedAt ?? null
  };
}

export async function registerAuthorizeRoutes(
  app: FastifyInstance,
  opts: { jwtSecret: string; metadataBaseUrl: string; internalApiKey: string; rateLimit: { max: number; timeWindow: string } }
) {
  app.post<{ Body: AuthorizeBody }>(
    '/authorize',
    {
      config: {
        rateLimit: {
          ...opts.rateLimit,
          // Important: requests come from gh-storage, so req.ip is the storage service.
          // Key by forwarded client IP when available, else fallback.
          keyGenerator: (req: any) => {
            const ip = getForwardedClientIp(req.headers as any) ?? req.ip;
            return `${ip}:POST:/authorize`;
          }
        }
      }
    },
    async (req, reply) => {
    const parsed = authorizeBody.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_request' });
    }

    const correlationId = getOrCreateCorrelationId((req as any).headers ?? undefined);

    const hmacSecret = process.env.PAT_HMAC_SECRET ?? opts.jwtSecret;

    let principal: Principal | null = null;

    // 1) Try JWT (internal / transitional).
    try {
      const claims = jwt.verify(parsed.data.accessToken, opts.jwtSecret) as Claims;
      if (claims?.sub) {
        principal = { userId: claims.sub, kind: 'jwt' };
      }
    } catch {
      // ignore and try PAT
    }

    // 2) Try PAT (GitHub/GitLab-like).
    if (!principal) {
      const tokenHash = hashPatToken({ token: parsed.data.accessToken, hmacSecret });
      const pat = await app.prisma.personalAccessToken.findUnique({
        where: { tokenHash },
        select: { id: true, userId: true, scopes: true, revokedAt: true, expiresAt: true }
      });

      const now = Date.now();
      if (!pat || pat.revokedAt) {
        req.log?.info({ repoId: parsed.data.repoId, action: parsed.data.action }, 'authorize.deny.invalid_token');
        return reply.code(401).send({ error: 'invalid_token' });
      }
      if (pat.expiresAt && pat.expiresAt.getTime() <= now) {
        req.log?.info({ repoId: parsed.data.repoId, action: parsed.data.action, userId: pat.userId }, 'authorize.deny.token_expired');
        return reply.code(401).send({ error: 'token_expired' });
      }
      if (!patAllows(pat.scopes, parsed.data.action)) {
        req.log?.info(
          { repoId: parsed.data.repoId, action: parsed.data.action, userId: pat.userId, scopes: pat.scopes },
          'authorize.deny.pat_scope'
        );
        return { allow: false };
      }

      // Best-effort usage update.
      await app.prisma.personalAccessToken.update({
        where: { id: pat.id },
        data: { lastUsedAt: new Date() }
      });

      principal = { userId: pat.userId, kind: 'pat', scopes: pat.scopes };
    }

    if (!principal) {
      return reply.code(401).send({ error: 'invalid_token' });
    }

    // Repo lifecycle enforcement (metadata is source of truth):
    // - deleted => deny reads/writes
    // - archived => deny writes (read-only)
    let repoState: RepoMeta | null = null;
    try {
      repoState = await getRepoState({
        metadataBaseUrl: opts.metadataBaseUrl,
        internalApiKey: opts.internalApiKey,
        repoId: parsed.data.repoId,
        correlationId
      });
    } catch (err: any) {
      req.log?.warn(
        { repoId: parsed.data.repoId, action: parsed.data.action, userId: principal.userId, kind: principal.kind, err },
        'authorize.deny.metadata_unavailable'
      );
      return { allow: false, reason: 'metadata_unavailable' };
    }

    if (repoState?.deletedAt) {
      req.log?.info(
        { repoId: parsed.data.repoId, action: parsed.data.action, userId: principal.userId, kind: principal.kind },
        'authorize.deny.deleted'
      );
      return { allow: false, reason: 'deleted' };
    }

    if (parsed.data.action === 'repo.write' && repoState?.archivedAt) {
      req.log?.info(
        { repoId: parsed.data.repoId, action: parsed.data.action, userId: principal.userId, kind: principal.kind },
        'authorize.deny.archived'
      );
      return { allow: false, reason: 'archived' };
    }

    const grant = await app.prisma.repoGrant.findUnique({
      where: {
        userId_repoId: {
          userId: principal.userId,
          repoId: parsed.data.repoId
        }
      }
    });

    // Owner fallback / self-heal:
    // - If no grant exists, owners should still be able to operate.
    // - If a grant exists but is too weak (e.g. READ), owners should still be able to push/admin.
    // This also repairs stale data by upgrading the stored grant to OWNER.
    const allowByGrant = grant ? roleAllows(grant.role, parsed.data.action) : false;
    if (!grant || !allowByGrant) {
      const owner = await ownerFallbackAllow(
        {
          metadataBaseUrl: opts.metadataBaseUrl,
          internalApiKey: opts.internalApiKey,
          repoId: parsed.data.repoId,
          userId: principal.userId,
          correlationId
        },
        app
      );
      if (owner.allow) {
        req.log?.info(
          {
            repoId: parsed.data.repoId,
            action: parsed.data.action,
            userId: principal.userId,
            kind: principal.kind,
            grantRole: grant?.role ?? null,
            allowByGrant
          },
          'authorize.allow.owner_fallback'
        );
        try {
          await app.prisma.repoGrant.upsert({
            where: {
              userId_repoId: {
                userId: principal.userId,
                repoId: parsed.data.repoId
              }
            },
            create: {
              userId: principal.userId,
              userHandle: owner.ownerHandle,
              repoId: parsed.data.repoId,
              role: RepoRole.OWNER
            },
            update: {
              role: RepoRole.OWNER,
              userHandle: owner.ownerHandle
            }
          });
        } catch {
          // ignore
        }

        return { allow: true };
      }

      req.log?.info(
        {
          repoId: parsed.data.repoId,
          action: parsed.data.action,
          userId: principal.userId,
          kind: principal.kind,
          scopes: principal.scopes,
          grantRole: grant?.role ?? null,
          allowByGrant
        },
        !grant ? 'authorize.deny.no_grant_not_owner' : 'authorize.deny.grant_insufficient_not_owner'
      );
    }

    if (!grant) return { allow: false };

    if (allowByGrant) {
      req.log?.info(
        {
          repoId: parsed.data.repoId,
          action: parsed.data.action,
          userId: principal.userId,
          kind: principal.kind,
          scopes: principal.scopes,
          grantRole: grant.role
        },
        'authorize.allow.by_grant'
      );
    }
    return { allow: allowByGrant };
    }
  );
}
