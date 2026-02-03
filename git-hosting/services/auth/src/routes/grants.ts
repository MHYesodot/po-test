import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AuditAction, RepoRole } from '@prisma/client';

import { checkInternalApiKey } from '../internalKey.js';

const createGrantBody = z.object({
  userId: z.string().min(1),
  userHandle: z.string().min(1).max(50).optional(),
  repoId: z.string().min(1),
  role: z.nativeEnum(RepoRole),
  actorUserId: z.string().min(1).optional(),
  actorUserHandle: z.string().min(1).max(50).optional()
});

type CreateGrantBody = z.infer<typeof createGrantBody>;

const listQuery = z.object({
  repoId: z.string().min(1)
});

const deleteQuery = z.object({
  repoId: z.string().min(1),
  userId: z.string().min(1),
  actorUserId: z.string().min(1).optional(),
  actorUserHandle: z.string().min(1).max(50).optional()
});

function requireInternalKey(req: { headers: Record<string, any> }, reply: any): boolean {
  const res = checkInternalApiKey(req.headers);
  if (res.ok) return true;
  reply.code(401).send({ error: res.error });
  return false;
}

export async function registerGrantRoutes(app: FastifyInstance, opts: { rateLimit: { max: number; timeWindow: string } }) {
  // List grants for a repo (used by Repo Members UI).
  app.get('/grants', { config: { rateLimit: opts.rateLimit } }, async (req, reply) => {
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
  app.delete('/grants', { config: { rateLimit: opts.rateLimit } }, async (req, reply) => {
    if (!requireInternalKey(req as any, reply)) return;

    const parsed = deleteQuery.safeParse((req as any).query ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_request', details: parsed.error.issues });
    }

    try {
      const deleted = await app.prisma.repoGrant.delete({
        where: {
          userId_repoId: {
            userId: parsed.data.userId,
            repoId: parsed.data.repoId
          }
        },
        select: {
          id: true,
          userId: true,
          userHandle: true,
          repoId: true,
          role: true
        }
      });

      // Best-effort audit.
      try {
        await app.prisma.auditEvent.create({
          data: {
            action: AuditAction.GRANT_REVOKED,
            userId: parsed.data.userId,
            userHandle: deleted.userHandle,
            actorUserId: parsed.data.actorUserId,
            actorUserHandle: parsed.data.actorUserHandle,
            repoId: parsed.data.repoId,
            subjectUserId: deleted.userId,
            subjectUserHandle: deleted.userHandle,
            ip: typeof (req as any).ip === 'string' ? (req as any).ip : null,
            userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
            meta: { role: deleted.role }
          }
        });
      } catch {
        // ignore
      }

      return reply.send({ ok: true });
    } catch (err: any) {
      if (err?.code === 'P2025') {
        return reply.code(404).send({ error: 'not_found' });
      }
      throw err;
    }
  });

  // Dev/admin helper: create or update a repo grant.
  app.post<{ Body: CreateGrantBody }>('/grants', { config: { rateLimit: opts.rateLimit } }, async (req, reply) => {
    if (!requireInternalKey(req as any, reply)) return;

    const parsed = createGrantBody.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_request', details: parsed.error.issues });
    }

    const before = await app.prisma.repoGrant.findUnique({
      where: {
        userId_repoId: {
          userId: parsed.data.userId,
          repoId: parsed.data.repoId
        }
      },
      select: { role: true }
    });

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

    // Best-effort audit.
    try {
      await app.prisma.auditEvent.create({
        data: {
          action: AuditAction.GRANT_UPSERTED,
          userId: parsed.data.userId,
          userHandle: parsed.data.userHandle,
          actorUserId: parsed.data.actorUserId,
          actorUserHandle: parsed.data.actorUserHandle,
          repoId: parsed.data.repoId,
          subjectUserId: parsed.data.userId,
          subjectUserHandle: parsed.data.userHandle,
          ip: typeof (req as any).ip === 'string' ? (req as any).ip : null,
          userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
          meta: {
            beforeRole: before?.role ?? null,
            role: parsed.data.role
          }
        }
      });
    } catch {
      // ignore
    }

    return reply.code(201).send({ grant });
  });
}
