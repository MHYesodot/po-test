import fs from 'node:fs/promises';
import { execSync } from 'node:child_process';

function gitLsFiles() {
  const out = execSync('git ls-files', { encoding: 'utf8' });
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isTarget(path) {
  // Scope this guard to files that emit structured logs via logJson.
  // We specifically want to prevent camelCase *field keys* in logs, not variable names.
  return path.startsWith('apps/web/src/') &&
    (path.endsWith('.ts') || path.endsWith('.tsx') || path.endsWith('.js') || path.endsWith('.mjs'));
}

const FORBIDDEN_KEY_PATTERNS = [
  { re: /\bcorrelationId\s*:/g, label: 'correlationId:' },
  { re: /['"]correlationId['"]\s*:/g, label: '"correlationId":' },
  { re: /\bdurationMs\s*:/g, label: 'durationMs:' },
  { re: /['"]durationMs['"]\s*:/g, label: '"durationMs":' },
];

async function main() {
  const files = gitLsFiles().filter(isTarget);
  const offenders = [];

  for (const file of files) {
    const content = await fs.readFile(file, 'utf8');

    // Only evaluate files that actually emit structured logs.
    if (!content.includes('logJson(')) continue;

    for (const p of FORBIDDEN_KEY_PATTERNS) {
      if (p.re.test(content)) {
        offenders.push({ file, token: p.label });
      }
    }
  }

  if (offenders.length > 0) {
    console.error('ERROR: web observability field-case guard failed.');
    console.error('Forbidden camelCase tokens found in observability boundary code.');
    console.error('These drift from platform log field requirements (use snake_case like correlation_id, duration_ms).');
    console.error('');

    for (const o of offenders) {
      console.error(`- ${o.file} (found: ${o.token})`);
    }

    process.exit(1);
  }

  console.log('OK: web observability field-case guard passed');
}

main().catch((err) => {
  console.error('ERROR: web observability field-case guard failed unexpectedly');
  console.error(err);
  process.exit(2);
});
