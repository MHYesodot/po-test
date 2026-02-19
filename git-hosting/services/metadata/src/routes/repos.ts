import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getOrCreateCorrelationId } from '@po/kernel';

import { checkInternalApiKey } from '../internalKey.js';

const ownerTypeSchema = z.enum(['USER', 'ORG']);
type OwnerType = z.infer<typeof ownerTypeSchema>;

const repoVisibilitySchema = z.enum(['PUBLIC', 'INTERNAL', 'PRIVATE']);
type RepoVisibility = z.infer<typeof repoVisibilitySchema>;

const createRepoBody = z.object({
  ownerType: ownerTypeSchema,
  ownerId: z.string().min(1),
  ownerHandle: z.string().min(1).max(100).optional(),
  name: z.string().min(1).max(200),
  visibility: repoVisibilitySchema.optional(),

  // optional actor context (recommended; used for audit)
  actorUserId: z.string().min(1).optional(),
  actorUserHandle: z.string().min(1).max(100).optional()
});

type CreateRepoBody = z.infer<typeof createRepoBody>;

const updateRepoParams = z.object({ id: z.string().min(1) });

const updateRepoBody = z
  .object({
    name: z.string().min(1).max(200).optional(),
    visibility: repoVisibilitySchema.optional(),
    defaultBranch: z.string().min(1).max(200).optional(),
    archived: z.boolean().optional(),
    ownerType: ownerTypeSchema.optional(),
    ownerId: z.string().min(1).optional(),
    ownerHandle: z.union([z.string().min(1).max(100), z.null()]).optional(),
    actorUserId: z.string().min(1).optional(),
    actorUserHandle: z.string().min(1).max(100).optional()
  })
  .superRefine((v, ctx) => {
    const hasAnyUpdate = Boolean(
      v.name ||
        v.visibility ||
        v.defaultBranch ||
        v.archived !== undefined ||
        v.ownerType ||
        v.ownerId ||
        v.ownerHandle !== undefined
    );
    if (!hasAnyUpdate) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'at least one field is required' });
    }

    const touchesOwner = Boolean(v.ownerType || v.ownerId || v.ownerHandle !== undefined);
    if (touchesOwner) {
      if (!v.ownerType) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['ownerType'], message: 'required' });
      if (!v.ownerId) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['ownerId'], message: 'required' });
    }
  });

type UpdateRepoBody = z.infer<typeof updateRepoBody>;

const deleteRepoParams = updateRepoParams;

const deleteRepoBody = z.object({
  actorUserId: z.string().min(1).optional(),
  actorUserHandle: z.string().min(1).max(100).optional()
});

type DeleteRepoBody = z.infer<typeof deleteRepoBody>;

function headerString(headers: Record<string, any>, key: string): string | null {
  const v = headers[key.toLowerCase()] ?? headers[key];
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s ? s : null;
}

function bestEffortClientIp(req: any): string | null {
  const h = (req?.headers ?? {}) as Record<string, any>;
  const cf = headerString(h, 'cf-connecting-ip');
  if (cf) return cf;
  const realIp = headerString(h, 'x-real-ip');
  if (realIp) return realIp;
  const fwd = headerString(h, 'x-forwarded-for');
  if (fwd) {
    const first = fwd.split(',')[0]?.trim();
    if (first) return first;
  }
  return typeof req?.ip === 'string' ? req.ip : null;
}

