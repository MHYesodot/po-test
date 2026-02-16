import fs from 'node:fs/promises';

async function read(path) {
  return fs.readFile(path, 'utf8');
}

function mustInclude(content, tokens, file) {
  const missing = tokens.filter((t) => !content.includes(t));
  if (missing.length > 0) {
    console.error('ERROR: observability log schema check failed.');
    console.error(`File: ${file}`);
    console.error('Missing required tokens:');
    for (const m of missing) console.error(`- ${m}`);
    process.exit(1);
  }
}

async function main() {
  // Keep this check intentionally narrow and enforceable.
  // This file is the canonical HTTP boundary logger for web route handlers.
  const file = 'apps/web/src/lib/observability/http.ts';
  const content = await read(file);

  // Docs-as-law requirements: structured logging standard requires correlation_id,
  // and recommends http.{method,path,status,duration_ms}.
  mustInclude(content, ['correlation_id', 'duration_ms', 'http: {', 'service', 'env', 'msg'], file);

  // Prevent regressions back to camelCase fields used earlier.
  if (content.includes('correlationId,')) {
    console.error('ERROR: observability log schema check failed.');
    console.error(`File: ${file}`);
    console.error('Found legacy field token "correlationId," in structured log payload.');
    console.error('Fix: use correlation_id (snake_case) per docs/architecture/observability_structured_logging_standard_v0.md');
    process.exit(1);
  }

  console.log('OK: observability log schema check passed');
}

main().catch((err) => {
  console.error('ERROR: observability log schema check failed unexpectedly');
  console.error(err);
  process.exit(2);
});
