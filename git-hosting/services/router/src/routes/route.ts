import type { FastifyInstance } from 'fastify';
import { request } from 'undici';
import { z } from 'zod';
import { getOrCreateCorrelationId } from '@po/kernel';

const repoIdSchema = z.object({ repoId: z.string().min(1) });

type RepoDoc = {
  repo: {
    id: string;
    shardKey: string;
    primaryRegion: string;
    ownerId: string;
    ownerHandle: string | null;
    name: string;
  };
};

async function ensureRepoInitialized(opts: {
  storageBaseUrl: string;
  repoId: string;
  ownerHandle: string;
  name: string;
  correlationId: string;
}) {
  const existsUrl = new URL(`/repos/${encodeURIComponent(opts.repoId)}/exists`, opts.storageBaseUrl);
  const existsResp = await request(existsUrl.toString(), {
    method: 'GET',
    headers: { accept: 'application/json', 'x-correlation-id': opts.correlationId }
  });
  if (existsResp.statusCode < 200 || existsResp.statusCode >= 300) {
    // If storage is unhealthy, don't fail routing; clone will fail anyway.
    return;
  }

  const existsBody = (await existsResp.body.json()) as { exists?: boolean };
  if (existsBody.exists) return;

  const initUrl = new URL(`/repos/${encodeURIComponent(opts.repoId)}/init`, opts.storageBaseUrl);
  // Idempotent init; ignore errors so routing still works.
  await request(initUrl.toString(), {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'x-correlation-id': opts.correlationId },
    body: JSON.stringify({ ownerHandle: opts.ownerHandle, name: opts.name })
  }).catch(() => undefined);
}

export async function registerRouteRoutes(
  app: FastifyInstance,
  opts: {
    metadataBaseUrl: string;
    internalApiKey: string;
    storageBaseUrl: string;
    publicGitHttpBaseUrl?: string;
    cacheTtlSeconds: number;
  }
) {
  app.get<{ Params: { repoId: string } }>('/route/:repoId', async (req, reply) => {
    const correlationId = getOrCreateCorrelationId((req as any).headers ?? undefined);
    const parsed = repoIdSchema.safeParse(req.params);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_request' });
    }

    const cacheKey = `route:${parsed.data.repoId}`;
    const cached = await app.redis.get(cacheKey);
    if (cached) {
      const parsedCached = JSON.parse(cached) as {
        repoId?: string;
        endpoints?: { gitHttp?: string };
      };

      const gitHttp = parsedCached?.endpoints?.gitHttp;
      const repoId = parsedCached?.repoId ?? parsed.data.repoId;
      if (typeof gitHttp === 'string' && gitHttp.length > 0) {
        try {
          const u = new URL(gitHttp);
          const parts = u.pathname.split('/').filter(Boolean);
          // Expect: /git/<owner>/<name>.git
          if (parts.length >= 3 && parts[0] === 'git') {
            const owner = parts[1];
            const nameWithGit = parts[2];
            const name = nameWithGit.endsWith('.git') ? nameWithGit.slice(0, -'.git'.length) : nameWithGit;
            if (owner && name) {
              await ensureRepoInitialized({ storageBaseUrl: opts.storageBaseUrl, repoId, ownerHandle: owner, name, correlationId });
            }
          }
        } catch {
          // ignore
        }
      }

      return parsedCached;
    }

    const url = new URL(`/repos/${encodeURIComponent(parsed.data.repoId)}`, opts.metadataBaseUrl);
    const resp = await request(url.toString(), {
      method: 'GET',
      headers: {
        accept: 'application/json',
        'x-internal-api-key': opts.internalApiKey,
        'x-correlation-id': correlationId
      }
    });

    if (resp.statusCode === 404) {
      return reply.code(404).send({ error: 'not_found' });
    }
    if (resp.statusCode < 200 || resp.statusCode >= 300) {
      const text = await resp.body.text();
      return reply.code(502).send({ error: 'metadata_error', statusCode: resp.statusCode, body: text });
    }

    const body = (await resp.body.json()) as RepoDoc;

    const owner = (body.repo.ownerHandle ?? body.repo.ownerId).trim();
    const repoName = body.repo.name.trim();

    // Best-effort: ensure repo exists in storage even if async provisioner missed it.
    await ensureRepoInitialized({
      storageBaseUrl: opts.storageBaseUrl,
      repoId: body.repo.id,
      ownerHandle: owner,
      name: repoName,
      correlationId
    });

    const gitHttpBase = opts.publicGitHttpBaseUrl ?? opts.storageBaseUrl;

    const route = {
      repoId: body.repo.id,
      shardKey: body.repo.shardKey,
      primaryRegion: body.repo.primaryRegion,
      endpoints: {
        gitHttp: new URL(`/git/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}.git`, gitHttpBase).toString(),
        gitSsh: `ssh://git-ssh.local/${body.repo.id}`
      }
    };

    await app.redis.set(cacheKey, JSON.stringify(route), 'EX', opts.cacheTtlSeconds);
    return route;
  });
}
