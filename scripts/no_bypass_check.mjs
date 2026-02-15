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

const INTERNAL_USER_ID_LITERAL = 'x-internal-user-id';
const TRUST_HELPER_TOKEN = 'parseInternalActorHeadersV1';

async function main() {
  const files = gitLsFiles().filter(isTargetSourceFile);
  const offenders = [];

  for (const file of files) {
    const content = await fs.readFile(file, 'utf8');

    if (!content.includes(INTERNAL_USER_ID_LITERAL)) continue;

    // Gate rule: any code that reads/mentions x-internal-user-id must use the
    // kernel helper to ensure internal actor headers are not trusted unless
    // the internal API key is proven.
    if (!content.includes(TRUST_HELPER_TOKEN)) {
      offenders.push(file);
    }
  }

  if (offenders.length > 0) {
    console.error('ERROR: Potential authZ bypass risk detected.');
    console.error(`Found ${offenders.length} file(s) referencing "${INTERNAL_USER_ID_LITERAL}" without "${TRUST_HELPER_TOKEN}".`);
    console.error('');
    for (const f of offenders) console.error(`- ${f}`);
    console.error('');
    console.error('Fix: use @po/kernel parseInternalActorHeadersV1(req.headers, expectedInternalApiKey)');
    console.error('and ignore x-internal-user-id unless the internal API key matches.');
    process.exit(1);
  }

  console.log('OK: no-bypass check passed');
}

main().catch((err) => {
  console.error('ERROR: no-bypass check failed unexpectedly');
  console.error(err);
  process.exit(2);
});
