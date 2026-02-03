import { mkdir, stat, symlink, readlink, lstat } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

export function repoBarePath(gitProjectRoot: string, repoId: string): string {
  return path.join(gitProjectRoot, 'by-id', `${repoId}.git`);
}

export function repoLegacyPath(gitProjectRoot: string, repoId: string): string {
  return path.join(gitProjectRoot, `${repoId}.git`);
}

export function repoByNamePath(gitProjectRoot: string, ownerHandle: string, repoName: string): string {
  return path.join(gitProjectRoot, ownerHandle, `${repoName}.git`);
}

function validatePathSegment(value: string, label: string): string {
  const v = value.trim();
  if (!v) throw new Error(`${label} is required`);
  if (v.length > 200) throw new Error(`${label} is too long`);
  if (!/^[a-zA-Z0-9._-]+$/.test(v)) throw new Error(`${label} contains invalid characters`);
  if (v === '.' || v === '..' || v.includes('..')) throw new Error(`${label} is invalid`);
  return v;
}

async function ensureSymlink(linkPath: string, targetRelativePath: string): Promise<void> {
  try {
    const st = await lstat(linkPath);
    if (!st.isSymbolicLink()) {
      throw new Error(`path exists and is not a symlink: ${linkPath}`);
    }
    const current = await readlink(linkPath);
    if (current === targetRelativePath) return;
    throw new Error(`symlink points elsewhere: ${linkPath} -> ${current}`);
  } catch (err: any) {
    if (err?.code !== 'ENOENT') throw err;
  }

  await symlink(targetRelativePath, linkPath);
}

export async function resolveRepoIdFromByName(
  gitProjectRoot: string,
  ownerHandle: string,
  repoName: string
): Promise<string | null> {
  const owner = validatePathSegment(ownerHandle, 'ownerHandle');
  const name = validatePathSegment(repoName, 'repoName');
  const linkPath = repoByNamePath(gitProjectRoot, owner, name);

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

export async function pathExists(p: string): Promise<boolean> {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

export async function initBareRepo(
  gitProjectRoot: string,
  repoId: string,
  opts?: { ownerHandle?: string; repoName?: string }
): Promise<{ repoPath: string; existed: boolean }> {
  const safeRepoId = validatePathSegment(repoId, 'repoId');

  const byIdDir = path.join(gitProjectRoot, 'by-id');
  const repoPath = repoBarePath(gitProjectRoot, safeRepoId);
  const legacyPath = repoLegacyPath(gitProjectRoot, safeRepoId);

  await mkdir(byIdDir, { recursive: true });

  async function ensureGitHttpServicesEnabled(): Promise<void> {
    // Git disables push over HTTP by default unless http.receivepack is enabled.
    // We set this per-repo so Smart HTTP supports clones + pushes.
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

  const existed = await pathExists(repoPath);
  if (existed) {
    // Ensure compatibility symlinks even if repo already existed.
    await ensureSymlink(legacyPath, path.join('by-id', `${safeRepoId}.git`));

    await ensureGitHttpServicesEnabled();

    if (opts?.ownerHandle && opts?.repoName) {
      const owner = validatePathSegment(opts.ownerHandle, 'ownerHandle');
      const name = validatePathSegment(opts.repoName, 'repoName');
      await mkdir(path.join(gitProjectRoot, owner), { recursive: true });
      await ensureSymlink(repoByNamePath(gitProjectRoot, owner, name), path.join('..', 'by-id', `${safeRepoId}.git`));
    }

    return { repoPath, existed: true };
  }

  await new Promise<void>((resolve, reject) => {
    const child = spawn('git', ['init', '--bare', repoPath], {
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err: Error) => reject(err));
    child.on('close', (code: number | null) => {
      if (code === 0) return resolve();
      reject(new Error(`git init --bare failed (code=${code ?? 'null'}): ${stderr}`));
    });
  });

  await ensureGitHttpServicesEnabled();

  // Legacy path for old URLs: /git/<repoId>
  await ensureSymlink(legacyPath, path.join('by-id', `${safeRepoId}.git`));

  // Pretty URL: /git/<owner>/<name>.git
  if (opts?.ownerHandle && opts?.repoName) {
    const owner = validatePathSegment(opts.ownerHandle, 'ownerHandle');
    const name = validatePathSegment(opts.repoName, 'repoName');
    await mkdir(path.join(gitProjectRoot, owner), { recursive: true });
    await ensureSymlink(repoByNamePath(gitProjectRoot, owner, name), path.join('..', 'by-id', `${safeRepoId}.git`));
  }

  return { repoPath, existed: false };
}
