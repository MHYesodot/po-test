import fs from 'node:fs/promises';
import { execSync } from 'node:child_process';

function gitLsFiles() {
  const out = execSync('git ls-files', { encoding: 'utf8' });
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isWebApiRouteFile(path) {
  if (!path.startsWith('apps/web/src/app/api/')) return false;
  return path.endsWith('/route.ts');
}

const BAD_PATTERNS = [
  // JSON responses must go through createApiResponder().json
  /\bNextResponse\.json\s*\(/g,

  // Returning NextResponse directly bypasses createApiResponder().response
  /\breturn\s+NextResponse\./g,
];

const REQUIRED_PATTERNS = [
  // Every API route file must create an api responder instance.
  /\bcreateApiResponder\s*\(/g,
];

async function main() {
  const files = gitLsFiles().filter(isWebApiRouteFile);
  const offenders = [];

  for (const file of files) {
    const content = await fs.readFile(file, 'utf8');

    const hits = [];

    for (const re of BAD_PATTERNS) {
      re.lastIndex = 0;
      if (re.test(content)) hits.push(re.toString());
    }

    for (const re of REQUIRED_PATTERNS) {
      re.lastIndex = 0;
      if (!re.test(content)) hits.push(`missing:${re.toString()}`);
    }

    if (hits.length > 0) offenders.push({ file, hits });
  }

  if (offenders.length > 0) {
    console.error('ERROR: web API responder wrapper guard failed.');
    console.error('All Next.js web API route handlers must use createApiResponder().');
    console.error('Use api.json(...) for JSON and api.response(res) for non-JSON responses.');
    console.error('');
    for (const o of offenders) {
      console.error(`- ${o.file}`);
      for (const hit of o.hits) console.error(`  - ${hit}`);
    }
    console.error('');
    process.exit(1);
  }

  console.log('OK: web API responder wrapper guard passed');
}

main().catch((err) => {
  console.error('ERROR: web API responder wrapper guard failed unexpectedly');
  console.error(err);
  process.exit(2);
});
