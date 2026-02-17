import fs from 'node:fs/promises';
import { execSync } from 'node:child_process';

function gitLsFiles() {
  const out = execSync('git ls-files --cached --others --exclude-standard', { encoding: 'utf8' });
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function mustInclude(content, tokens, file) {
  const missing = tokens.filter((t) => !content.includes(t));
  if (missing.length > 0) {
    console.error('ERROR: git-hosting metrics baseline guard failed.');
    console.error(`File: ${file}`);
    for (const m of missing) console.error(`Missing token: ${m}`);
    console.error('Expected HTTP services to emit v0 metrics as structured logs (Phase 1).');
    console.error('See docs/architecture/observability_metrics_baseline_v0.md');
    process.exit(1);
  }
}

const SERVICES = [
  'git-hosting/services/auth/src/index.ts',
  'git-hosting/services/metadata/src/index.ts',
  'git-hosting/services/router/src/index.ts',
  'git-hosting/services/storage/src/index.ts',
  'git-hosting/services/browse/src/index.ts'
];

async function main() {
  const files = new Set(gitLsFiles());
  for (const file of SERVICES) {
    if (!files.has(file)) {
      console.error('ERROR: git-hosting metrics baseline guard failed.');
      console.error(`Missing file: ${file}`);
      process.exit(1);
    }
    const content = await fs.readFile(file, 'utf8');
    mustInclude(
      content,
      [
        "event: 'metric.http_requests_total'",
        "event: 'metric.http_request_duration_ms'",
        "event: 'metric.http_errors_total'"
      ],
      file
    );
  }

  console.log('OK: git-hosting metrics baseline guard passed');
}

main().catch((err) => {
  console.error('ERROR: git-hosting metrics baseline guard failed unexpectedly');
  console.error(err instanceof Error ? err.stack || err.message : String(err));
  process.exit(2);
});
