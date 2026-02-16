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

// The only supported place to directly call gh-router endpoints.
const WRAPPER_IMPLEMENTATION_FILE = 'apps/web/src/lib/gitHostingRouterClient.ts';

const BAD_PATTERNS = [
  /\bnew URL\(\s*(['"`])\/route\/([^'"`]*?)\1\s*,\s*getGitHostingRouterBaseUrl\s*\(/g,
  /\bfetch\s*\(\s*new URL\(\s*(['"`])\/route\/([^'"`]*?)\1\s*,\s*getGitHostingRouterBaseUrl\s*\(/g,

  /\bnew URL\(\s*(['"`])\/healthz\1\s*,\s*getGitHostingRouterBaseUrl\s*\(/g,
  /\bfetch\s*\(\s*new URL\(\s*(['"`])\/healthz\1\s*,\s*getGitHostingRouterBaseUrl\s*\(/g,

  /\bfetch\s*\(\s*`[^`]*\$\{\s*getGitHostingRouterBaseUrl\s*\(\s*\)\s*\}[^`]*\/route\/\b/g,
  /\bfetch\s*\(\s*getGitHostingRouterBaseUrl\s*\(\s*\)\s*\+\s*['"]\/route\/\b/g,

  /\bfetch\s*\(\s*`[^`]*\$\{\s*getGitHostingRouterBaseUrl\s*\(\s*\)\s*\}[^`]*\/healthz\b/g,
  /\bfetch\s*\(\s*getGitHostingRouterBaseUrl\s*\(\s*\)\s*\+\s*['"]\/healthz\b/g,
];

async function main() {
  const files = gitLsFiles().filter(isWebSourceFile);
  const offenders = [];

  for (const file of files) {
    if (file === WRAPPER_IMPLEMENTATION_FILE) continue;
    const content = await fs.readFile(file, 'utf8');

    const hits = [];
    for (const re of BAD_PATTERNS) {
      re.lastIndex = 0;
      if (re.test(content)) hits.push(re.toString());
    }

    if (hits.length > 0) offenders.push({ file, hits });
  }

  if (offenders.length > 0) {
    console.error('ERROR: web gh-router wrapper guard failed.');
    console.error('Do not call gh-router route endpoints directly from web source files.');
    console.error('Use the centralized wrapper in apps/web/src/lib/gitHostingRouterClient.ts (ghRouterFetchJson).');
    console.error('');
    for (const o of offenders) {
      console.error(`- ${o.file}`);
    }
    console.error('');
    process.exit(1);
  }

  console.log('OK: web gh-router wrapper guard passed');
}

main().catch((err) => {
  console.error('ERROR: web gh-router wrapper guard failed unexpectedly');
  console.error(err);
  process.exit(2);
});
