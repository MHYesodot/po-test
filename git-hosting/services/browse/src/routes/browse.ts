import type { FastifyInstance } from 'fastify';
import { request } from 'undici';
import { z } from 'zod';
import { getOrCreateCorrelationId, type PdpDecideResponseV1 } from '@po/kernel';

import { normalizeGitPath, repoBarePath, resolveRepoIdFromByName, validateRef } from '../git.js';
import { lastCommitForPath, listBranches, listCommits, listTags, looksBinary, readBlobMeta, readBlobText, readCommitDetail, readCommitDiff, readTree } from '../gitRead.js';

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, idx: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;

  const worker = async () => {
    while (true) {
      const idx = next++;
      if (idx >= items.length) return;
      out[idx] = await fn(items[idx], idx);
    }
  };

  const n = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: n }, () => worker()));
  return out;
}

function headerString(headers: Record<string, any>, key: string): string | null {
  const v = headers[key.toLowerCase()] ?? headers[key];
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return s ? s : null;
}

function extractAccessToken(authHeader: unknown): string | null {
  const raw = typeof authHeader === 'string' ? authHeader.trim() : '';
  if (!raw) return null;

  if (raw.toLowerCase().startsWith('bearer ')) {
    const token = raw.slice('bearer '.length).trim();
    return token || null;
  }

  if (raw.toLowerCase().startsWith('basic ')) {
    try {
      const b64 = raw.slice('basic '.length).trim();
      const decoded = Buffer.from(b64, 'base64').toString('utf8');
      const idx = decoded.indexOf(':');
      if (idx < 0) return null;
      const password = decoded.slice(idx + 1);
      return password ? password.trim() : null;
    } catch {
      return null;
    }
  }

  return null;
}

type RepoMeta = {
  id: string;
  ownerType: 'USER' | 'ORG';
  ownerId: string;
  ownerHandle: string | null;
  name: string;
  visibility: 'PUBLIC' | 'INTERNAL' | 'PRIVATE';
  defaultBranch: string;
};

async function getRepoMetaById(opts: { metadataBaseUrl: string; repoId: string }): Promise<RepoMeta | null> {
  const url = new URL(`/repos/${encodeURIComponent(opts.repoId)}`, opts.metadataBaseUrl);
  const res = await fetch(url.toString(), { headers: { accept: 'application/json' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`metadata_error:${res.status}`);
  const data = (await res.json()) as { repo?: any };
  const repo = data.repo;
  if (!repo?.id) return null;
  return {
    id: String(repo.id),
    ownerType: repo.ownerType,
    ownerId: String(repo.ownerId),
    ownerHandle: repo.ownerHandle ?? null,
    name: String(repo.name),
    visibility: repo.visibility,
    defaultBranch: String(repo.defaultBranch ?? 'main')
  } as RepoMeta;
}

async function authorizeReadOrThrow(app: FastifyInstance, opts: { authBaseUrl: string; internalApiKey: string; repoId: string; reqHeaders: Record<string, any> }) {
  const repo = await getRepoMetaById({ metadataBaseUrl: (app as any).env.METADATA_BASE_URL, repoId: opts.repoId });
  if (!repo) throw Object.assign(new Error('not_found'), { statusCode: 404 });

  if (repo.visibility === 'PUBLIC') return repo;

  let internalUserId = headerString(opts.reqHeaders, 'x-internal-user-id');
  if (internalUserId) {
    const expectedInternalKey = (opts.internalApiKey ?? '').trim();
    const providedInternalKey = headerString(opts.reqHeaders, 'x-internal-api-key');

    // Only honor internal actor identity when the caller proves it is internal.
    if (!expectedInternalKey || !providedInternalKey || providedInternalKey !== expectedInternalKey) {
      internalUserId = null;
    }
  }

  if (internalUserId) {
    const correlationId = getOrCreateCorrelationId(opts.reqHeaders as any);
    const url = new URL('/pdp/decide', opts.authBaseUrl);
    const resp = await request(url.toString(), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'x-internal-api-key': opts.internalApiKey,
        'x-correlation-id': correlationId
      },
      body: JSON.stringify({
        principal_id: internalUserId,
        action: 'repo.read',
        org_id: repo.ownerId,
        workspace_id: repo.id,
        artifact_ref: { type: 'repo', id: opts.repoId },
        correlation_id: correlationId,
        causation_id: correlationId
      })
    });
    if (resp.statusCode === 401) throw Object.assign(new Error('unauthorized'), { statusCode: 404 });
    if (resp.statusCode < 200 || resp.statusCode >= 300) throw Object.assign(new Error('auth_error'), { statusCode: 502 });
    const body = (await resp.body.json()) as Partial<PdpDecideResponseV1>;
    if (!body.allowed) throw Object.assign(new Error('forbidden'), { statusCode: 404 });
    return repo;
  }

  const token = extractAccessToken(opts.reqHeaders['authorization']);
  if (!token) throw Object.assign(new Error('unauthorized'), { statusCode: 404 });

  const url = new URL('/authorize', opts.authBaseUrl);
  const resp = await request(url.toString(), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json'
    },
    body: JSON.stringify({ accessToken: token, repoId: opts.repoId, action: 'repo.read' })
  });

  if (resp.statusCode === 401) throw Object.assign(new Error('unauthorized'), { statusCode: 404 });
  if (resp.statusCode < 200 || resp.statusCode >= 300) throw Object.assign(new Error('auth_error'), { statusCode: 502 });
  const body = (await resp.body.json()) as { allow?: boolean };
  if (!body.allow) throw Object.assign(new Error('forbidden'), { statusCode: 404 });
  return repo;
}

