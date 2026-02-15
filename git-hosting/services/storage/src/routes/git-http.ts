import type { FastifyInstance } from 'fastify';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { spawn } from 'node:child_process';
import { repoBarePath, pathExists, repoByNamePath, resolveRepoIdFromByName } from '../git.js';
import { request } from 'undici';
import { getOrCreateCorrelationId } from '@po/kernel';

async function ensureGitHttpServicesEnabled(repoPath: string): Promise<void> {
  // Git disables push over HTTP by default unless http.receivepack is enabled.
  // Some repos may have been created before we started enforcing these settings,
  // so we "self-heal" on every request.
  const configs: Array<[string, string]> = [
    ['http.receivepack', 'true'],
    ['http.uploadpack', 'true']
  ];

  for (const [key, value] of configs) {
    await new Promise<void>((resolve) => {
      const child = spawn('git', ['--git-dir', repoPath, 'config', key, value], {
        stdio: ['ignore', 'ignore', 'ignore']
      });
      child.on('error', () => resolve());
      child.on('close', () => resolve());
    });
  }
}

const repoIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9_-]+$/, 'invalid repoId');

const ownerHandleSchema = z.string().min(1).max(100).regex(/^[a-zA-Z0-9._-]+$/, 'invalid owner');
const repoNameSchema = z.string().min(1).max(200).regex(/^[a-zA-Z0-9._-]+$/, 'invalid repo name');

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
      // git commonly uses: username:anything, password:token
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

async function authorizeOrThrow(opts: {
  authBaseUrl: string;
  internalApiKey?: string;
  token?: string;
  repoId: string;
  action: 'repo.read' | 'repo.write';
  internalUserId?: string;
  reqHeaders?: Record<string, any>;
  forwardedFor?: string;
  realIp?: string;
  cfConnectingIp?: string;
}) {
  if (opts.internalUserId) {
    if (!opts.internalApiKey) {
      throw Object.assign(new Error('missing_internal_api_key'), { statusCode: 502 });
    }

    const correlationId = getOrCreateCorrelationId((opts.reqHeaders ?? {}) as any);

    const url = new URL('/pdp/decide', opts.authBaseUrl);
    const resp = await request(url.toString(), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'x-internal-api-key': opts.internalApiKey,
        'x-correlation-id': correlationId,
        ...(opts.forwardedFor ? { 'x-forwarded-for': opts.forwardedFor } : {}),
        ...(opts.realIp ? { 'x-real-ip': opts.realIp } : {}),
        ...(opts.cfConnectingIp ? { 'cf-connecting-ip': opts.cfConnectingIp } : {})
      },
      body: JSON.stringify({
        principal_id: opts.internalUserId,
        action: opts.action,
        // Placeholders until org/workspace mapping is defined.
        org_id: 'local',
        workspace_id: opts.repoId,
        artifact_ref: { type: 'repo', id: opts.repoId },
        correlation_id: correlationId,
        causation_id: correlationId
      })
    });

    if (resp.statusCode === 401) {
      throw Object.assign(new Error('unauthorized'), { statusCode: 502 });
    }

    if (resp.statusCode < 200 || resp.statusCode >= 300) {
      const text = await resp.body.text();
      throw Object.assign(new Error(`auth_error:${resp.statusCode}:${text}`), { statusCode: 502 });
    }

    const body = (await resp.body.json()) as { allowed?: boolean; reason?: string };
    if (!body.allowed) {
      const reason = body.reason || 'forbidden';
      const statusCode = reason === 'deleted' ? 404 : 403;
      throw Object.assign(new Error(reason), { statusCode });
    }
    return;
  }

  if (!opts.token) {
    throw Object.assign(new Error('missing_token'), { statusCode: 401 });
  }

  const url = new URL('/authorize', opts.authBaseUrl);
  const resp = await request(url.toString(), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      ...(opts.forwardedFor ? { 'x-forwarded-for': opts.forwardedFor } : {}),
      ...(opts.realIp ? { 'x-real-ip': opts.realIp } : {}),
      ...(opts.cfConnectingIp ? { 'cf-connecting-ip': opts.cfConnectingIp } : {})
    },
    body: JSON.stringify({
      accessToken: opts.token,
      repoId: opts.repoId,
      action: opts.action
    })
  });

  if (resp.statusCode === 401) {
    throw Object.assign(new Error('invalid_token'), { statusCode: 401 });
  }

  if (resp.statusCode < 200 || resp.statusCode >= 300) {
    const text = await resp.body.text();
    throw Object.assign(new Error(`auth_error:${resp.statusCode}:${text}`), { statusCode: 502 });
  }

  const body = (await resp.body.json()) as { allow?: boolean; reason?: string };
  if (!body.allow) {
    const reason = body.reason || 'forbidden';
    const statusCode = reason === 'deleted' ? 404 : 403;
    throw Object.assign(new Error(reason), { statusCode });
  }
}

