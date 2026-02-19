import fs from 'node:fs/promises';
import { execSync } from 'node:child_process';

function gitLsFiles() {
  const out = execSync('git ls-files', { encoding: 'utf8' });
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const COVERED = new Set([
  'apps/web/src/app/api/realtime/token/route.ts',
  'apps/web/src/app/api/auth/signup/route.ts',
  'apps/web/src/app/api/internal/users/resolve/route.ts',
  'apps/web/src/app/api/internal/messages/inbox/route.ts',
  'apps/web/src/app/api/internal/messages/thread/route.ts',
  'apps/web/src/app/api/internal/messages/send/route.ts',
  'apps/web/src/app/api/internal/messages/read/route.ts',
  'apps/web/src/app/api/internal/messages/forward/route.ts',
]);

const BAD_PATTERNS = [
  /\bfrom\s+['"]@\/lib\/prisma['"]/g,
  /\brequire\(\s*['"]@\/lib\/prisma['"]\s*\)/g,
  /\bimport\s*\(\s*['"]@\/lib\/prisma['"]\s*\)/g,
  /\bprisma\s*\./g,

  /\bfrom\s+['"]@prisma\/client['"]/g,
  /\brequire\(\s*['"]@prisma\/client['"]\s*\)/g,
  /\bPrismaClient\b/g,
];

async function main() {
  const files = gitLsFiles().filter((f) => COVERED.has(f));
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
    console.error('ERROR: web auth/realtime/internal DM Prisma guard failed.');
    console.error('Do not import or use Prisma directly inside these route handlers:');
    for (const f of Array.from(COVERED.values())) console.error(`- ${f}`);
    console.error('Move DB reads behind shared query modules instead.');
    console.error('');
    for (const o of offenders) console.error(`- ${o.file}`);
    console.error('');
    process.exit(1);
  }

  console.log('OK: web auth/realtime/internal DM Prisma guard passed');
}

main().catch((err) => {
  console.error('ERROR: web auth/realtime/internal DM Prisma guard failed unexpectedly');
  console.error(err);
  process.exit(2);
});