export async function registerBrowseRoutes(app: FastifyInstance, opts: { gitProjectRoot: string; metadataBaseUrl: string; authBaseUrl: string; internalApiKey: string }) {
  (app as any).env = { METADATA_BASE_URL: opts.metadataBaseUrl };

  const ownerNameParams = z.object({ owner: z.string().min(1).max(100), name: z.string().min(1).max(200) });
  const limitQuery = z.object({ limit: z.coerce.number().int().min(1).max(100).optional(), cursor: z.string().optional() });

  app.get<{ Params: { owner: string; name: string } }>(
    '/by-name/:owner/:name',
    async (req, reply) => {
      const parsed = ownerNameParams.safeParse(req.params);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });

      const repoId = await resolveRepoIdFromByName(opts.gitProjectRoot, parsed.data.owner, parsed.data.name);
      if (!repoId) return reply.code(404).send({ error: 'not_found' });

      const repo = await authorizeReadOrThrow(app, { authBaseUrl: opts.authBaseUrl, internalApiKey: opts.internalApiKey, repoId, reqHeaders: req.headers as any });
      return reply.send({ repoId: repo.id, owner: parsed.data.owner, name: parsed.data.name, visibility: repo.visibility, defaultBranch: repo.defaultBranch });
    }
  );

  app.get<{ Params: { owner: string; name: string }; Querystring: { limit?: string; cursor?: string } }>(
    '/by-name/:owner/:name/branches',
    async (req, reply) => {
      const parsed = ownerNameParams.safeParse(req.params);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });

      const q = limitQuery.safeParse(req.query);
      if (!q.success) return reply.code(400).send({ error: 'invalid_request' });

      const repoId = await resolveRepoIdFromByName(opts.gitProjectRoot, parsed.data.owner, parsed.data.name);
      if (!repoId) return reply.code(404).send({ error: 'not_found' });

      const repo = await authorizeReadOrThrow(app, { authBaseUrl: opts.authBaseUrl, internalApiKey: opts.internalApiKey, repoId, reqHeaders: req.headers as any });
      const gitDir = repoBarePath(opts.gitProjectRoot, repoId);
      const all = await listBranches({ gitDir });

      const limit = q.data.limit ?? 50;
      const cursor = (q.data.cursor ?? '').trim();

      let startIdx = 0;
      if (cursor) {
        const idx = all.findIndex((b) => b.name === cursor);
        startIdx = idx >= 0 ? idx + 1 : 0;
      }

      const page = all.slice(startIdx, startIdx + limit);
      const nextCursor = startIdx + limit < all.length ? page[page.length - 1]?.name ?? null : null;

      return reply.send({
        repoId,
        owner: parsed.data.owner,
        name: parsed.data.name,
        visibility: repo.visibility,
        defaultBranch: repo.defaultBranch,
        branches: page,
        nextCursor
      });
    }
  );

  app.get<{ Params: { owner: string; name: string }; Querystring: { limit?: string; cursor?: string } }>(
    '/by-name/:owner/:name/tags',
    async (req, reply) => {
      const parsed = ownerNameParams.safeParse(req.params);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });

      const q = limitQuery.safeParse(req.query);
      if (!q.success) return reply.code(400).send({ error: 'invalid_request' });

      const repoId = await resolveRepoIdFromByName(opts.gitProjectRoot, parsed.data.owner, parsed.data.name);
      if (!repoId) return reply.code(404).send({ error: 'not_found' });

      const repo = await authorizeReadOrThrow(app, { authBaseUrl: opts.authBaseUrl, internalApiKey: opts.internalApiKey, repoId, reqHeaders: req.headers as any });
      const gitDir = repoBarePath(opts.gitProjectRoot, repoId);
      const all = await listTags({ gitDir });

      const limit = q.data.limit ?? 50;
      const cursor = (q.data.cursor ?? '').trim();

      let startIdx = 0;
      if (cursor) {
        const idx = all.findIndex((t) => t.name === cursor);
        startIdx = idx >= 0 ? idx + 1 : 0;
      }

      const page = all.slice(startIdx, startIdx + limit);
      const nextCursor = startIdx + limit < all.length ? page[page.length - 1]?.name ?? null : null;

      return reply.send({
        repoId,
        owner: parsed.data.owner,
        name: parsed.data.name,
        visibility: repo.visibility,
        defaultBranch: repo.defaultBranch,
        tags: page,
        nextCursor
      });
    }
  );

  app.get<{ Params: { owner: string; name: string }; Querystring: { ref?: string; path?: string; limit?: string; cursor?: string } }>(
    '/by-name/:owner/:name/commits',
    async (req, reply) => {
      const parsed = ownerNameParams.safeParse(req.params);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });

      const q = limitQuery.safeParse(req.query);
      if (!q.success) return reply.code(400).send({ error: 'invalid_request' });

      const repoId = await resolveRepoIdFromByName(opts.gitProjectRoot, parsed.data.owner, parsed.data.name);
      if (!repoId) return reply.code(404).send({ error: 'not_found' });

      const repo = await authorizeReadOrThrow(app, { authBaseUrl: opts.authBaseUrl, internalApiKey: opts.internalApiKey, repoId, reqHeaders: req.headers as any });

      let ref = repo.defaultBranch;
      try {
        ref = validateRef(req.query.ref ?? repo.defaultBranch);
      } catch {
        return reply.code(400).send({ error: 'invalid_ref' });
      }

      const limit = q.data.limit ?? 50;
      const cursorRaw = (q.data.cursor ?? '').trim();
      const skip = cursorRaw ? Number(cursorRaw) : 0;
      const safeSkip = Number.isFinite(skip) ? Math.max(0, Math.min(skip, 500_000)) : 0;

      const normPath = normalizeGitPath(req.query.path);
      const gitDir = repoBarePath(opts.gitProjectRoot, repoId);
      const { commits, hasMore } = await listCommits({ gitDir, ref, path: normPath || undefined, limit, skip: safeSkip });
      const nextCursor = hasMore ? String(safeSkip + limit) : null;

      return reply.send({
        repoId,
        owner: parsed.data.owner,
        name: parsed.data.name,
        visibility: repo.visibility,
        defaultBranch: repo.defaultBranch,
        ref,
        path: normPath,
        commits,
        nextCursor
      });
    }
  );

  app.get<{ Params: { owner: string; name: string }; Querystring: { oid?: string } }>(
    '/by-name/:owner/:name/commit',
    async (req, reply) => {
      const parsed = ownerNameParams.safeParse(req.params);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });

      const oid = String(req.query.oid ?? '').trim();
      if (!/^[0-9a-f]{7,40}$/i.test(oid)) return reply.code(400).send({ error: 'invalid_oid' });

      const repoId = await resolveRepoIdFromByName(opts.gitProjectRoot, parsed.data.owner, parsed.data.name);
      if (!repoId) return reply.code(404).send({ error: 'not_found' });

      const repo = await authorizeReadOrThrow(app, { authBaseUrl: opts.authBaseUrl, internalApiKey: opts.internalApiKey, repoId, reqHeaders: req.headers as any });

      const gitDir = repoBarePath(opts.gitProjectRoot, repoId);
      const commit = await readCommitDetail({ gitDir, oid });

      return reply.send({
        repoId,
        owner: parsed.data.owner,
        name: parsed.data.name,
        visibility: repo.visibility,
        defaultBranch: repo.defaultBranch,
        commit
      });
    }
  );

  app.get<{ Params: { owner: string; name: string }; Querystring: { oid?: string } }>(
    '/by-name/:owner/:name/commit-diff',
    async (req, reply) => {
      const parsed = ownerNameParams.safeParse(req.params);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });

      const oid = String(req.query.oid ?? '').trim();
      if (!/^[0-9a-f]{7,40}$/i.test(oid)) return reply.code(400).send({ error: 'invalid_oid' });

      const repoId = await resolveRepoIdFromByName(opts.gitProjectRoot, parsed.data.owner, parsed.data.name);
      if (!repoId) return reply.code(404).send({ error: 'not_found' });

      const repo = await authorizeReadOrThrow(app, {
        authBaseUrl: opts.authBaseUrl,
        internalApiKey: opts.internalApiKey,
        repoId,
        reqHeaders: req.headers as any
      });

      const gitDir = repoBarePath(opts.gitProjectRoot, repoId);
      const { diff, truncated } = await readCommitDiff({ gitDir, oid });

      return reply.send({
        repoId,
        owner: parsed.data.owner,
        name: parsed.data.name,
        visibility: repo.visibility,
        defaultBranch: repo.defaultBranch,
        oid,
        truncated,
        diff
      });
    }
  );

  app.get<{ Params: { owner: string; name: string }; Querystring: { ref?: string; path?: string } }>(
    '/by-name/:owner/:name/tree',
    async (req, reply) => {
      const parsed = ownerNameParams.safeParse(req.params);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });

      const repoId = await resolveRepoIdFromByName(opts.gitProjectRoot, parsed.data.owner, parsed.data.name);
      if (!repoId) return reply.code(404).send({ error: 'not_found' });

      const repo = await authorizeReadOrThrow(app, { authBaseUrl: opts.authBaseUrl, internalApiKey: opts.internalApiKey, repoId, reqHeaders: req.headers as any });

      let ref = repo.defaultBranch;
      try {
        ref = validateRef(req.query.ref ?? repo.defaultBranch);
      } catch {
        return reply.code(400).send({ error: 'invalid_ref' });
      }
      const normPath = normalizeGitPath(req.query.path);

      const withLastCommitRaw = String((req.query as any).withLastCommit ?? '').trim().toLowerCase();
      const withLastCommit = withLastCommitRaw
        ? !(withLastCommitRaw === '0' || withLastCommitRaw === 'false' || withLastCommitRaw === 'no')
        : true;

      const gitDir = repoBarePath(opts.gitProjectRoot, repoId);
      const entries = await readTree({ gitDir, ref, path: normPath });

      if (!withLastCommit) {
        return reply.send({
          repoId,
          owner: parsed.data.owner,
          name: parsed.data.name,
          visibility: repo.visibility,
          defaultBranch: repo.defaultBranch,
          ref,
          path: normPath,
          entries
        });
      }

      const maxEnrich = 200;
      const slice = entries.slice(0, maxEnrich);
      const enrichedSlice = await mapLimit(slice, 6, async (e) => {
        const entryPath = normPath ? `${normPath.replace(/\/+$/, '')}/${e.name}` : e.name;
        const lastCommit = await lastCommitForPath({ gitDir, ref, path: entryPath });
        return { ...e, lastCommit };
      });

      const enriched = enrichedSlice.concat(entries.slice(maxEnrich).map((e) => ({ ...e, lastCommit: null })));
      return reply.send({
        repoId,
        owner: parsed.data.owner,
        name: parsed.data.name,
        visibility: repo.visibility,
        defaultBranch: repo.defaultBranch,
        ref,
        path: normPath,
        entries: enriched
      });
    }
  );

  app.get<{ Params: { owner: string; name: string }; Querystring: { ref?: string; path?: string } }>(
    '/by-name/:owner/:name/blob',
    async (req, reply) => {
      const parsed = ownerNameParams.safeParse(req.params);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });

      const rawPath = (req.query.path ?? '').trim();
      if (!rawPath) return reply.code(400).send({ error: 'path_required' });

      const repoId = await resolveRepoIdFromByName(opts.gitProjectRoot, parsed.data.owner, parsed.data.name);
      if (!repoId) return reply.code(404).send({ error: 'not_found' });

      const repo = await authorizeReadOrThrow(app, { authBaseUrl: opts.authBaseUrl, internalApiKey: opts.internalApiKey, repoId, reqHeaders: req.headers as any });

      let ref = repo.defaultBranch;
      try {
        ref = validateRef(req.query.ref ?? repo.defaultBranch);
      } catch {
        return reply.code(400).send({ error: 'invalid_ref' });
      }

      const filePath = normalizeGitPath(rawPath);
      if (!filePath) return reply.code(400).send({ error: 'invalid_path' });

      const gitDir = repoBarePath(opts.gitProjectRoot, repoId);

      const { oid, size } = await readBlobMeta({ gitDir, ref, path: filePath });

      const maxInlineBytes = 1_000_000;
      const inlineAllowed = size <= maxInlineBytes;

      let content: string | null = null;
      let truncated = false;
      let isBinary = false;

      if (inlineAllowed) {
        const buf = await readBlobText({ gitDir, oid, maxBytes: maxInlineBytes + 1024 });
        isBinary = looksBinary(buf);
        if (!isBinary) {
          content = buf.toString('utf8');
        }
      } else {
        truncated = true;
      }

      const rawUrl = `/by-name/${encodeURIComponent(parsed.data.owner)}/${encodeURIComponent(parsed.data.name)}/raw?ref=${encodeURIComponent(ref)}&path=${encodeURIComponent(filePath)}`;

      return reply.send({
        repoId,
        owner: parsed.data.owner,
        name: parsed.data.name,
        visibility: repo.visibility,
        defaultBranch: repo.defaultBranch,
        ref,
        path: filePath,
        oid,
        size,
        isBinary,
        truncated,
        content,
        rawUrl
      });
    }
  );

  app.get<{ Params: { owner: string; name: string }; Querystring: { ref?: string; path?: string } }>(
    '/by-name/:owner/:name/raw',
    async (req, reply) => {
      const parsed = ownerNameParams.safeParse(req.params);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });

      const rawPath = (req.query.path ?? '').trim();
      if (!rawPath) return reply.code(400).send({ error: 'path_required' });

      const repoId = await resolveRepoIdFromByName(opts.gitProjectRoot, parsed.data.owner, parsed.data.name);
      if (!repoId) return reply.code(404).send({ error: 'not_found' });

      const repo = await authorizeReadOrThrow(app, { authBaseUrl: opts.authBaseUrl, internalApiKey: opts.internalApiKey, repoId, reqHeaders: req.headers as any });

      let ref = repo.defaultBranch;
      try {
        ref = validateRef(req.query.ref ?? repo.defaultBranch);
      } catch {
        return reply.code(400).send({ error: 'invalid_ref' });
      }

      const filePath = normalizeGitPath(rawPath);
      if (!filePath) return reply.code(400).send({ error: 'invalid_path' });

      const gitDir = repoBarePath(opts.gitProjectRoot, repoId);
      const { oid } = await readBlobMeta({ gitDir, ref, path: filePath });

      reply.header('cache-control', 'no-store');
      reply.header('content-type', 'application/octet-stream');

      // Stream raw bytes.
      const { spawn } = await import('node:child_process');
      const child = spawn('git', ['--git-dir', gitDir, 'cat-file', '-p', oid], { stdio: ['ignore', 'pipe', 'pipe'] });

      child.stderr.on('data', (c: Buffer) => {
        req.log?.warn({ msg: c.toString('utf8') }, 'browse.raw.stderr');
      });

      req.raw.on('aborted', () => {
        child.kill('SIGKILL');
      });

      reply.hijack();
      child.stdout.pipe(reply.raw);
      child.stdout.on('end', () => reply.raw.end());
    }
  );
}
