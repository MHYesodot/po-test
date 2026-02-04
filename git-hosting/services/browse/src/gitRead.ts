import { spawn } from 'node:child_process';

function runGit(
  args: string[],
  opts: { gitDir: string; timeoutMs: number; maxBytes: number; allowTruncate?: boolean }
): Promise<{ stdout: Buffer; stderr: string; truncated: boolean }> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', ['--git-dir', opts.gitDir, ...args], {
      stdio: ['ignore', 'pipe', 'pipe']
    });

    const chunks: Buffer[] = [];
    let size = 0;
    let stderr = '';
    let timedOut = false;
    let truncated = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, opts.timeoutMs);

    child.stdout.on('data', (c: Buffer) => {
      if (timedOut) return;
      size += c.length;
      if (size > opts.maxBytes) {
        truncated = true;
        child.kill('SIGKILL');
        return;
      }
      chunks.push(c);
    });

    child.stderr.on('data', (c: Buffer) => {
      if (timedOut) return;
      if (stderr.length < 2000) stderr += c.toString('utf8');
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) return reject(Object.assign(new Error('git_timeout'), { code: 'TIMEOUT' }));
      if (size > opts.maxBytes) {
        if (opts.allowTruncate) {
          return resolve({ stdout: Buffer.concat(chunks), stderr, truncated: true });
        }
        return reject(Object.assign(new Error('git_output_too_large'), { code: 'OUTPUT_TOO_LARGE' }));
      }
      if (code !== 0) return reject(Object.assign(new Error(`git_failed:${stderr || code}`), { code: 'GIT_FAILED' }));
      resolve({ stdout: Buffer.concat(chunks), stderr, truncated });
    });
  });
}

export type TreeEntry = {
  mode: string;
  type: 'blob' | 'tree' | 'commit';
  oid: string;
  name: string;
};

export type BranchItem = {
  name: string;
  oid: string;
};

export type CommitItem = {
  oid: string;
  authorName: string;
  authoredAt: string;
  subject: string;
};

export type CommitDetail = CommitItem & {
  body: string;
  parents: string[];
  files: Array<{ status: string; path: string }>; // status like A/M/D/R...
};

export async function listBranches(opts: { gitDir: string }): Promise<BranchItem[]> {
  const { stdout } = await runGit(
    ['for-each-ref', '--sort=-committerdate', '--format=%(refname:short)\t%(objectname)', 'refs/heads'],
    { gitDir: opts.gitDir, timeoutMs: 5000, maxBytes: 2_000_000 }
  );
  const text = stdout.toString('utf8');
  if (!text.trim()) return [];

  const out: BranchItem[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [name, oid] = line.split('\t');
    if (!name || !oid) continue;
    out.push({ name, oid });
  }
  return out;
}

export async function listCommits(opts: {
  gitDir: string;
  ref: string;
  path?: string;
  limit: number;
  skip: number;
}): Promise<{ commits: CommitItem[]; hasMore: boolean }> {
  const max = Math.min(Math.max(opts.limit, 1), 100);
  const skip = Math.max(opts.skip, 0);

  const pretty = '%H\t%an\t%aI\t%s';
  const args = ['log', opts.ref, `--pretty=format:${pretty}`, '--date=iso-strict', `--max-count=${max + 1}`, `--skip=${skip}`];
  if (opts.path) {
    args.push('--');
    args.push(opts.path);
  }

  const { stdout } = await runGit(args, { gitDir: opts.gitDir, timeoutMs: 7000, maxBytes: 4_000_000 });
  const lines = stdout
    .toString('utf8')
    .split(/\r?\n/)
    .filter((l) => l.trim());

  const commits: CommitItem[] = [];
  for (const line of lines.slice(0, max)) {
    const [oid, authorName, authoredAt, subject] = line.split('\t');
    if (!oid || !authorName || !authoredAt) continue;
    commits.push({ oid, authorName, authoredAt, subject: subject ?? '' });
  }

  return { commits, hasMore: lines.length > max };
}

