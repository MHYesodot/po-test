import fs from 'node:fs/promises';
import { execSync } from 'node:child_process';

function gitLsFiles() {
  const out = execSync('git ls-files', { encoding: 'utf8' });
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isCoveredRouteFile(path) {
  if (path === 'apps/web/src/app/api/unread-counts/route.ts') return true;
  if (path === 'apps/web/src/app/api/topics/search/route.ts') return true;
  if (path === 'apps/web/src/app/api/spaces/search/route.ts') return true;
  if (path.startsWith('apps/web/src/app/api/users/') && path.endsWith('/route.ts')) return true;
  return false;
}

const BAD_PATTERNS = [
  /\bfrom\s+['"]@\/lib\/prisma['"]/g,
  /\brequire\(\s*['"]@\/lib\/prisma['"]\s*\)/g,
  /\bimport\s*\(\s*['"]@\/lib\/prisma['"]\s*\)/g,
  /\bprisma\s*\./g,

  // Block raw Prisma client usage too.
  /\bfrom\s+['"]@prisma\/client['"]/g,
  /\brequire\(\s*['"]@prisma\/client['"]\s*\)/g,
  /\bPrismaClient\b/g,
];

async function main() {
  const files = gitLsFiles().filter(isCoveredRouteFile);
  const offenders = [];

  for (const file of files) {
    const content = await fs.readFile(file, 'utf8');

    const hits = [];
    for (const re of BAD_PATTERNS) {
      re.lastIndex = 0;
      if (re.test(content)) hits.push(re.toString());
    }

    if (hits.length > 0) offenders.push({ file, hits });
  }

  if (offenders.length > 0) {
    console.error('ERROR: web typeahead/unread API Prisma guard failed.');
    console.error('Do not import or use Prisma directly inside these route handlers:');
    console.error('- apps/web/src/app/api/users/**/route.ts');
    console.error('- apps/web/src/app/api/unread-counts/route.ts');
    console.error('- apps/web/src/app/api/topics/search/route.ts');
    console.error('- apps/web/src/app/api/spaces/search/route.ts');
    console.error('Use shared query helpers (e.g. apps/web/src/lib/typeaheadQueries.ts) instead.');
    console.error('');
    for (const o of offenders) {
      console.error(`- ${o.file}`);
    }
    console.error('');
    process.exit(1);
  }

  console.log('OK: web typeahead/unread API Prisma guard passed');
}

main().catch((err) => {
  console.error('ERROR: web typeahead/unread API Prisma guard failed unexpectedly');
  console.error(err);
  process.exit(2);
});