async function emitAuditEvent(
  app: FastifyInstance,
  opts: { authBaseUrl: string; internalApiKey: string },
  correlationId: string,
  event: {
    action: 'REPO_CREATED' | 'REPO_UPDATED' | 'REPO_DELETED';
    userId: string;
    userHandle?: string | null;
    actorUserId?: string | null;
    actorUserHandle?: string | null;
    repoId?: string | null;
    subjectUserId?: string | null;
    subjectUserHandle?: string | null;
    ip?: string | null;
    userAgent?: string | null;
    meta?: unknown;
  }
) {
  try {
    const url = new URL('/audit/internal', opts.authBaseUrl);
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'x-internal-api-key': opts.internalApiKey,
        'x-correlation-id': correlationId
      },
      body: JSON.stringify(event),
      cache: 'no-store'
    });

    if (!res.ok) {
      const text = await res.text();
      app.log.warn({ statusCode: res.status, body: text.slice(0, 500) }, 'audit ingest failed');
    }
  } catch (err) {
    app.log.warn({ err }, 'audit ingest error');
  }
}
export async function registerRepoRoutes(app: FastifyInstance, opts: { authBaseUrl: string; internalApiKey: string }) {
  function requireInternalKey(req: any, reply: any): boolean {
    const res = checkInternalApiKey((req as any).headers ?? {});
    if (res.ok) return true;
    reply.code(401).send({ error: res.error });
    return false;
  }

  const internalOnly = async (req: any, reply: any) => {
    if (!requireInternalKey(req, reply)) return reply;
  };

  app.get<{ Querystring: { ownerType?: OwnerType; ownerHandle?: string; name?: string } }>(
    '/repos/resolve',
    { preHandler: internalOnly },
    async (req, reply) => {
      const querySchema = z.object({
        ownerType: ownerTypeSchema.optional(),
        ownerHandle: z.string().min(1),
        name: z.string().min(1)
      });

      const parsed = querySchema.safeParse(req.query);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'invalid_request', details: parsed.error.issues });
      }

      const ownerType = parsed.data.ownerType ?? 'USER';
      const ownerHandle = parsed.data.ownerHandle.trim();
      const name = parsed.data.name.trim();

      const repo = await app.prisma.repo.findFirst({
        where: {
          ownerType,
          ownerHandle: { equals: ownerHandle, mode: 'insensitive' },
          name: { equals: name, mode: 'insensitive' },
          deletedAt: null
        }
      });

      if (!repo) {
        return reply.code(404).send({ error: 'not_found' });
      }

      return { repo };
    }
  );

  app.get<{ Querystring: { ownerType?: OwnerType; ownerId?: string } }>('/repos', { preHandler: internalOnly }, async (req) => {
    const querySchema = z.object({
      ownerType: ownerTypeSchema.optional(),
      ownerId: z.string().min(1).optional()
    });

    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) {
      return { repos: [] };
    }

    if (!parsed.data.ownerType || !parsed.data.ownerId) {
      return { repos: [] };
    }

    const repos = await app.prisma.repo.findMany({
      where: {
        ownerType: parsed.data.ownerType,
        ownerId: parsed.data.ownerId,
        deletedAt: null
      },
      orderBy: { createdAt: 'desc' }
    });

    return { repos };
  });

  app.post<{ Body: CreateRepoBody }>('/repos', { preHandler: internalOnly }, async (req, reply) => {
    const parsed = createRepoBody.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'invalid_request',
        details: parsed.error.issues
      });
    }

    let repo: any;
    try {
      repo = await app.prisma.repo.create({
        data: {
          ownerType: parsed.data.ownerType,
          ownerId: parsed.data.ownerId,
          ownerHandle: parsed.data.ownerHandle ?? null,
          name: parsed.data.name,
          visibility: (parsed.data.visibility ?? 'PRIVATE') as RepoVisibility,
          // TODO: integrate placement algorithm + router
          shardKey: 'shard-0',
          primaryRegion: 'local'
        } as any
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        return reply.code(409).send({ error: 'conflict', message: 'repo name already exists for owner' });
      }
      throw err;
    }

    const idempotencyKey = (req.headers['idempotency-key'] ?? req.headers['Idempotency-Key']) as string | undefined;
    const correlationId = getOrCreateCorrelationId((req as any).headers ?? undefined);

    const actorUserId = parsed.data.actorUserId ?? (repo.ownerType === 'USER' ? repo.ownerId : null);
    const actorUserHandle = parsed.data.actorUserHandle ?? ((repo as any).ownerHandle ?? null);

    await app.prisma.outboxEvent.create({
      data: {
        topic: 'repo.created',
        version: 1,
        aggregateType: 'repo',
        aggregateId: repo.id,
        principalId: actorUserId ?? repo.ownerId,
        orgId: repo.ownerId,
        workspaceId: repo.id,
        correlationId,
        causationId: correlationId,
        payloadSchema: 'gh.repo.created.v1',
        idempotencyKey: idempotencyKey ? String(idempotencyKey) : null,
        traceId: null,
        payloadJson: JSON.stringify({
          repo: {
            id: repo.id,
            ownerType: repo.ownerType,
            ownerId: repo.ownerId,
            ownerHandle: (repo as any).ownerHandle ?? null,
            name: repo.name,
            visibility: repo.visibility,
            defaultBranch: repo.defaultBranch,
            archivedAt: (repo as any).archivedAt ?? null,
            primaryRegion: repo.primaryRegion,
            shardKey: repo.shardKey
          }
        })
      }
    });

    // Best-effort audit (stored in gh-auth schema). Do not block repo creation.
    const ip = bestEffortClientIp(req as any);
    const userAgent = headerString((req as any).headers ?? {}, 'user-agent');
    const subjectUserId = repo.ownerType === 'USER' ? repo.ownerId : null;
    const subjectUserHandle = repo.ownerType === 'USER' ? ((repo as any).ownerHandle ?? null) : null;

    await emitAuditEvent(app, opts, correlationId, {
      action: 'REPO_CREATED',
      userId: actorUserId ?? repo.ownerId,
      userHandle: actorUserHandle,
      actorUserId,
      actorUserHandle,
      repoId: repo.id,
      subjectUserId,
      subjectUserHandle,
      ip,
      userAgent,
      meta: {
        ownerType: repo.ownerType,
        ownerId: repo.ownerId,
        ownerHandle: (repo as any).ownerHandle ?? null,
        name: repo.name,
        visibility: repo.visibility,
        archivedAt: (repo as any).archivedAt ?? null
      }
    });

    return reply.code(201).send({ repo });
  });

  // Update repo (name/visibility/defaultBranch).
  app.patch<{ Params: { id: string }; Body: UpdateRepoBody }>('/repos/:id', { preHandler: internalOnly }, async (req, reply) => {
    const parsedParams = updateRepoParams.safeParse(req.params);
    const parsedBody = updateRepoBody.safeParse(req.body);
    if (!parsedParams.success || !parsedBody.success) {
      return reply.code(400).send({
        error: 'invalid_request',
        details: [...(parsedParams.success ? [] : parsedParams.error.issues), ...(parsedBody.success ? [] : parsedBody.error.issues)]
      });
    }

    const before = await app.prisma.repo.findUnique({ where: { id: parsedParams.data.id } });
    if (!before || (before as any).deletedAt) return reply.code(404).send({ error: 'not_found' });

    let updated: any;
    try {
      updated = await app.prisma.repo.update({
        where: { id: before.id },
        data: {
          ...(parsedBody.data.name ? { name: parsedBody.data.name } : {}),
          ...(parsedBody.data.visibility ? { visibility: parsedBody.data.visibility as any } : {}),
          ...(parsedBody.data.defaultBranch ? { defaultBranch: parsedBody.data.defaultBranch } : {}),
          ...(parsedBody.data.archived !== undefined
            ? { archivedAt: parsedBody.data.archived ? new Date() : null }
            : {}),
          ...(parsedBody.data.ownerType ? { ownerType: parsedBody.data.ownerType as any } : {}),
          ...(parsedBody.data.ownerId ? { ownerId: parsedBody.data.ownerId } : {}),
          ...(parsedBody.data.ownerHandle !== undefined ? { ownerHandle: parsedBody.data.ownerHandle } : {})
        }
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        return reply.code(409).send({ error: 'conflict', message: 'repo name already exists for owner' });
      }
      throw err;
    }

    const idempotencyKey = (req.headers['idempotency-key'] ?? req.headers['Idempotency-Key']) as string | undefined;
    const correlationId = getOrCreateCorrelationId((req as any).headers ?? undefined);

    const actorUserId = parsedBody.data.actorUserId ?? (before.ownerType === 'USER' ? before.ownerId : null);
    const actorUserHandle = parsedBody.data.actorUserHandle ?? (before.ownerHandle ?? null);

    await app.prisma.outboxEvent.create({
      data: {
        topic: 'repo.updated',
        version: 1,
        aggregateType: 'repo',
        aggregateId: updated.id,
        principalId: actorUserId ?? before.ownerId,
        orgId: updated.ownerId,
        workspaceId: updated.id,
        correlationId,
        causationId: correlationId,
        payloadSchema: 'gh.repo.updated.v1',
        idempotencyKey: idempotencyKey ? String(idempotencyKey) : null,
        traceId: null,
        payloadJson: JSON.stringify({
          before: {
            id: before.id,
            ownerType: before.ownerType,
            ownerId: before.ownerId,
            ownerHandle: before.ownerHandle,
            name: before.name,
            visibility: before.visibility,
            defaultBranch: before.defaultBranch,
            archivedAt: (before as any).archivedAt ?? null
          },
          after: {
            id: updated.id,
            ownerType: updated.ownerType,
            ownerId: updated.ownerId,
            ownerHandle: updated.ownerHandle,
            name: updated.name,
            visibility: updated.visibility,
            defaultBranch: updated.defaultBranch,
            archivedAt: (updated as any).archivedAt ?? null
          }
        })
      }
    });

    const ip = bestEffortClientIp(req as any);
    const userAgent = headerString((req as any).headers ?? {}, 'user-agent');
    const subjectUserId = before.ownerType === 'USER' ? before.ownerId : null;
    const subjectUserHandle = before.ownerType === 'USER' ? (before.ownerHandle ?? null) : null;

    await emitAuditEvent(app, opts, correlationId, {
      action: 'REPO_UPDATED',
      userId: actorUserId ?? before.ownerId,
      userHandle: actorUserHandle,
      actorUserId,
      actorUserHandle,
      repoId: before.id,
      subjectUserId,
      subjectUserHandle,
      ip,
      userAgent,
      meta: {
        before: {
          ownerType: before.ownerType,
          ownerId: before.ownerId,
          ownerHandle: before.ownerHandle,
          name: before.name,
          visibility: before.visibility,
          defaultBranch: before.defaultBranch,
          archivedAt: (before as any).archivedAt ?? null
        },
        after: {
          ownerType: updated.ownerType,
          ownerId: updated.ownerId,
          ownerHandle: updated.ownerHandle,
          name: updated.name,
          visibility: updated.visibility,
          defaultBranch: updated.defaultBranch,
          archivedAt: (updated as any).archivedAt ?? null
        }
      }
    });

    return reply.send({ repo: updated });
  });

  // Delete repo.
  app.delete<{ Params: { id: string }; Body: DeleteRepoBody }>('/repos/:id', { preHandler: internalOnly }, async (req, reply) => {
    const parsedParams = deleteRepoParams.safeParse(req.params);
    const parsedBody = deleteRepoBody.safeParse(req.body ?? {});
    if (!parsedParams.success || !parsedBody.success) {
      return reply.code(400).send({
        error: 'invalid_request',
        details: [...(parsedParams.success ? [] : parsedParams.error.issues), ...(parsedBody.success ? [] : parsedBody.error.issues)]
      });
    }

    const before = await app.prisma.repo.findUnique({ where: { id: parsedParams.data.id } });
    if (!before) return reply.code(404).send({ error: 'not_found' });

    if ((before as any).deletedAt) {
      return reply.send({ ok: true, alreadyDeleted: true });
    }

    const deletedAt = new Date();
    await app.prisma.repo.update({ where: { id: before.id }, data: { deletedAt } });

    const idempotencyKey = (req.headers['idempotency-key'] ?? req.headers['Idempotency-Key']) as string | undefined;
    const correlationId = getOrCreateCorrelationId((req as any).headers ?? undefined);

    const actorUserId = parsedBody.data.actorUserId ?? (before.ownerType === 'USER' ? before.ownerId : null);
    const actorUserHandle = parsedBody.data.actorUserHandle ?? (before.ownerHandle ?? null);

    await app.prisma.outboxEvent.create({
      data: {
        topic: 'repo.deleted',
        version: 1,
        aggregateType: 'repo',
        aggregateId: before.id,
        principalId: actorUserId ?? before.ownerId,
        orgId: before.ownerId,
        workspaceId: before.id,
        correlationId,
        causationId: correlationId,
        payloadSchema: 'gh.repo.deleted.v1',
        idempotencyKey: idempotencyKey ? String(idempotencyKey) : null,
        traceId: null,
        payloadJson: JSON.stringify({
          repo: {
            id: before.id,
            ownerType: before.ownerType,
            ownerId: before.ownerId,
            ownerHandle: before.ownerHandle,
            name: before.name,
            visibility: before.visibility,
            deletedAt: deletedAt.toISOString()
          }
        })
      }
    });

    const ip = bestEffortClientIp(req as any);
    const userAgent = headerString((req as any).headers ?? {}, 'user-agent');
    const subjectUserId = before.ownerType === 'USER' ? before.ownerId : null;
    const subjectUserHandle = before.ownerType === 'USER' ? (before.ownerHandle ?? null) : null;

    await emitAuditEvent(app, opts, correlationId, {
      action: 'REPO_DELETED',
      userId: actorUserId ?? before.ownerId,
      userHandle: actorUserHandle,
      actorUserId,
      actorUserHandle,
      repoId: before.id,
      subjectUserId,
      subjectUserHandle,
      ip,
      userAgent,
      meta: { name: before.name, visibility: before.visibility, deletedAt: deletedAt.toISOString() }
    });

    return reply.send({ ok: true });
  });

  app.get<{ Params: { id: string } }>('/repos/:id', { preHandler: internalOnly }, async (req, reply) => {
    const paramsSchema = z.object({ id: z.string().min(1) });
    const parsed = paramsSchema.safeParse(req.params);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_request' });
    }

    const repo = await app.prisma.repo.findUnique({ where: { id: parsed.data.id } });
    if (!repo) {
      return reply.code(404).send({ error: 'not_found' });
    }

    if ((repo as any).deletedAt) {
      return reply.code(404).send({ error: 'not_found' });
    }

    return { repo };
  });

  app.get<{ Querystring: { repoId?: string; limit?: string } }>('/events', { preHandler: internalOnly }, async (req) => {
    const querySchema = z.object({
      repoId: z.string().min(1).optional(),
      limit: z.string().optional()
    });

    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success || !parsed.data.repoId) {
      return { events: [] };
    }

    const limit = Math.max(1, Math.min(200, Number(parsed.data.limit ?? 50) || 50));

    const events = await app.prisma.outboxEvent.findMany({
      where: {
        aggregateId: parsed.data.repoId
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        topic: true,
        version: true,
        occurredAt: true,
        createdAt: true,
        publishedAt: true,
        status: true,
        attemptCount: true,
        lastError: true
      }
    });

    return { events };
  });

  app.get<{ Querystring: { ownerType?: string; ownerId?: string; limit?: string } }>(
    '/events/owner',
    { preHandler: internalOnly },
    async (req) => {
    const querySchema = z.object({
      ownerType: z.enum(['USER', 'ORG']).optional(),
      ownerId: z.string().min(1).optional(),
      limit: z.string().optional()
    });

    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success || !parsed.data.ownerType || !parsed.data.ownerId) {
      return { events: [] };
    }

    const limit = Math.max(1, Math.min(200, Number(parsed.data.limit ?? 50) || 50));

    const repos = await app.prisma.repo.findMany({
      where: {
        ownerType: parsed.data.ownerType as any,
        ownerId: parsed.data.ownerId
      },
      select: { id: true }
    });

    const repoIds = repos.map((r: { id: string }) => r.id);
    if (repoIds.length === 0) return { events: [] };

    const events = await app.prisma.outboxEvent.findMany({
      where: {
        aggregateId: { in: repoIds }
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        topic: true,
        version: true,
        occurredAt: true,
        aggregateId: true,
        createdAt: true,
        publishedAt: true,
        status: true,
        attemptCount: true,
        lastError: true
      }
    });

    return { events };
    }
  );
}
