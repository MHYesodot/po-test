import 'dotenv/config';

import crypto from 'node:crypto';
import { connect, StringCodec, type Subscription } from 'nats';
import { request } from 'undici';
import { z } from 'zod';
import pino from 'pino';

import { loadEnv } from './env.js';
import { getCorrelationIdFromLogContext, getLoggerOptions, runWithLogContext } from './logger.js';

const env = loadEnv(process.env);
const log = pino(getLoggerOptions(env.LOG_LEVEL));

function generateCorrelationId(): string {
  const uuid = crypto.randomUUID?.();
  if (uuid) return uuid;
  return `cid_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const repoCreatedEnvelopeSchema = z.object({
  type: z.string(),
  data: z.object({
    repo: z.object({
      id: z.string().min(1),
      ownerId: z.string().min(1).optional(),
      ownerHandle: z.string().min(1).optional(),
      name: z.string().min(1).optional()
    })
  })
});

const repoDeletedEnvelopeSchema = z.object({
  type: z.string(),
  data: z.object({
    repo: z.object({
      id: z.string().min(1),
      ownerId: z.string().min(1).optional(),
      ownerHandle: z.string().min(1).optional(),
      name: z.string().min(1).optional()
    })
  })
});

async function initRepo(
  storageBaseUrl: string,
  repo: { id: string; ownerId?: string; ownerHandle?: string; name?: string }
) {
  const url = new URL(`/repos/${encodeURIComponent(repo.id)}/init`, storageBaseUrl);

  const ownerHandle = (repo.ownerHandle ?? repo.ownerId)?.trim();

  const correlationId = getCorrelationIdFromLogContext();
  const resp = await request(url.toString(), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      ...(correlationId ? { 'x-correlation-id': correlationId } : {})
    },
    body: JSON.stringify({ ownerHandle, name: repo.name })
  });
  const text = await resp.body.text();

  if (resp.statusCode < 200 || resp.statusCode >= 300) {
    throw new Error(`storage init failed: ${resp.statusCode}: ${text}`);
  }

  return text;
}

async function purgeRepo(
  storageBaseUrl: string,
  repo: { id: string; ownerId?: string; ownerHandle?: string; name?: string }
) {
  const url = new URL(`/repos/${encodeURIComponent(repo.id)}/purge`, storageBaseUrl);

  const ownerHandle = (repo.ownerHandle ?? repo.ownerId)?.trim();

  const correlationId = getCorrelationIdFromLogContext();
  const resp = await request(url.toString(), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      ...(correlationId ? { 'x-correlation-id': correlationId } : {})
    },
    body: JSON.stringify({ ownerHandle, name: repo.name })
  });
  const text = await resp.body.text();

  if (resp.statusCode < 200 || resp.statusCode >= 300) {
    throw new Error(`storage purge failed: ${resp.statusCode}: ${text}`);
  }

  return text;
}

async function main() {
  await runWithLogContext({ correlation_id: generateCorrelationId() }, async () => {
    const nc = await connect({ servers: env.NATS_URL });
    log.info({ nats: env.NATS_URL }, 'provisioner connected');

    const sc = StringCodec();

    const createdSub: Subscription = nc.subscribe('repo.created');
    const deletedSub: Subscription = nc.subscribe('repo.deleted');

    async function handleCreated(raw: string) {
      return runWithLogContext({ correlation_id: generateCorrelationId() }, async () => {
        const parsed = (() => {
          try {
            return repoCreatedEnvelopeSchema.safeParse(JSON.parse(raw));
          } catch {
            return { success: false as const, error: new Error('invalid json') };
          }
        })();

        if (!parsed.success) {
          log.warn({ raw }, 'skipping invalid repo.created event');
          return;
        }

        const repo = parsed.data.data.repo;
        const repoId = repo.id;

        if (!env.ENABLE_REPO_INIT) {
          log.info({ repoId }, 'repo init disabled; ignoring');
          return;
        }

        try {
          await initRepo(env.STORAGE_BASE_URL, repo);
          log.info({ repoId }, 'repo initialized in storage');
        } catch (err) {
          log.error({ repoId, err }, 'failed to initialize repo');
        }
      });
    }

    async function handleDeleted(raw: string) {
      return runWithLogContext({ correlation_id: generateCorrelationId() }, async () => {
        const parsed = (() => {
          try {
            return repoDeletedEnvelopeSchema.safeParse(JSON.parse(raw));
          } catch {
            return { success: false as const, error: new Error('invalid json') };
          }
        })();

        if (!parsed.success) {
          log.warn({ raw }, 'skipping invalid repo.deleted event');
          return;
        }

        const repo = parsed.data.data.repo;
        const repoId = repo.id;

        if (!env.ENABLE_REPO_PURGE) {
          log.info({ repoId }, 'repo purge disabled; ignoring');
          return;
        }

        try {
          await purgeRepo(env.STORAGE_BASE_URL, repo);
          log.info({ repoId }, 'repo purged from storage');
        } catch (err) {
          log.error({ repoId, err }, 'failed to purge repo');
        }
      });
    }

    await Promise.all([
      (async () => {
        for await (const msg of createdSub) await handleCreated(sc.decode(msg.data));
      })(),
      (async () => {
        for await (const msg of deletedSub) await handleDeleted(sc.decode(msg.data));
      })()
    ]);
  });
}

await main();
