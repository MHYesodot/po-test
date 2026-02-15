import fs from 'node:fs/promises';
import { execSync } from 'node:child_process';

function gitLsFiles() {
  const out = execSync('git ls-files', { encoding: 'utf8' });
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isTargetSourceFile(path) {
  if (!path.startsWith('git-hosting/services/')) return false;
  if (!path.includes('/src/')) return false;
  return path.endsWith('.ts') || path.endsWith('.js') || path.endsWith('.mjs');
}

const INTERNAL_KEY_HEADER_LITERAL = 'x-internal-api-key';

const METADATA_URL_CALL_RE = /new\s+URL\(\s*([`'"])(\/(?:repos|events)(?:[^`'"]*)?)\1\s*,\s*opts\.metadataBaseUrl\s*\)/g;

async function main() {
  const files = gitLsFiles().filter(isTargetSourceFile);
  const offenders = [];

  for (const file of files) {
    const content = await fs.readFile(file, 'utf8');

    // Only consider files that appear to construct metadata URLs.
    // This keeps the guard reasonably targeted and avoids false positives.
    METADATA_URL_CALL_RE.lastIndex = 0;
    const hasMetadataUrlCall = METADATA_URL_CALL_RE.test(content);
    if (!hasMetadataUrlCall) continue;

    // Any caller of gh-metadata must send x-internal-api-key, since gh-metadata is internal-only.
    if (!content.includes(INTERNAL_KEY_HEADER_LITERAL)) {
      offenders.push(file);
    }
  }

  if (offenders.length > 0) {
    console.error('ERROR: gh-metadata internal auth guard failed.');
    console.error(
      `Found ${offenders.length} file(s) constructing gh-metadata URLs via opts.metadataBaseUrl without sending "${INTERNAL_KEY_HEADER_LITERAL}".`
    );
    console.error('');
    for (const f of offenders) console.error(`- ${f}`);
    console.error('');
    console.error('Fix: include header "x-internal-api-key" on requests to gh-metadata endpoints (/repos, /events, etc).');
    process.exit(1);
  }

  console.log('OK: metadata internal-key check passed');
}

main().catch((err) => {
  console.error('ERROR: metadata internal-key check failed unexpectedly');
  console.error(err);
  process.exit(2);
});
