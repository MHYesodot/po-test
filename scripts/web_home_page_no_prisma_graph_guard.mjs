import fs from 'node:fs/promises';

const FILE = 'apps/web/src/app/page.tsx';

const BAD_PATTERNS = [
  /\bfrom\s+['"]@\/lib\/prisma['"]/g,
  /\bfrom\s+['"]@\/lib\/graph['"]/g,
  /\brequire\(\s*['"]@\/lib\/prisma['"]\s*\)/g,
  /\brequire\(\s*['"]@\/lib\/graph['"]\s*\)/g,
  /\bimport\s*\(\s*['"]@\/lib\/prisma['"]\s*\)/g,
  /\bimport\s*\(\s*['"]@\/lib\/graph['"]\s*\)/g,
];

async function main() {
  const content = await fs.readFile(FILE, 'utf8');

  const hits = [];
  for (const re of BAD_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(content)) hits.push(re.toString());
  }

  if (hits.length > 0) {
    console.error('ERROR: web home page Prisma/graph guard failed.');
    console.error('Do not import Prisma or graph directly in apps/web/src/app/page.tsx.');
    console.error('Keep DB/graph access behind server-side loaders (e.g. in apps/web/src/app/actions.ts).');
    console.error('');
    console.error(`- ${FILE}`);
    console.error('');
    process.exit(1);
  }

  console.log('OK: web home page Prisma/graph guard passed');
}

main().catch((err) => {
  console.error('ERROR: web home page Prisma/graph guard failed unexpectedly');
  console.error(err);
  process.exit(2);
});
