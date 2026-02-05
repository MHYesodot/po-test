import "dotenv/config";

import { createPrisma } from "../db.js";
import { readdir, lstat, readlink, readFile } from "node:fs/promises";
import path from "node:path";
import { Pool } from "pg";

type AuditRow = {
  repoId: string | null;
  action: "REPO_CREATED" | "REPO_UPDATED" | "REPO_DELETED" | string;
  meta: unknown;
  createdAt: Date;
};

type RecoveredRepo = {
  id: string;
  ownerType: "USER" | "ORG";
  ownerId: string;
  ownerHandle: string | null;
  name: string;
  visibility: "PUBLIC" | "INTERNAL" | "PRIVATE";
  defaultBranch: string;
  archivedAt: Date | null;
  deletedAt: Date | null;
  primaryRegion: string;
  shardKey: string;
};

function asObject(v: unknown): Record<string, any> | null {
  return v && typeof v === "object" ? (v as Record<string, any>) : null;
}

function parseDateMaybe(v: unknown): Date | null {
  if (typeof v !== "string") return null;
  const d = new Date(v);
  return Number.isFinite(d.getTime()) ? d : null;
}

function normalizeVisibility(v: unknown): RecoveredRepo["visibility"] | null {
  if (v === "PUBLIC" || v === "INTERNAL" || v === "PRIVATE") return v;
  return null;
}

function normalizeOwnerType(v: unknown): RecoveredRepo["ownerType"] | null {
  if (v === "USER" || v === "ORG") return v;
  return null;
}

function safeString(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s ? s : null;
}

function applyEvent(current: Partial<RecoveredRepo>, row: AuditRow): Partial<RecoveredRepo> {
  const meta = asObject(row.meta);

  if (row.action === "REPO_UPDATED") {
    const after = asObject(meta?.after);
    if (after) {
      const ownerType = normalizeOwnerType(after.ownerType);
      const ownerId = safeString(after.ownerId);
      const ownerHandle = typeof after.ownerHandle === "string" ? after.ownerHandle : after.ownerHandle === null ? null : undefined;
      const name = safeString(after.name);
      const visibility = normalizeVisibility(after.visibility);
      const defaultBranch = safeString(after.defaultBranch);
      const archivedAt = parseDateMaybe(after.archivedAt);

      return {
        ...current,
        ...(ownerType ? { ownerType } : {}),
        ...(ownerId ? { ownerId } : {}),
        ...(ownerHandle !== undefined ? { ownerHandle } : {}),
        ...(name ? { name } : {}),
        ...(visibility ? { visibility } : {}),
        ...(defaultBranch ? { defaultBranch } : {}),
        ...(archivedAt !== null ? { archivedAt } : {}),
      };
    }

    return current;
  }

  if (row.action === "REPO_CREATED") {
    const ownerType = normalizeOwnerType(meta?.ownerType);
    const ownerId = safeString(meta?.ownerId);
    const ownerHandle = typeof meta?.ownerHandle === "string" ? meta.ownerHandle : meta?.ownerHandle === null ? null : null;
    const name = safeString(meta?.name);
    const visibility = normalizeVisibility(meta?.visibility) ?? "PRIVATE";
    const archivedAt = parseDateMaybe(meta?.archivedAt);

    return {
      ...current,
      ...(ownerType ? { ownerType } : {}),
      ...(ownerId ? { ownerId } : {}),
      ownerHandle,
      ...(name ? { name } : {}),
      ...(visibility ? { visibility } : {}),
      ...(archivedAt ? { archivedAt } : {}),
    };
  }

  if (row.action === "REPO_DELETED") {
    const deletedAt = parseDateMaybe(meta?.deletedAt);
    return {
      ...current,
      deletedAt: deletedAt ?? current.deletedAt ?? new Date(row.createdAt),
    };
  }

  return current;
}

