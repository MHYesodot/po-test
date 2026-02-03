import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AuditAction } from '@prisma/client';

import { checkInternalApiKey } from '../internalKey.js';

type Cursor = { createdAt: string; id: string };

function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify(c), 'utf8').toString('base64url');
}

function decodeCursor(raw: string): Cursor | null {
  try {
    const json = Buffer.from(raw, 'base64url').toString('utf8');
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object') return null;
    const createdAt = (parsed as any).createdAt;
    const id = (parsed as any).id;
    if (typeof createdAt !== 'string' || typeof id !== 'string') return null;
    // basic sanity: Date parseable + non-empty id
    if (!createdAt.trim() || !id.trim()) return null;
    const t = Date.parse(createdAt);
    if (Number.isNaN(t)) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

function requireInternalKey(req: { headers: Record<string, any> }, reply: any): boolean {
  const res = checkInternalApiKey(req.headers);
  if (res.ok) return true;
  reply.code(401).send({ error: res.error });
  return false;
}

const listQuery = z.object({
  userId: z.string().min(1),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().min(1).optional(),
  action: z.nativeEnum(AuditAction).optional()
});

const adminListQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().min(1).optional(),
  action: z.nativeEnum(AuditAction).optional(),

  userId: z.string().min(1).optional(),
  userHandle: z.string().min(1).optional(),
  actorUserId: z.string().min(1).optional(),
  actorUserHandle: z.string().min(1).optional(),
  repoId: z.string().min(1).optional(),
  subjectUserId: z.string().min(1).optional(),
  subjectUserHandle: z.string().min(1).optional(),

  from: z.string().datetime().optional(),
  to: z.string().datetime().optional()
});

export async function registerAuditRoutes(app: FastifyInstance, opts: { rateLimit: { max: number; timeWindow: string } }) {
  // List audit events for a user (internal-key protected; exposed via web proxy).
  app.get('/audit', { config: { rateLimit: opts.rateLimit } }, async (req, reply) => {
    if (!requireInternalKey(req as any, reply)) return;

    const parsed = listQuery.safeParse((req as any).query ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_request', details: parsed.error.issues });
    }

    const limit = parsed.data.limit ?? 50;

    const decodedCursor = parsed.data.cursor ? decodeCursor(parsed.data.cursor) : null;
    if (parsed.data.cursor && !decodedCursor) {
      return reply.code(400).send({ error: 'invalid_request', details: [{ path: ['cursor'], message: 'invalid cursor' }] });
    }

    const where: any = {
      userId: parsed.data.userId,
      ...(parsed.data.action ? { action: parsed.data.action } : {})
    };

    if (decodedCursor) {
      const cursorCreatedAt = new Date(decodedCursor.createdAt);
      where.AND = [
        {
          OR: [
            { createdAt: { lt: cursorCreatedAt } },
            { createdAt: cursorCreatedAt, id: { lt: decodedCursor.id } }
          ]
        }
      ];
    }

    const events = await app.prisma.auditEvent.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: {
        id: true,
        userId: true,
        userHandle: true,
        actorUserId: true,
        actorUserHandle: true,
        action: true,
        repoId: true,
        patId: true,
        subjectUserId: true,
        subjectUserHandle: true,
        ip: true,
        userAgent: true,
        meta: true,
        createdAt: true
      }
    });

    const hasMore = events.length > limit;
    const items = hasMore ? events.slice(0, limit) : events;
    const last = hasMore ? items[items.length - 1] : null;
    const nextCursor = hasMore && last ? encodeCursor({ id: last.id, createdAt: last.createdAt.toISOString() }) : null;

    return reply.send({ events: items, nextCursor });
  });

  // Admin/global list (internal-key protected; exposed via admin-only web proxy).
  app.get('/audit/admin', { config: { rateLimit: opts.rateLimit } }, async (req, reply) => {
    if (!requireInternalKey(req as any, reply)) return;

    const parsed = adminListQuery.safeParse((req as any).query ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_request', details: parsed.error.issues });
    }

    const limit = parsed.data.limit ?? 50;
    const decodedCursor = parsed.data.cursor ? decodeCursor(parsed.data.cursor) : null;
    if (parsed.data.cursor && !decodedCursor) {
      return reply.code(400).send({ error: 'invalid_request', details: [{ path: ['cursor'], message: 'invalid cursor' }] });
    }

    const where: any = {};

    if (parsed.data.action) where.action = parsed.data.action;
    if (parsed.data.userId) where.userId = parsed.data.userId;
    if (parsed.data.userHandle) where.userHandle = { contains: parsed.data.userHandle, mode: 'insensitive' };
    if (parsed.data.actorUserId) where.actorUserId = parsed.data.actorUserId;
    if (parsed.data.actorUserHandle) where.actorUserHandle = { contains: parsed.data.actorUserHandle, mode: 'insensitive' };
    if (parsed.data.repoId) where.repoId = parsed.data.repoId;
    if (parsed.data.subjectUserId) where.subjectUserId = parsed.data.subjectUserId;
    if (parsed.data.subjectUserHandle) where.subjectUserHandle = { contains: parsed.data.subjectUserHandle, mode: 'insensitive' };

    const and: any[] = [];

    if (parsed.data.from || parsed.data.to) {
      and.push({
        createdAt: {
          ...(parsed.data.from ? { gte: new Date(parsed.data.from) } : {}),
          ...(parsed.data.to ? { lte: new Date(parsed.data.to) } : {})
        }
      });
    }

    if (decodedCursor) {
      const cursorCreatedAt = new Date(decodedCursor.createdAt);
      and.push({
        OR: [
          { createdAt: { lt: cursorCreatedAt } },
          { createdAt: cursorCreatedAt, id: { lt: decodedCursor.id } }
        ]
      });
    }

    if (and.length > 0) where.AND = and;

    const events = await app.prisma.auditEvent.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: {
        id: true,
        userId: true,
        userHandle: true,
        actorUserId: true,
        actorUserHandle: true,
        action: true,
        repoId: true,
        patId: true,
        subjectUserId: true,
        subjectUserHandle: true,
        ip: true,
        userAgent: true,
        meta: true,
        createdAt: true
      }
    });

    const hasMore = events.length > limit;
    const items = hasMore ? events.slice(0, limit) : events;
    const last = hasMore ? items[items.length - 1] : null;
    const nextCursor = hasMore && last ? encodeCursor({ id: last.id, createdAt: last.createdAt.toISOString() }) : null;

    return reply.send({ events: items, nextCursor });
  });
}