function parseCgiHeaders(headerBlock: string): { statusCode: number; headers: Record<string, string> } {
  const headers: Record<string, string> = {};
  let statusCode = 200;

  const lines = headerBlock.split(/\r?\n/).filter(Boolean);
  for (const line of lines) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    const value = line.slice(idx + 1).trim();

    if (key.toLowerCase() === 'status') {
      const match = value.match(/^(\d{3})/);
      if (match) statusCode = Number(match[1]);
      continue;
    }

    headers[key] = value;
  }

  return { statusCode, headers };
}

function findHeaderSeparatorIndex(buffer: Buffer): { index: number; sepLength: number } | null {
  const crlf = Buffer.from('\r\n\r\n');
  const lf = Buffer.from('\n\n');

  const crlfIndex = buffer.indexOf(crlf);
  if (crlfIndex >= 0) return { index: crlfIndex, sepLength: crlf.length };

  const lfIndex = buffer.indexOf(lf);
  if (lfIndex >= 0) return { index: lfIndex, sepLength: lf.length };

  return null;
}

function forwardRequestBodyToGitBackend(req: FastifyRequest, child: ReturnType<typeof spawn>) {
  // With Fastify content-type parsers enabled for Git Smart HTTP,
  // POST bodies are consumed and exposed on req.body (Buffer).
  // In that case, piping req.raw will send an empty body and can stall git-http-backend.
  if (!child.stdin) return;

  const body: unknown = (req as any).body;
  if (Buffer.isBuffer(body)) {
    child.stdin.end(body);
    return;
  }
  if (typeof body === 'string') {
    child.stdin.end(body);
    return;
  }

  // Fallback: stream raw request.
  req.raw.pipe(child.stdin);
}