export async function readCommitDetail(opts: { gitDir: string; oid: string }): Promise<CommitDetail> {
  const pretty = '%H\t%P\t%an\t%aI\t%s\n%b';
  const show = await runGit(['show', '--no-patch', `--pretty=format:${pretty}`, opts.oid], {
    gitDir: opts.gitDir,
    timeoutMs: 7000,
    maxBytes: 2_000_000
  });

  const text = show.stdout.toString('utf8');
  const firstNewline = text.indexOf('\n');
  const header = (firstNewline >= 0 ? text.slice(0, firstNewline) : text).trim();
  const body = firstNewline >= 0 ? text.slice(firstNewline + 1) : '';
  const [oid, parentsRaw, authorName, authoredAt, subject] = header.split('\t');
  const parents = (parentsRaw ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const filesRes = await runGit(['diff-tree', '--no-commit-id', '--name-status', '-r', opts.oid], {
    gitDir: opts.gitDir,
    timeoutMs: 7000,
    maxBytes: 4_000_000
  });
  const filesText = filesRes.stdout.toString('utf8');
  const files: Array<{ status: string; path: string }> = [];
  for (const line of filesText.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [status, ...rest] = line.split(/\s+/);
    const p = rest.join(' ').trim();
    if (!status || !p) continue;
    files.push({ status, path: p });
  }

  return {
    oid: oid ?? opts.oid,
    parents,
    authorName: authorName ?? '',
    authoredAt: authoredAt ?? '',
    subject: subject ?? '',
    body,
    files
  };
}

export async function readTree(opts: { gitDir: string; ref: string; path: string }): Promise<TreeEntry[]> {
  const spec = opts.path ? `${opts.ref}:${opts.path}` : opts.ref;
  const { stdout } = await runGit(['ls-tree', spec], { gitDir: opts.gitDir, timeoutMs: 5000, maxBytes: 2_000_000 });
  const text = stdout.toString('utf8');
  if (!text.trim()) return [];

  const out: TreeEntry[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    // <mode> <type> <oid>\t<name>
    const tabIdx = line.indexOf('\t');
    if (tabIdx < 0) continue;
    const meta = line.slice(0, tabIdx).trim().split(/\s+/);
    const name = line.slice(tabIdx + 1);
    if (meta.length < 3) continue;
    const [mode, type, oid] = meta;
    if (type !== 'blob' && type !== 'tree' && type !== 'commit') continue;
    out.push({ mode, type, oid, name });
  }
  return out;
}

export async function readBlobMeta(opts: { gitDir: string; ref: string; path: string }): Promise<{ oid: string; size: number }> {
  const spec = `${opts.ref}:${opts.path}`;
  const { stdout } = await runGit(['rev-parse', spec], { gitDir: opts.gitDir, timeoutMs: 5000, maxBytes: 200_000 });
  const oid = stdout.toString('utf8').trim();
  const sizeStdout = await runGit(['cat-file', '-s', oid], { gitDir: opts.gitDir, timeoutMs: 5000, maxBytes: 200_000 });
  const size = Number(sizeStdout.stdout.toString('utf8').trim()) || 0;
  return { oid, size };
}

export async function readBlobText(opts: { gitDir: string; oid: string; maxBytes: number }): Promise<Buffer> {
  const { stdout } = await runGit(['cat-file', '-p', opts.oid], { gitDir: opts.gitDir, timeoutMs: 5000, maxBytes: opts.maxBytes });
  return stdout;
}

export async function readCommitDiff(opts: {
  gitDir: string;
  oid: string;
  maxBytes?: number;
}): Promise<{ diff: string; truncated: boolean }> {
  const maxBytes = Math.min(Math.max(opts.maxBytes ?? 1_500_000, 50_000), 5_000_000);
  const res = await runGit(['show', '--pretty=format:', '--patch', '--no-color', opts.oid], {
    gitDir: opts.gitDir,
    timeoutMs: 10_000,
    maxBytes,
    allowTruncate: true
  });
  return { diff: res.stdout.toString('utf8'), truncated: res.truncated };
}

export function looksBinary(buf: Buffer): boolean {
  const sample = buf.subarray(0, Math.min(buf.length, 8000));
  for (const b of sample) {
    if (b === 0) return true;
  }
  return false;
}
