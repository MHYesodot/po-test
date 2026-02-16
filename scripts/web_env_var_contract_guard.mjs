import fs from 'node:fs/promises';
import { execSync } from 'node:child_process';

function gitLsFiles() {
  const out = execSync('git ls-files', { encoding: 'utf8' });
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isTargetWebSourceFile(path) {
  if (!path.startsWith('apps/web/src/')) return false;
  return path.endsWith('.ts') || path.endsWith('.tsx') || path.endsWith('.js') || path.endsWith('.mjs');
}

const FORBIDDEN_ENV_VARS = new Set([
  // Legacy/alternate names that cause sprawl and inconsistent configuration.
  'GIT_HOSTING_INTERNAL_API_KEY',
  'GIT_HOSTING_AUTH_BASE_URL',
]);

const ALLOWED_INTERNAL_KEY_VARS = new Set([
  // Canonical internal key env var for web -> git-hosting internal calls.
  'GH_AUTH_INTERNAL_API_KEY',
]);

function extractEnvVarUsages(content) {
  const vars = new Set();

  // process.env.FOO
  for (const m of content.matchAll(/\bprocess\.env\.([A-Z0-9_]+)\b/g)) {
    vars.add(m[1]);
  }

  // process.env['FOO']
  for (const m of content.matchAll(/\bprocess\.env\[['"]([A-Z0-9_]+)['"]\]/g)) {
    vars.add(m[1]);
  }

  // const { FOO, BAR: baz, QUUX = "x" } = process.env
  for (const m of content.matchAll(/\{([^}]+)\}\s*=\s*process\.env\b/g)) {
    const inside = m[1];
    for (const part of inside.split(',')) {
      const s = part.trim();
      if (!s) continue;
      // handle: FOO, FOO: bar, FOO = "x", FOO: bar = "x"
      const key = s.split(':')[0].split('=')[0].trim();
      if (/^[A-Z0-9_]+$/.test(key)) vars.add(key);
    }
  }

  return vars;
}

async function main() {
  const files = gitLsFiles().filter(isTargetWebSourceFile);
  const offenders = [];

  for (const file of files) {
    const content = await fs.readFile(file, 'utf8');
    const used = extractEnvVarUsages(content);

    const bad = [];

    for (const v of used) {
      if (FORBIDDEN_ENV_VARS.has(v)) bad.push(v);

      // Prevent internal key env var sprawl: only allow GH_AUTH_INTERNAL_API_KEY.
      if (v.includes('INTERNAL_API_KEY') && !ALLOWED_INTERNAL_KEY_VARS.has(v)) {
        bad.push(v);
      }
    }

    const uniqBad = Array.from(new Set(bad)).sort();
    if (uniqBad.length > 0) offenders.push({ file, vars: uniqBad });
  }

  if (offenders.length > 0) {
    console.error('ERROR: web env var contract guard failed.');
    console.error('Found forbidden or non-canonical env var names used in apps/web source.');
    console.error('');
    console.error('Canonical expectations:');
    console.error('- Use GH_AUTH_INTERNAL_API_KEY for internal git-hosting calls');
    console.error('- Use GH_AUTH_BASE_URL for gh-auth base URL');
    console.error('');
    for (const o of offenders) {
      console.error(`- ${o.file}`);
      for (const v of o.vars) console.error(`    - ${v}`);
    }
    console.error('');
    console.error('Fix: replace legacy env vars with canonical names (and update .env/.env.example if needed).');
    process.exit(1);
  }

  console.log('OK: web env var contract guard passed');
}

main().catch((err) => {
  console.error('ERROR: web env var contract guard failed unexpectedly');
  console.error(err);
  process.exit(2);
});
