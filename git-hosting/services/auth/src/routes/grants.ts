import type { FastifyInstance } from 'fastify';
import crypto from 'node:crypto';
import { z } from 'zod';
import { RepoRole } from '@prisma/client';

const createGrantBody = z.object({
  userId: z.string().min(1),
  userHandle: z.string().min(1).max(50).optional(),
  repoId: z.string().min(1),
  role: z.nativeEnum(RepoRole)
});

type CreateGrantBody = z.infer<typeof createGrantBody>;

const listQuery = z.object({
  repoId: z.string().min(1)
});

const deleteQuery = z.object({
  repoId: z.string().min(1),
  userId: z.string().min(1)
});

function requireInternalKey(req: { headers: Record<string, any> }, reply: any): boolean {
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

export async function registerGrantRoutes(app: FastifyInstance) {
  // List grants for a repo (used by Repo Members UI).
  app.get('/grants', async (req, reply) => {
    if (!requireInternalKey(req as any, reply)) return;

    const parsed = listQuery.safeParse((req as any).query ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_request', details: parsed.error.issues });
    }

    const grants = await app.prisma.repoGrant.findMany({
      where: { repoId: parsed.data.repoId },
      orderBy: [{ role: 'desc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        userId: true,
        userHandle: true,
        repoId: true,
        role: true,
        createdAt: true
      }
    });

    return reply.send({ grants });
  });

  // Delete a grant for a given user+repo.
  app.delete('/grants', async (req, reply) => {
    if (!requireInternalKey(req as any, reply)) return;

    const parsed = deleteQuery.safeParse((req as any).query ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_request', details: parsed.error.issues });
    }

    try {
      await app.prisma.repoGrant.delete({
        where: {
          userId_repoId: {
            userId: parsed.data.userId,
            repoId: parsed.data.repoId
          }
        }
      });
      return reply.send({ ok: true });
    } catch (err: any) {
      if (err?.code === 'P2025') {
        return reply.code(404).send({ error: 'not_found' });
      }
      throw err;
    }
  });

  // Dev/admin helper: create or update a repo grant.
  app.post<{ Body: CreateGrantBody }>('/grants', async (req, reply) => {
    if (!requireInternalKey(req as any, reply)) return;

    const parsed = createGrantBody.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_request', details: parsed.error.issues });
    }

    const grant = await app.prisma.repoGrant.upsert({
      where: {
        userId_repoId: {
          userId: parsed.data.userId,
          repoId: parsed.data.repoId
        }
      },
      create: {
        userId: parsed.data.userId,
        userHandle: parsed.data.userHandle,
        repoId: parsed.data.repoId,
        role: parsed.data.role
      },
      update: {
        role: parsed.data.role,
        userHandle: parsed.data.userHandle
      },
      select: {
        id: true,
        userId: true,
        userHandle: true,
        repoId: true,
        role: true,
        createdAt: true
      }
    });

    return reply.code(201).send({ grant });
  });
}
