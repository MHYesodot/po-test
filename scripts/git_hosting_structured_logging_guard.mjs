import fs from 'node:fs/promises';
import { execSync } from 'node:child_process';

function gitLsFiles() {
  // Include untracked files so the guard works before `git add`.
  const out = execSync('git ls-files --cached --others --exclude-standard', { encoding: 'utf8' });
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function hasAll(reList, content) {
  return reList.every((re) => re.test(content));
}

const SERVICES = [
  {
    name: 'auth',
    entrypoint: 'git-hosting/services/auth/src/index.ts',
    logger: 'git-hosting/services/auth/src/logger.ts'
  },
  {
    name: 'provisioner',
    entrypoint: 'git-hosting/services/provisioner/src/index.ts',
    logger: 'git-hosting/services/provisioner/src/logger.ts'
  },
  {
    name: 'metadata',
    entrypoint: 'git-hosting/services/metadata/src/index.ts',
    logger: 'git-hosting/services/metadata/src/logger.ts'
  },
  {
    name: 'router',
    entrypoint: 'git-hosting/services/router/src/index.ts',
    logger: 'git-hosting/services/router/src/logger.ts'
  },
  {
    name: 'storage',
    entrypoint: 'git-hosting/services/storage/src/index.ts',
    logger: 'git-hosting/services/storage/src/logger.ts'
  },
  {
    name: 'browse',
    entrypoint: 'git-hosting/services/browse/src/index.ts',
    logger: 'git-hosting/services/browse/src/logger.ts'
  }
];

const ENTRYPOINT_REQUIRED = [/getLoggerOptions\(/, /(enterLogContext\(\s*\{\s*correlation_id|runWithLogContext\(\s*\{\s*correlation_id)/];

const LOGGER_REQUIRED = [
  /base:\s*\{[^}]*service:\s*['"]/,
  /base:\s*\{[^}]*env(\s*[,\}])/, // env included in base (supports shorthand)
  /timestamp:\s*\(\)\s*=>\s*`\s*,"ts":/, // must emit ts key
  /formatters:\s*\{[\s\S]*level\(/, // must format level
  /return\s*\{\s*level:\s*label\s*\}/, // string level
  /correlation_id/, // must include correlation_id token
  /getCorrelationIdFromLogContext/ // correlation_id must come from ALS
];

async function main() {
  const allFiles = new Set(gitLsFiles());
  const offenders = [];

  for (const svc of SERVICES) {
    if (!allFiles.has(svc.entrypoint)) {
      offenders.push({ file: svc.entrypoint, reason: 'missing entrypoint file' });
      continue;
    }
    if (!allFiles.has(svc.logger)) {
      offenders.push({ file: svc.logger, reason: 'missing logger module' });
      continue;
    }

    const entrypointContent = await fs.readFile(svc.entrypoint, 'utf8');
    if (!hasAll(ENTRYPOINT_REQUIRED, entrypointContent)) {
      offenders.push({
        file: svc.entrypoint,
        reason: 'expected logger: getLoggerOptions(...) and enterLogContext({ correlation_id })'
      });
    }

    const loggerContent = await fs.readFile(svc.logger, 'utf8');
    if (!hasAll(LOGGER_REQUIRED, loggerContent)) {
      offenders.push({
        file: svc.logger,
        reason:
          'logger must emit platform fields: ts (ISO), string level, service, env, msg, correlation_id (see docs/architecture/observability_structured_logging_standard_v0.md)'
      });
    }
  }

  if (offenders.length > 0) {
    console.error('ERROR: git-hosting structured logging guard failed.');
    console.error('Git-hosting services must follow the structured logging schema (v0).');
    console.error('See docs/architecture/observability_structured_logging_standard_v0.md');
    console.error('');

    for (const o of offenders.sort((a, b) => a.file.localeCompare(b.file))) {
      console.error(`- ${o.file}: ${o.reason}`);
    }

    process.exit(1);
  }

  console.log('OK: git-hosting structured logging guard passed');
}

main().catch((err) => {
  console.error('ERROR: git-hosting structured logging guard failed unexpectedly');
  console.error(err instanceof Error ? err.stack || err.message : String(err));
  process.exit(2);
});