async function inferDefaultBranchFromHead(gitProjectRoot: string, repoId: string): Promise<string | null> {
  const headPath = path.join(gitProjectRoot, "by-id", `${repoId}.git`, "HEAD");
  try {
    const head = await readFile(headPath, "utf8");
    const match = head.match(/ref:\s*refs\/heads\/([^\s]+)/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

async function resolveAppUserIdByUsername(appPool: Pool, username: string): Promise<string | null> {
  try {
    const res = await appPool.query('SELECT "id" FROM "User" WHERE "username" = $1 LIMIT 1', [username]);
    const id = res.rows?.[0]?.id;
    return typeof id === "string" && id.trim() ? id : null;
  } catch {
    return null;
  }
}

async function resolveAppUserByUsernameOrId(
  appPool: Pool,
  ownerSegment: string,
): Promise<{ id: string; username: string } | null> {
  const trimmed = ownerSegment.trim();
  if (!trimmed) return null;

  try {
    const byUsername = await appPool.query('SELECT "id", "username" FROM "User" WHERE "username" = $1 LIMIT 1', [trimmed]);
    const rowU = byUsername.rows?.[0];
    if (rowU?.id && rowU?.username) return { id: String(rowU.id), username: String(rowU.username) };
  } catch {
    // ignore
  }

  try {
    const byId = await appPool.query('SELECT "id", "username" FROM "User" WHERE "id" = $1 LIMIT 1', [trimmed]);
    const rowI = byId.rows?.[0];
    if (rowI?.id && rowI?.username) return { id: String(rowI.id), username: String(rowI.username) };
  } catch {
    // ignore
  }

  return null;
}

async function scanStorageByName(gitProjectRoot: string): Promise<{
  repoIdToSlug: Map<string, { owner: string; name: string }>;
  slugToRepoId: Map<string, string>;
}> {
  const repoIdToSlug = new Map<string, { owner: string; name: string }>();
  const slugToRepoId = new Map<string, string>();

  let entries: Array<{ name: string; isDirectory(): boolean }> = [];
  try {
    entries = (await readdir(gitProjectRoot, { withFileTypes: true })) as any;
  } catch {
    return { repoIdToSlug, slugToRepoId };
  }

  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const owner = ent.name;
    if (owner === "by-id" || owner === "tmp") continue;

    const ownerDir = path.join(gitProjectRoot, owner);
    let repoEntries: Array<{ name: string; isSymbolicLink(): boolean }> = [];
    try {
      repoEntries = (await readdir(ownerDir, { withFileTypes: true })) as any;
    } catch {
      continue;
    }

    for (const re of repoEntries) {
      if (!re.name.endsWith(".git")) continue;
      const linkPath = path.join(ownerDir, re.name);
      try {
        const st = await lstat(linkPath);
        if (!st.isSymbolicLink()) continue;
        const target = await readlink(linkPath);
        const base = path.basename(target);
        const match = base.match(/^([a-zA-Z0-9_-]+)\.git$/);
        if (!match) continue;
        const repoId = match[1];
        const name = re.name.slice(0, -".git".length);
        repoIdToSlug.set(repoId, { owner, name });
        slugToRepoId.set(`${owner}/${name}`, repoId);
      } catch {
        // ignore
      }
    }
  }

  return { repoIdToSlug, slugToRepoId };
}

async function main() {
  const prisma = createPrisma();

  const gitProjectRoot = process.env.GIT_PROJECT_ROOT ?? "/tmp/gh-storage/repos";
  const defaultPrimaryRegion = process.env.GH_DEFAULT_PRIMARY_REGION ?? "local";
  const defaultShardKey = process.env.GH_DEFAULT_SHARD_KEY ?? "shard-0";

  const appDatabaseUrl =
    (process.env.APP_DATABASE_URL ?? "").trim() || (process.env.PORTFOLIO_DATABASE_URL ?? "").trim() || null;

  const auditRows = (await prisma.$queryRaw`
    SELECT "repoId", "action", "meta", "createdAt"
    FROM "auth"."AuditEvent"
    WHERE "repoId" IS NOT NULL
      AND "action" IN ('REPO_CREATED','REPO_UPDATED','REPO_DELETED')
    ORDER BY "createdAt" ASC
  `) as AuditRow[];

  const byRepoId = new Map<string, AuditRow[]>();
  for (const row of auditRows) {
    if (!row.repoId) continue;
    const id = String(row.repoId);
    const arr = byRepoId.get(id) ?? [];
    arr.push(row);
    byRepoId.set(id, arr);
  }

  const { repoIdToSlug, slugToRepoId } = await scanStorageByName(gitProjectRoot);

  const shouldWipe = (process.env.WIPE_METADATA ?? "").trim() === "1";
  if (shouldWipe) {
    await prisma.repo.deleteMany({});
  }

  let recoveredCount = 0;
  let skippedCount = 0;
  let recoveredDiskOnlyCount = 0;
  const diskOnlyRecoveredRepoIds: string[] = [];
  const diskOnlyUnresolvedOwners: Array<{ repoId: string; owner: string; name: string }> = [];

  // Prefer restoring repos that actually exist in the current by-name mapping.
  const repoIdsToRestore = new Set<string>();
  for (const repoId of repoIdToSlug.keys()) repoIdsToRestore.add(repoId);

  for (const [repoId, events] of byRepoId) {
    if (!repoIdsToRestore.has(repoId)) continue;

    let state: Partial<RecoveredRepo> = {
      id: repoId,
      defaultBranch: "main",
      archivedAt: null,
      deletedAt: null,
      primaryRegion: defaultPrimaryRegion,
      shardKey: defaultShardKey,
    };

    for (const e of events) state = applyEvent(state, e);

    const ownerType = state.ownerType;
    const ownerId = state.ownerId;
    const name = state.name;
    const visibility = state.visibility;

    if (!ownerType || !ownerId || !name || !visibility) {
      skippedCount++;
      continue;
    }

    const hint = repoIdToSlug.get(repoId);
    const ownerHandle = state.ownerHandle ?? hint?.owner ?? null;

    // Ensure we don't accidentally restore historical repos under a slug that currently points elsewhere.
    if (hint?.owner && hint?.name) {
      const slugKey = `${hint.owner}/${hint.name}`;
      const mappedRepoId = slugToRepoId.get(slugKey);
      if (mappedRepoId && mappedRepoId !== repoId) {
        skippedCount++;
        continue;
      }
    }

    await prisma.repo.upsert({
      where: { id: repoId },
      create: {
        id: repoId,
        ownerType,
        ownerId,
        ownerHandle,
        name,
        visibility,
        defaultBranch: state.defaultBranch ?? "main",
        primaryRegion: state.primaryRegion ?? defaultPrimaryRegion,
        shardKey: state.shardKey ?? defaultShardKey,
        archivedAt: state.archivedAt ?? null,
        deletedAt: state.deletedAt ?? null,
      } as any,
      update: {
        ownerType,
        ownerId,
        ownerHandle,
        name,
        visibility,
        defaultBranch: state.defaultBranch ?? "main",
        archivedAt: state.archivedAt ?? null,
        deletedAt: state.deletedAt ?? null,
      } as any,
    });

    recoveredCount++;
  }

  // Warn about repos on disk that never appeared in audit logs.
  const missingFromAudit: string[] = [];
  for (const repoId of repoIdToSlug.keys()) {
    if (!byRepoId.has(repoId)) missingFromAudit.push(repoId);
  }

  // Best-effort recovery for "disk-only" repos: use current by-name symlink owner/name,
  // and map owner segment -> app user via APP_DATABASE_URL.
  // Note: historically the storage "owner" directory might be either username OR userId.
  if (missingFromAudit.length > 0 && appDatabaseUrl) {
    const appPool = new Pool({ connectionString: appDatabaseUrl });
    try {
      for (const repoId of missingFromAudit) {
        const hint = repoIdToSlug.get(repoId);
        if (!hint) continue;

        const ownerSegment = hint.owner;
        const repoName = hint.name;

        const owner = await resolveAppUserByUsernameOrId(appPool, ownerSegment);
        if (!owner) {
          diskOnlyUnresolvedOwners.push({ repoId, owner: ownerSegment, name: repoName });
          continue;
        }

        const inferredDefaultBranch = (await inferDefaultBranchFromHead(gitProjectRoot, repoId)) ?? "main";

        try {
          await prisma.repo.upsert({
            where: { id: repoId },
            create: {
              id: repoId,
              ownerType: "USER",
              ownerId: owner.id,
              ownerHandle: owner.username,
              name: repoName,
              visibility: "PRIVATE",
              defaultBranch: inferredDefaultBranch,
              primaryRegion: defaultPrimaryRegion,
              shardKey: defaultShardKey,
              archivedAt: null,
              deletedAt: null,
            } as any,
            update: {
              ownerType: "USER",
              ownerId: owner.id,
              ownerHandle: owner.username,
              name: repoName,
              defaultBranch: inferredDefaultBranch,
            } as any,
          });
          recoveredDiskOnlyCount++;
          diskOnlyRecoveredRepoIds.push(repoId);
        } catch {
          skippedCount++;
        }
      }
    } finally {
      await appPool.end().catch(() => undefined);
    }
  }

  const diskOnlyRecoveredSet = new Set(diskOnlyRecoveredRepoIds);
  const remainingDiskOnly = missingFromAudit.filter((id) => !diskOnlyRecoveredSet.has(id));

  // eslint-disable-next-line no-console
  console.log(
    JSON.stringify(
      {
        ok: true,
        gitProjectRoot,
        recovered: recoveredCount,
        recoveredDiskOnly: recoveredDiskOnlyCount,
        skipped: skippedCount,
        diskOnlyRemainingRepoIds: remainingDiskOnly.slice(0, 50),
        diskOnlyRemainingCount: remainingDiskOnly.length,
        diskOnlyUnresolvedOwners: diskOnlyUnresolvedOwners.slice(0, 50),
        diskOnlyUnresolvedOwnersCount: diskOnlyUnresolvedOwners.length,
        appDatabaseUrlProvided: Boolean(appDatabaseUrl),
      },
      null,
      2,
    ),
  );

  await prisma.$disconnect();
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
