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

const ALLOWLIST = new Set([
  'apps/web/src/lib/gitHostingStorageClient.ts',

  // Streaming smart-http proxy intentionally manages headers itself.
  'apps/web/src/app/git/[...path]/route.ts',
]);

const BAD_PATTERNS = [
  // Constructing gh-storage /repos URLs using any base URL getter.
  /\bnew URL\(\s*(['"`])\/repos\b([^'"`]*?)\1\s*,\s*(getGitHostingStorageBaseUrl|getStorageBaseUrl)\s*\(/g,

  // Common direct fetch pattern.
  /\bfetch\s*\(\s*new URL\(\s*(['"`])\/repos\b([^'"`]*?)\1\s*,\s*(getGitHostingStorageBaseUrl|getStorageBaseUrl)\s*\(/g,

  // Template string or concatenation based URL building.
  /\bfetch\s*\(\s*`[^`]*\$\{\s*(process\.env\.GH_STORAGE_INTERNAL_BASE_URL|getGitHostingStorageBaseUrl\s*\(\s*\))\s*\}[^`]*\/repos\b/g,
  /\bfetch\s*\(\s*(process\.env\.GH_STORAGE_INTERNAL_BASE_URL|getGitHostingStorageBaseUrl\s*\(\s*\))\s*\+\s*['"]\/repos\b/g,
];

async function main() {
  const files = gitLsFiles().filter(isWebSourceFile);
  const offenders = [];

  for (const file of files) {
    if (ALLOWLIST.has(file)) continue;
    const content = await fs.readFile(file, 'utf8');

    const hits = [];
    for (const re of BAD_PATTERNS) {
      re.lastIndex = 0;
      if (re.test(content)) hits.push(re.toString());
    }

    if (hits.length > 0) offenders.push({ file, hits });
  }

  if (offenders.length > 0) {
    console.error('ERROR: web gh-storage wrapper guard failed.');
    console.error('Do not call gh-storage /repos endpoints directly from web source files.');
    console.error('Use the centralized wrapper in apps/web/src/lib/gitHostingStorageClient.ts (ghStorageFetchJson).');
    console.error('');
    for (const o of offenders) {
      console.error(`- ${o.file}`);
    }
    console.error('');
    process.exit(1);
  }

  console.log('OK: web gh-storage wrapper guard passed');
}

main().catch((err) => {
  console.error('ERROR: web gh-storage wrapper guard failed unexpectedly');
  console.error(err);
  process.exit(2);
});
