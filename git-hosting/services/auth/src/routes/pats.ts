import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { z } from 'zod';
import { TokenScope } from '@prisma/client';

import { generatePatValue, hashPatToken } from '../pat.js';

function requireInternalKey(app: FastifyInstance, req: { headers: Record<string, any> }, reply: any): boolean {
  const expected = process.env.INTERNAL_API_KEY;
  if (!expected) return true; // dev-friendly default
  const provided = typeof req.headers['x-internal-api-key'] === 'string' ? req.headers['x-internal-api-key'].trim() : '';
  if (provided && cryptoSafeEqual(provided, expected)) return true;
  reply.code(401).send({ error: 'unauthorized' });
  return false;
}

function cryptoSafeEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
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
  userId: z.string().min(1)
});

type RevokeBody = z.infer<typeof revokeBody>;

export async function registerPatRoutes(app: FastifyInstance, opts: { hmacSecret: string }) {
  app.post<{ Body: CreatePatBody }>('/pats', async (req, reply) => {
    if (!requireInternalKey(app, req as any, reply)) return;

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

    // token is only returned once.
    return reply.code(201).send({ token: rawToken, pat });
  });

  app.get<{ Querystring: ListQuery }>('/pats', async (req, reply) => {
    if (!requireInternalKey(app, req as any, reply)) return;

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

  app.post<{ Params: RevokeParams; Body: RevokeBody }>('/pats/:id/revoke', async (req, reply) => {
    if (!requireInternalKey(app, req as any, reply)) return;

    const parsedParams = revokeParams.safeParse(req.params);
    const parsedBody = revokeBody.safeParse(req.body);
    if (!parsedParams.success || !parsedBody.success) {
      return reply.code(400).send({ error: 'invalid_request' });
    }

    const existing = await app.prisma.personalAccessToken.findUnique({
      where: { id: parsedParams.data.id },
      select: { id: true, userId: true, revokedAt: true }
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

    return reply.send({ ok: true });
  });
}
