import fs from 'node:fs/promises';
import { execSync } from 'node:child_process';

function gitLsFiles() {
  const out = execSync('git ls-files', { encoding: 'utf8' });
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isTargetFile(path) {
  if (path.startsWith('apps/web/src/')) {
    return path.endsWith('.ts') || path.endsWith('.tsx') || path.endsWith('.js') || path.endsWith('.mjs');
  }
  // Also guard the web env template to prevent drift via docs/config.
  if (path === 'apps/web/.env.example') return true;
  return false;
}

function extractEnvVarUsages(content) {
  const vars = new Set();

  for (const m of content.matchAll(/\bprocess\.env\.([A-Z0-9_]+)\b/g)) {
    vars.add(m[1]);
  }

  for (const m of content.matchAll(/\bprocess\.env\[['"]([A-Z0-9_]+)['"]\]/g)) {
    vars.add(m[1]);
  }

  for (const m of content.matchAll(/\{([^}]+)\}\s*=\s*process\.env\b/g)) {
    const inside = m[1];
    for (const part of inside.split(',')) {
      const s = part.trim();
      if (!s) continue;
      const key = s.split(':')[0].split('=')[0].trim();
      if (/^[A-Z0-9_]+$/.test(key)) vars.add(key);
    }
  }

  return vars;
}

const FORBIDDEN_SUFFIXES = ['_URL', '_HOST', '_ENDPOINT'];

function isForbiddenGhVar(v) {
  if (!v.startsWith('GH_')) return false;

  // Allow GH_*_BASE_URL and GH_*_INTERNAL_BASE_URL (canonical naming).
  if (v.endsWith('_BASE_URL') || v.endsWith('_INTERNAL_BASE_URL')) return false;

  // Forbid alternate naming that tends to drift.
  for (const s of FORBIDDEN_SUFFIXES) {
    if (v.endsWith(s)) return true;
  }

  return false;
}

async function main() {
  const files = gitLsFiles().filter(isTargetFile);
  const offenders = [];

  for (const file of files) {
    const content = await fs.readFile(file, 'utf8');
    const used = extractEnvVarUsages(content);

    const bad = Array.from(used)
      .filter(isForbiddenGhVar)
      .sort();

    if (bad.length > 0) offenders.push({ file, vars: bad });
  }

  if (offenders.length > 0) {
    console.error('ERROR: web base-url env guard failed.');
    console.error('Found non-canonical git-hosting env var names in web.');
    console.error('');
    console.error('Rule: for git-hosting service base URLs, use GH_*_BASE_URL (or GH_*_INTERNAL_BASE_URL).');
    console.error('Forbidden: GH_*_URL, GH_*_HOST, GH_*_ENDPOINT.');
    console.error('');
    for (const o of offenders) {
      console.error(`- ${o.file}`);
      for (const v of o.vars) console.error(`    - ${v}`);
    }
    console.error('');
    console.error('Fix: rename env vars to the canonical form and update references.');
    process.exit(1);
  }

  console.log('OK: web base-url env guard passed');
}

main().catch((err) => {
  console.error('ERROR: web base-url env guard failed unexpectedly');
  console.error(err);
  process.exit(2);
});
