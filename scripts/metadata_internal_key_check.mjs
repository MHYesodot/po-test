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

function isTargetScriptFile(path) {
  if (!path.startsWith('git-hosting/scripts/')) return false;
  return path.endsWith('.sh') || path.endsWith('.bash');
}

const INTERNAL_KEY_HEADER_LITERAL = 'x-internal-api-key';

const METADATA_URL_CALL_RE = /new\s+URL\(\s*([`'"])(\/(?:repos|events)(?:[^`'"]*)?)\1\s*,\s*opts\.metadataBaseUrl\s*\)/g;

const METADATA_BASH_CALL_RE = /(\$\{?META_BASE_URL\}?|\$META_BASE_URL)\/?(repos|events)\b/g;

async function main() {
  const files = gitLsFiles().filter((p) => isTargetSourceFile(p) || isTargetScriptFile(p));
  const offenders = [];

  for (const file of files) {
    const content = await fs.readFile(file, 'utf8');

    // Only consider files that appear to call gh-metadata.
    // Keep this guard targeted to avoid noisy false positives.
    let hasMetadataCall = false;
    if (isTargetSourceFile(file)) {
      METADATA_URL_CALL_RE.lastIndex = 0;
      hasMetadataCall = METADATA_URL_CALL_RE.test(content);
    } else {
      METADATA_BASH_CALL_RE.lastIndex = 0;
      hasMetadataCall = METADATA_BASH_CALL_RE.test(content);
    }

    if (!hasMetadataCall) continue;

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
