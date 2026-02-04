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

const adminExportQuery = adminListQuery
  .omit({ limit: true, cursor: true })
  .extend({
    // Safety guard: export is capped and streamed in batches.
    maxRows: z.coerce.number().int().min(1).max(100000).optional()
  });

const ingestBody = z.object({
  action: z.nativeEnum(AuditAction),
  userId: z.string().min(1),
  userHandle: z.string().min(1).max(100).nullable().optional(),
  actorUserId: z.string().min(1).nullable().optional(),
  actorUserHandle: z.string().min(1).max(100).nullable().optional(),
  repoId: z.string().min(1).nullable().optional(),
  patId: z.string().min(1).nullable().optional(),
  subjectUserId: z.string().min(1).nullable().optional(),
  subjectUserHandle: z.string().min(1).max(100).nullable().optional(),
  ip: z.string().min(1).max(128).nullable().optional(),
  userAgent: z.string().min(1).max(512).nullable().optional(),
  meta: z.unknown().nullable().optional()
});

function normalizeNullableString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const s = value.trim();
  return s ? s : null;
}

async function writeLine(raw: any, line: string) {
  if (raw.destroyed) return;
  const ok = raw.write(line);
  if (ok) return;
  await new Promise<void>((resolve) => raw.once('drain', resolve));
}

function buildAdminWhere(parsed: z.infer<typeof adminListQuery>, decodedCursor?: Cursor | null, direction: 'asc' | 'desc' = 'desc') {
  const where: any = {};

  if (parsed.action) where.action = parsed.action;
  if (parsed.userId) where.userId = parsed.userId;
  if (parsed.userHandle) where.userHandle = { contains: parsed.userHandle, mode: 'insensitive' };
  if (parsed.actorUserId) where.actorUserId = parsed.actorUserId;
  if (parsed.actorUserHandle) where.actorUserHandle = { contains: parsed.actorUserHandle, mode: 'insensitive' };
  if (parsed.repoId) where.repoId = parsed.repoId;
  if (parsed.subjectUserId) where.subjectUserId = parsed.subjectUserId;
  if (parsed.subjectUserHandle) where.subjectUserHandle = { contains: parsed.subjectUserHandle, mode: 'insensitive' };

  const and: any[] = [];

  if (parsed.from || parsed.to) {
    and.push({
      createdAt: {
        ...(parsed.from ? { gte: new Date(parsed.from) } : {}),
        ...(parsed.to ? { lte: new Date(parsed.to) } : {})
      }
    });
  }

  if (decodedCursor) {
    const cursorCreatedAt = new Date(decodedCursor.createdAt);
    and.push({
      OR:
        direction === 'desc'
          ? [
              { createdAt: { lt: cursorCreatedAt } },
              { createdAt: cursorCreatedAt, id: { lt: decodedCursor.id } }
            ]
          : [
              { createdAt: { gt: cursorCreatedAt } },
              { createdAt: cursorCreatedAt, id: { gt: decodedCursor.id } }
            ]
    });
  }

  if (and.length > 0) where.AND = and;
  return where;
}

export async function registerAuditRoutes(app: FastifyInstance, opts: { rateLimit: { max: number; timeWindow: string } }) {
  // Internal ingest for other services (internal-key protected; best-effort caller behavior).
  app.post('/audit/internal', { config: { rateLimit: opts.rateLimit } }, async (req, reply) => {
    if (!requireInternalKey(req as any, reply)) return;

    const parsed = ingestBody.safeParse((req as any).body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_request', details: parsed.error.issues });
    }

    const meta = parsed.data.meta;
    if (meta != null) {
      try {
        const s = JSON.stringify(meta);
        if (s.length > 32 * 1024) {
          return reply.code(400).send({ error: 'invalid_request', details: [{ path: ['meta'], message: 'meta too large' }] });
        }
      } catch {
        return reply.code(400).send({ error: 'invalid_request', details: [{ path: ['meta'], message: 'meta not json-serializable' }] });
      }
    }

    const metaForDb = meta == null ? undefined : (meta as any);

    const created = await app.prisma.auditEvent.create({
      data: {
        action: parsed.data.action,
        userId: parsed.data.userId,
        userHandle: normalizeNullableString(parsed.data.userHandle),
        actorUserId: normalizeNullableString(parsed.data.actorUserId),
        actorUserHandle: normalizeNullableString(parsed.data.actorUserHandle),
        repoId: normalizeNullableString(parsed.data.repoId),
        patId: normalizeNullableString(parsed.data.patId),
        subjectUserId: normalizeNullableString(parsed.data.subjectUserId),
        subjectUserHandle: normalizeNullableString(parsed.data.subjectUserHandle),
        ip: normalizeNullableString(parsed.data.ip) ?? (typeof (req as any).ip === 'string' ? (req as any).ip : null),
        userAgent: normalizeNullableString(parsed.data.userAgent) ?? (typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null),
        ...(metaForDb !== undefined ? { meta: metaForDb } : {})
      },
      select: { id: true }
    });

    return reply.code(201).send({ ok: true, id: created.id });
  });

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

    const where = buildAdminWhere(parsed.data, decodedCursor, 'desc');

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

  // Admin export (NDJSON) for offline analysis (internal-key protected; exposed via admin-only web proxy).
  app.get('/audit/admin/export', { config: { rateLimit: opts.rateLimit } }, async (req, reply) => {
    if (!requireInternalKey(req as any, reply)) return;

    const parsed = adminExportQuery.safeParse((req as any).query ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_request', details: parsed.error.issues });
    }

    const maxRows = parsed.data.maxRows ?? 50000;
    const batchSize = 1000;

    const filename = `audit-admin-${new Date().toISOString().replace(/[:.]/g, '-')}.ndjson`;
    reply
      .header('content-type', 'application/x-ndjson; charset=utf-8')
      .header('content-disposition', `attachment; filename="${filename}"`)
      .header('cache-control', 'no-store')
      .code(200);

    reply.hijack();
    const raw = reply.raw;

    let remaining = maxRows;
    let cursor: Cursor | null = null;

    while (remaining > 0 && !raw.destroyed) {
      const take = Math.min(batchSize, remaining);
      const where = buildAdminWhere(parsed.data as any, cursor, 'asc');

      const rows = await app.prisma.auditEvent.findMany({
        where,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take,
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

      if (rows.length === 0) break;

      for (const e of rows) {
        if (raw.destroyed) break;
        const line =
          JSON.stringify({
            ...e,
            createdAt: e.createdAt.toISOString()
          }) + '\n';
        await writeLine(raw, line);
      }

      remaining -= rows.length;
      const last = rows[rows.length - 1];
      cursor = { createdAt: last.createdAt.toISOString(), id: last.id };

      if (rows.length < take) break;
    }

    if (!raw.destroyed) raw.end();
  });
}
