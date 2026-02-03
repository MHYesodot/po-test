import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

const ownerTypeSchema = z.enum(['USER', 'ORG']);
type OwnerType = z.infer<typeof ownerTypeSchema>;

const repoVisibilitySchema = z.enum(['PUBLIC', 'INTERNAL', 'PRIVATE']);
type RepoVisibility = z.infer<typeof repoVisibilitySchema>;

const createRepoBody = z.object({
  ownerType: ownerTypeSchema,
  ownerId: z.string().min(1),
  ownerHandle: z.string().min(1).max(100).optional(),
  name: z.string().min(1).max(200),
  visibility: repoVisibilitySchema.optional()
});

type CreateRepoBody = z.infer<typeof createRepoBody>;

export async function registerRepoRoutes(app: FastifyInstance) {
  app.get<{ Querystring: { ownerType?: OwnerType; ownerId?: string } }>('/repos', async (req) => {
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
        ownerId: parsed.data.ownerId
      },
      orderBy: { createdAt: 'desc' }
    });

    return { repos };
  });

  app.post<{ Body: CreateRepoBody }>('/repos', async (req, reply) => {
    const parsed = createRepoBody.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'invalid_request',
        details: parsed.error.issues
      });
    }

    const repo = await app.prisma.repo.create({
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

    const idempotencyKey = (req.headers['idempotency-key'] ?? req.headers['Idempotency-Key']) as
      | string
      | undefined;

    await app.prisma.outboxEvent.create({
      data: {
        topic: 'repo.created',
        version: 1,
        aggregateType: 'repo',
        aggregateId: repo.id,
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
            primaryRegion: repo.primaryRegion,
            shardKey: repo.shardKey
          }
        })
      }
    });

    return reply.code(201).send({ repo });
  });

  app.get<{ Params: { id: string } }>('/repos/:id', async (req, reply) => {
    const paramsSchema = z.object({ id: z.string().min(1) });
    const parsed = paramsSchema.safeParse(req.params);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_request' });
    }

    const repo = await app.prisma.repo.findUnique({ where: { id: parsed.data.id } });
    if (!repo) {
      return reply.code(404).send({ error: 'not_found' });
    }

    return { repo };
  });

  app.get<{ Querystring: { repoId?: string; limit?: string } }>('/events', async (req) => {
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

  app.get<{ Querystring: { ownerType?: string; ownerId?: string; limit?: string } }>('/events/owner', async (req) => {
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
  });
}
