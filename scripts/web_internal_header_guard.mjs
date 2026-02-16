import fs from 'node:fs/promises';
import { execSync } from 'node:child_process';

function gitLsFiles() {
  const out = execSync('git ls-files', { encoding: 'utf8' });
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isWebSourceFile(path) {
  if (!path.startsWith('apps/web/src/')) return false;
  return path.endsWith('.ts') || path.endsWith('.tsx') || path.endsWith('.js') || path.endsWith('.mjs');
}

const INTERNAL_ACTOR_KEYS = ['x-internal-user-id', 'x-internal-actor-user-id'];
const INTERNAL_API_KEY = 'x-internal-api-key';

function setsHeader(content, headerName) {
  const h = headerName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = [
    // Headers API
    new RegExp(`\\.set\\(\\s*['\"]${h}['\"]\\s*,`, 'g'),
    // Object literal headers: { "x-...": value }
    new RegExp(`['\"]${h}['\"]\\s*:`, 'g'),
  ];

  return patterns.some((re) => re.test(content));
}

async function main() {
  const files = gitLsFiles().filter(isWebSourceFile);
  const offenders = [];

  for (const file of files) {
    const content = await fs.readFile(file, 'utf8');

    // Only enforce when the file is attempting to send an internal actor header.
    const setsInternalActorHeader = INTERNAL_ACTOR_KEYS.some((k) => setsHeader(content, k));
    if (!setsInternalActorHeader) continue;

    // If it sets internal actor identity, it must also send the internal API key.
    const setsInternalApiKey = setsHeader(content, INTERNAL_API_KEY);
    if (!setsInternalApiKey) {
      offenders.push(file);
    }
  }

  if (offenders.length > 0) {
    console.error('ERROR: Web internal header guard failed.');
    console.error(
      `Found ${offenders.length} file(s) setting internal actor headers (${INTERNAL_ACTOR_KEYS.join(
        ', '
      )}) without also setting "${INTERNAL_API_KEY}".`
    );
    console.error('');
    for (const f of offenders) console.error(`- ${f}`);
    console.error('');
    console.error('Fix: when sending x-internal-user-id / x-internal-actor-user-id, also send x-internal-api-key.');
    console.error('Rationale: internal identity must never be accepted without proof of internal authentication.');
    process.exit(1);
  }

  console.log('OK: web internal header guard passed');
}

main().catch((err) => {
  console.error('ERROR: web internal header guard failed unexpectedly');
  console.error(err);
  process.exit(2);
});
