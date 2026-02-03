import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AuditAction, TokenScope } from '@prisma/client';

import { generatePatValue, hashPatToken } from '../pat.js';
import { checkInternalApiKey } from '../internalKey.js';

function requireInternalKey(req: { headers: Record<string, any> }, reply: any): boolean {
  const res = checkInternalApiKey(req.headers);
  if (res.ok) return true;
  reply.code(401).send({ error: res.error });
  return false;
}

const createPatBody = z.object({
  userId: z.string().min(1),
  userHandle: z.string().min(1).max(50).optional(),
  name: z.string().min(1).max(100),
  scopes: z.array(z.nativeEnum(TokenScope)).min(1),
  expiresAt: z.string().datetime().optional()
});

type CreatePatBody = z.infer<typeof createPatBody>;

const listQuery = z.object({
  userId: z.string().min(1)
});

type ListQuery = z.infer<typeof listQuery>;

const revokeParams = z.object({
  id: z.string().min(1)
});

type RevokeParams = z.infer<typeof revokeParams>;

const revokeBody = z.object({
  userId: z.string().min(1),
  userHandle: z.string().min(1).max(50).optional()
});

type RevokeBody = z.infer<typeof revokeBody>;

export async function registerPatRoutes(
  app: FastifyInstance,
  opts: { hmacSecret: string; rateLimit: { max: number; timeWindow: string } }
) {
  app.post<{ Body: CreatePatBody }>('/pats', { config: { rateLimit: opts.rateLimit } }, async (req, reply) => {
    if (!requireInternalKey(req as any, reply)) return;

    const parsed = createPatBody.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_request', details: parsed.error.issues });
    }

    const rawToken = generatePatValue();
    const tokenHash = hashPatToken({ token: rawToken, hmacSecret: opts.hmacSecret });

    const expiresAt = parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null;

    const pat = await app.prisma.personalAccessToken.create({
      data: {
        userId: parsed.data.userId,
        name: parsed.data.name,
        tokenHash,
        scopes: parsed.data.scopes,
        expiresAt
      },
      select: {
        id: true,
        userId: true,
        name: true,
        scopes: true,
        createdAt: true,
        lastUsedAt: true,
        expiresAt: true,
        revokedAt: true
      }
    });

    // Best-effort audit (do not log the raw token).
    try {
      await app.prisma.auditEvent.create({
        data: {
          action: AuditAction.PAT_CREATED,
          userId: parsed.data.userId,
          userHandle: parsed.data.userHandle,
          actorUserId: parsed.data.userId,
          actorUserHandle: parsed.data.userHandle,
          patId: pat.id,
          ip: typeof (req as any).ip === 'string' ? (req as any).ip : null,
          userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
          meta: {
            name: parsed.data.name,
            scopes: parsed.data.scopes,
            expiresAt: expiresAt ? expiresAt.toISOString() : null
          }
        }
      });
    } catch {
      // ignore
    }

    // token is only returned once.
    return reply.code(201).send({ token: rawToken, pat });
  });

  app.get<{ Querystring: ListQuery }>('/pats', { config: { rateLimit: opts.rateLimit } }, async (req, reply) => {
    if (!requireInternalKey(req as any, reply)) return;

    const parsed = listQuery.safeParse(req.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_request' });
    }

    const pats = await app.prisma.personalAccessToken.findMany({
      where: { userId: parsed.data.userId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        userId: true,
        name: true,
        scopes: true,
        createdAt: true,
        lastUsedAt: true,
        expiresAt: true,
        revokedAt: true
      }
    });

    return reply.send({ pats });
  });

  app.post<{ Params: RevokeParams; Body: RevokeBody }>(
    '/pats/:id/revoke',
    { config: { rateLimit: opts.rateLimit } },
    async (req, reply) => {
      if (!requireInternalKey(req as any, reply)) return;

      const parsedParams = revokeParams.safeParse(req.params);
      const parsedBody = revokeBody.safeParse(req.body);
      if (!parsedParams.success || !parsedBody.success) {
        return reply.code(400).send({ error: 'invalid_request' });
      }

      const existing = await app.prisma.personalAccessToken.findUnique({
        where: { id: parsedParams.data.id },
        select: { id: true, userId: true, name: true, scopes: true, revokedAt: true }
      });

      if (!existing || existing.userId !== parsedBody.data.userId) {
        return reply.code(404).send({ error: 'not_found' });
      }

      if (existing.revokedAt) {
        return reply.send({ ok: true });
      }

      await app.prisma.personalAccessToken.update({
        where: { id: existing.id },
        data: { revokedAt: new Date() }
      });

      // Best-effort audit.
      try {
        await app.prisma.auditEvent.create({
          data: {
            action: AuditAction.PAT_REVOKED,
            userId: parsedBody.data.userId,
            userHandle: parsedBody.data.userHandle,
            actorUserId: parsedBody.data.userId,
            actorUserHandle: parsedBody.data.userHandle,
            patId: existing.id,
            ip: typeof (req as any).ip === 'string' ? (req as any).ip : null,
            userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
            meta: { name: existing.name, scopes: existing.scopes }
          }
        });
      } catch {
        // ignore
      }

      return reply.send({ ok: true });
    }
  );
}