export async function registerGitHttpRoutes(
  app: FastifyInstance,
  opts: {
    gitProjectRoot: string;
    publicBaseUrl: string;
    authBaseUrl: string;
    internalApiKey: string;
    requireAuth: boolean;
    allowPush: boolean;
    rateLimit: { readMax: number; writeMax: number; missingAuthMax: number; timeWindow: number } | null;
  }
) {
  function isReceivePackRequest(req: FastifyRequest): boolean {
    const rawUrl = req.raw.url ?? '';
    const url = new URL(rawUrl, 'http://localhost');
    if (url.searchParams.get('service') === 'git-receive-pack') return true;
    // Match common endpoints used by git for pushes
    return rawUrl.endsWith('/git-receive-pack') || rawUrl.includes('/git-receive-pack?');
  }

  async function handlerByRepoId(
    req: FastifyRequest<{ Params: { repoId: string; '*': string } }>,
    reply: FastifyReply
  ) {
    const repoIdParsed = repoIdSchema.safeParse(req.params.repoId);
    if (!repoIdParsed.success) return reply.code(400).send({ error: 'invalid_request' });

    const repoId = repoIdParsed.data;
    const repoPath = repoBarePath(opts.gitProjectRoot, repoId);
    if (!(await pathExists(repoPath))) {
      return reply.code(404).send({ error: 'repo_not_found' });
    }

    const url = new URL(req.raw.url ?? '', 'http://localhost');
    const star = (req.params as any)['*'];
    const restPath = typeof star === 'string' && star.length > 0 ? `/${star}` : '';

    // Map /git/<repoId>/... to PATH_INFO=/ <repoId>.git /...
    const pathInfo = `/${repoId}.git${restPath}`;

    const wantsReceivePack =
      url.searchParams.get('service') === 'git-receive-pack' ||
      restPath.endsWith('/git-receive-pack') ||
      restPath === '/git-receive-pack';

    const action: 'repo.read' | 'repo.write' = wantsReceivePack ? 'repo.write' : 'repo.read';

    if (!opts.allowPush && wantsReceivePack) {
      return reply.code(403).send({ error: 'push_disabled' });
    }

    if (opts.requireAuth) {
      let internalUserId =
        typeof req.headers['x-internal-user-id'] === 'string' ? req.headers['x-internal-user-id'].trim() : '';

      if (internalUserId) {
        const expectedInternalKey = (opts.internalApiKey ?? '').trim();
        const providedInternalKey =
          typeof req.headers['x-internal-api-key'] === 'string' ? req.headers['x-internal-api-key'].trim() : '';

        // Only honor internal actor headers when the request proves it is internal.
        if (!expectedInternalKey || providedInternalKey !== expectedInternalKey) {
          req.log?.warn({ hasInternalUserId: true }, 'git-http.internal-actor.untrusted');
          internalUserId = '';
        }
      }

      const token = internalUserId ? undefined : (extractAccessToken(req.headers['authorization']) ?? undefined);
      if (!internalUserId && !token) {
        reply.header('www-authenticate', 'Basic realm="Codeza Git"');
        return reply.code(401).send({ error: 'missing_token' });
      }

      try {
        await authorizeOrThrow({
          authBaseUrl: opts.authBaseUrl,
          internalApiKey: opts.internalApiKey,
          token,
          repoId,
          action,
          internalUserId: internalUserId || undefined,
          reqHeaders: req.headers as any,
          forwardedFor: typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'] : undefined,
          realIp: typeof req.headers['x-real-ip'] === 'string' ? req.headers['x-real-ip'] : undefined,
          cfConnectingIp: typeof req.headers['cf-connecting-ip'] === 'string' ? req.headers['cf-connecting-ip'] : undefined
        });
      } catch (err: any) {
        const status = typeof err?.statusCode === 'number' ? err.statusCode : 502;
        req.log?.info(
          { repoId, action, status, restPath, service: url.searchParams.get('service') ?? null, msg: err?.message ?? null },
          'git-http.authorize.failed'
        );
        if (status === 401) reply.header('www-authenticate', 'Basic realm="Codeza Git"');
        return reply.code(status).send({ error: err?.message ?? 'auth_failed' });
      }
    }

    // Ensure Smart HTTP supports clones + pushes for older repos.
    await ensureGitHttpServicesEnabled(repoPath);

    // Hijack the reply; we will write to raw socket.
    reply.hijack();

    const env: Record<string, string> = {
      ...process.env,
      GIT_PROJECT_ROOT: opts.gitProjectRoot,
      GIT_HTTP_EXPORT_ALL: '1',
      REQUEST_METHOD: String(req.raw.method ?? ''),
      QUERY_STRING: url.searchParams.toString(),
      CONTENT_TYPE: String(req.headers['content-type'] ?? ''),
      CONTENT_LENGTH: String(req.headers['content-length'] ?? ''),
      PATH_INFO: pathInfo,
      SCRIPT_NAME: '/git',
      REMOTE_ADDR: req.ip ?? '',
      SERVER_PROTOCOL: 'HTTP/1.1'
    };

    const child = spawn('git', ['http-backend'], {
      env,
      stdio: ['pipe', 'pipe', 'pipe']
    });

    child.stderr.on('data', (chunk: Buffer) => {
      req.log?.warn({ msg: chunk.toString('utf8') }, 'git-http-backend');
    });

    req.raw.on('aborted', () => {
      child.kill('SIGKILL');
    });

    // Forward request body to git-http-backend.
    forwardRequestBodyToGitBackend(req, child);

    let headerBuffer = Buffer.alloc(0);
    let headersSent = false;

    const sendHeadersIfReady = (chunk: Buffer) => {
      headerBuffer = Buffer.concat([headerBuffer, chunk]);

      const sep = findHeaderSeparatorIndex(headerBuffer);
      if (!sep) return;

      const headerText = headerBuffer.subarray(0, sep.index).toString('utf8');
      const rest = headerBuffer.subarray(sep.index + sep.sepLength);

      const { statusCode, headers } = parseCgiHeaders(headerText);

      // Write headers to response
      reply.raw.writeHead(statusCode, {
        ...headers,
        // safer defaults
        'Cache-Control': 'no-store'
      });
      headersSent = true;

      if (rest.length > 0) {
        reply.raw.write(rest);
      }

      headerBuffer = Buffer.alloc(0);
    };

    child.stdout.on('data', (chunk: Buffer) => {
      if (!headersSent) {
        sendHeadersIfReady(chunk);
        if (!headersSent) return;
        return;
      }
      reply.raw.write(chunk);
    });

    child.stdout.on('end', () => {
      if (!headersSent) {
        reply.raw.writeHead(502, { 'content-type': 'application/json' });
        reply.raw.end(JSON.stringify({ error: 'git_backend_no_response' }));
        return;
      }
      reply.raw.end();
    });

    child.on('close', (code: number | null) => {
      if (!headersSent) {
        reply.raw.writeHead(502, { 'content-type': 'application/json' });
        reply.raw.end(JSON.stringify({ error: 'git_backend_closed', code }));
      }
    });

    child.on('error', (err: Error) => {
      if (!headersSent) {
        reply.raw.writeHead(502, { 'content-type': 'application/json' });
        reply.raw.end(JSON.stringify({ error: 'git_backend_error', message: err.message }));
      }
    });
  }

  async function handlerByOwnerName(
    req: FastifyRequest<{ Params: { owner: string; name: string; '*': string } }>,
    reply: FastifyReply
  ) {
    const ownerParsed = ownerHandleSchema.safeParse(req.params.owner);
    const nameParsed = repoNameSchema.safeParse(req.params.name);
    if (!ownerParsed.success || !nameParsed.success) {
      return reply.code(400).send({ error: 'invalid_request' });
    }

    const owner = ownerParsed.data;
    const repoName = nameParsed.data;
    const repoPath = repoByNamePath(opts.gitProjectRoot, owner, repoName);
    if (!(await pathExists(repoPath))) {
      return reply.code(404).send({ error: 'repo_not_found' });
    }

    const repoId = await resolveRepoIdFromByName(opts.gitProjectRoot, owner, repoName);
    if (!repoId) {
      return reply.code(500).send({ error: 'repo_mapping_missing' });
    }

    // Ensure Smart HTTP supports clones + pushes for older repos.
    await ensureGitHttpServicesEnabled(repoBarePath(opts.gitProjectRoot, repoId));

    const url = new URL(req.raw.url ?? '', 'http://localhost');
    const star = (req.params as any)['*'];
    const restPath = typeof star === 'string' && star.length > 0 ? `/${star}` : '';

    const pathInfo = `/${owner}/${repoName}.git${restPath}`;

    const wantsReceivePack =
      url.searchParams.get('service') === 'git-receive-pack' ||
      restPath.endsWith('/git-receive-pack') ||
      restPath === '/git-receive-pack';

    const action: 'repo.read' | 'repo.write' = wantsReceivePack ? 'repo.write' : 'repo.read';

    if (!opts.allowPush && wantsReceivePack) {
      return reply.code(403).send({ error: 'push_disabled' });
    }

    if (opts.requireAuth) {
      let internalUserId =
        typeof req.headers['x-internal-user-id'] === 'string' ? req.headers['x-internal-user-id'].trim() : '';

      if (internalUserId) {
        const expectedInternalKey = (opts.internalApiKey ?? '').trim();
        const providedInternalKey =
          typeof req.headers['x-internal-api-key'] === 'string' ? req.headers['x-internal-api-key'].trim() : '';

        if (!expectedInternalKey || providedInternalKey !== expectedInternalKey) {
          req.log?.warn({ hasInternalUserId: true }, 'git-http.internal-actor.untrusted');
          internalUserId = '';
        }
      }

      const token = internalUserId ? undefined : (extractAccessToken(req.headers['authorization']) ?? undefined);
      if (!internalUserId && !token) {
        reply.header('www-authenticate', 'Basic realm="Codeza Git"');
        return reply.code(401).send({ error: 'missing_token' });
      }
      try {
        await authorizeOrThrow({
          authBaseUrl: opts.authBaseUrl,
          internalApiKey: opts.internalApiKey,
          token,
          repoId,
          action,
          internalUserId: internalUserId || undefined,
          reqHeaders: req.headers as any,
          forwardedFor: typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'] : undefined,
          realIp: typeof req.headers['x-real-ip'] === 'string' ? req.headers['x-real-ip'] : undefined,
          cfConnectingIp: typeof req.headers['cf-connecting-ip'] === 'string' ? req.headers['cf-connecting-ip'] : undefined
        });
      } catch (err: any) {
        const status = typeof err?.statusCode === 'number' ? err.statusCode : 502;
        if (status === 401) reply.header('www-authenticate', 'Basic realm="Codeza Git"');
        return reply.code(status).send({ error: err?.message ?? 'auth_failed' });
      }
    }

    // Hijack the reply; we will write to raw socket.
    reply.hijack();

    const env: Record<string, string> = {
      ...process.env,
      GIT_PROJECT_ROOT: opts.gitProjectRoot,
      GIT_HTTP_EXPORT_ALL: '1',
      REQUEST_METHOD: String(req.raw.method ?? ''),
      QUERY_STRING: url.searchParams.toString(),
      CONTENT_TYPE: String(req.headers['content-type'] ?? ''),
      CONTENT_LENGTH: String(req.headers['content-length'] ?? ''),
      PATH_INFO: pathInfo,
      SCRIPT_NAME: '/git',
      REMOTE_ADDR: req.ip ?? '',
      SERVER_PROTOCOL: 'HTTP/1.1'
    };

    const child = spawn('git', ['http-backend'], {
      env,
      stdio: ['pipe', 'pipe', 'pipe']
    });

    child.stderr.on('data', (chunk: Buffer) => {
      req.log?.warn({ msg: chunk.toString('utf8') }, 'git-http-backend');
    });

    req.raw.on('aborted', () => {
      child.kill('SIGKILL');
    });

    forwardRequestBodyToGitBackend(req, child);

    let headerBuffer = Buffer.alloc(0);
    let headersSent = false;

    const sendHeadersIfReady = (chunk: Buffer) => {
      headerBuffer = Buffer.concat([headerBuffer, chunk]);

      const sep = findHeaderSeparatorIndex(headerBuffer);
      if (!sep) return;

      const headerText = headerBuffer.subarray(0, sep.index).toString('utf8');
      const rest = headerBuffer.subarray(sep.index + sep.sepLength);

      const { statusCode, headers } = parseCgiHeaders(headerText);

      reply.raw.writeHead(statusCode, {
        ...headers,
        'Cache-Control': 'no-store'
      });
      headersSent = true;

      if (rest.length > 0) {
        reply.raw.write(rest);
      }

      headerBuffer = Buffer.alloc(0);
    };

    child.stdout.on('data', (chunk: Buffer) => {
      if (!headersSent) {
        sendHeadersIfReady(chunk);
        if (!headersSent) return;
        return;
      }
      reply.raw.write(chunk);
    });

    child.stdout.on('end', () => {
      if (!headersSent) {
        reply.raw.writeHead(502, { 'content-type': 'application/json' });
        reply.raw.end(JSON.stringify({ error: 'git_backend_no_response' }));
        return;
      }
      reply.raw.end();
    });

    child.on('close', (code: number | null) => {
      if (!headersSent) {
        reply.raw.writeHead(502, { 'content-type': 'application/json' });
        reply.raw.end(JSON.stringify({ error: 'git_backend_closed', code }));
      }
    });

    child.on('error', (err: Error) => {
      if (!headersSent) {
        reply.raw.writeHead(502, { 'content-type': 'application/json' });
        reply.raw.end(JSON.stringify({ error: 'git_backend_error', message: err.message }));
      }
    });
  }

  // Git Smart HTTP endpoints
  const gitRouteOpts =
    opts.rateLimit
      ? {
          config: {
            rateLimit: {
              timeWindow: opts.rateLimit.timeWindow,
              max: (req: FastifyRequest) => {
                const hasAuth = typeof req.headers['authorization'] === 'string' && req.headers['authorization'].trim().length > 0;
                if (!hasAuth) return opts.rateLimit!.missingAuthMax;
                return isReceivePackRequest(req) ? opts.rateLimit!.writeMax : opts.rateLimit!.readMax;
              }
            }
          }
        }
      : undefined;

  app.all('/git/:owner/:name.git', gitRouteOpts as any, handlerByOwnerName);
  app.all('/git/:owner/:name.git/*', gitRouteOpts as any, handlerByOwnerName);

  app.all('/git/:repoId', gitRouteOpts as any, handlerByRepoId);
  app.all('/git/:repoId/*', gitRouteOpts as any, handlerByRepoId);

  // Convenience endpoint for humans
  app.get('/git', async () => {
    return { ok: true, hint: `Use: git clone ${opts.publicBaseUrl}/git/<owner>/<repo>.git` };
  });
}
