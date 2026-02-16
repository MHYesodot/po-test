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

// The only supported place to set x-internal-* headers.
const WRAPPER_IMPLEMENTATION_FILE = 'apps/web/src/lib/gitHostingInternal.ts';

const SET_PATTERNS = [
  /\bheaders\.(set|append)\(\s*['"]x-internal-api-key['"]/g,
  /\bheaders\.(set|append)\(\s*['"]x-internal-user-id['"]/g,
  /\bheaders\.(set|append)\(\s*['"]x-internal-actor-user-id['"]/g,
  /['"]x-internal-api-key['"]\s*:/g,
  /['"]x-internal-user-id['"]\s*:/g,
  /['"]x-internal-actor-user-id['"]\s*:/g,
];

async function main() {
  const files = gitLsFiles().filter(isWebSourceFile);
  const offenders = [];

  for (const file of files) {
    if (file === WRAPPER_IMPLEMENTATION_FILE) continue;
    const content = await fs.readFile(file, 'utf8');

    const hits = [];
    for (const re of SET_PATTERNS) {
      re.lastIndex = 0;
      if (re.test(content)) hits.push(re.toString());
    }

    if (hits.length > 0) offenders.push({ file, hits });
  }

  if (offenders.length > 0) {
    console.error('ERROR: web internal headers centralization guard failed.');
    console.error('Do not set x-internal-* headers directly in web source files.');
    console.error('Use the centralized helper in apps/web/src/lib/gitHostingInternal.ts.');
    console.error('');
    for (const o of offenders) {
      console.error(`- ${o.file}`);
    }
    console.error('');
    process.exit(1);
  }

  console.log('OK: web internal headers centralization guard passed');
}

main().catch((err) => {
  console.error('ERROR: web internal headers centralization guard failed unexpectedly');
  console.error(err);
  process.exit(2);
});
