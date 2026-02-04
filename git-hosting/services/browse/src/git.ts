import { lstat, readlink, stat } from 'node:fs/promises';
import path from 'node:path';

function validatePathSegment(value: string, label: string): string {
  const v = value.trim();
  if (!v) throw new Error(`${label} is required`);
  if (v.length > 200) throw new Error(`${label} is too long`);
  if (!/^[a-zA-Z0-9._-]+$/.test(v)) throw new Error(`${label} contains invalid characters`);
  if (v === '.' || v === '..' || v.includes('..')) throw new Error(`${label} is invalid`);
  return v;
}

export function repoBarePath(gitProjectRoot: string, repoId: string): string {
  const safeRepoId = validatePathSegment(repoId, 'repoId');
  return path.join(gitProjectRoot, 'by-id', `${safeRepoId}.git`);
}

export function repoByNamePath(gitProjectRoot: string, ownerHandle: string, repoName: string): string {
  const owner = validatePathSegment(ownerHandle, 'ownerHandle');
  const name = validatePathSegment(repoName, 'repoName');
  return path.join(gitProjectRoot, owner, `${name}.git`);
}

export async function pathExists(p: string): Promise<boolean> {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

export async function resolveRepoIdFromByName(
  gitProjectRoot: string,
  ownerHandle: string,
  repoName: string
): Promise<string | null> {
  const linkPath = repoByNamePath(gitProjectRoot, ownerHandle, repoName);

  try {
    const st = await lstat(linkPath);
    if (!st.isSymbolicLink()) return null;
    const target = await readlink(linkPath);
    const base = path.basename(target);
    const match = base.match(/^([a-zA-Z0-9_-]+)\.git$/);
    if (!match) return null;
    return match[1];
  } catch (err: any) {
    if (err?.code === 'ENOENT') return null;
    throw err;
  }
}

export function normalizeGitPath(input: string | undefined): string {
  const raw = (input ?? '').trim();
  if (!raw) return '';

  const parts = raw
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean);

  const safe: string[] = [];
  for (const p of parts) {
    if (p === '.' || p === '..') continue;
    if (p.includes('..')) continue;
    safe.push(p);
  }
  return safe.join('/');
}

export function validateRef(ref: string | undefined): string {
  const r = (ref ?? '').trim() || 'HEAD';
  // Allow common branch names, tags, and SHAs. Disallow whitespace and shell metacharacters.
  if (!/^[0-9A-Za-z._\/-]+$/.test(r)) {
    throw new Error('invalid ref');
  }
  if (r.includes('..') || r.startsWith('-')) {
    throw new Error('invalid ref');
  }
  return r;
}
