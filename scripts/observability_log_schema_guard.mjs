import fs from 'node:fs/promises';

function assertIncludes(content, needle, label) {
  if (!content.includes(needle)) {
    throw new Error(`missing ${label}: expected to find ${JSON.stringify(needle)}`);
  }
}

async function main() {
  // Guardrail: prevent drift away from the platform structured logging standard.
  // This is intentionally a small, enforceable check focused on correlation + HTTP shape.
  const httpPath = 'apps/web/src/lib/observability/http.ts';

  const http = await fs.readFile(httpPath, 'utf8');

  assertIncludes(http, 'correlation_id', 'correlation_id field');
  assertIncludes(http, 'duration_ms', 'duration_ms field');
  assertIncludes(http, 'msg:', 'msg field');
  assertIncludes(http, 'service', 'service field');
  assertIncludes(http, 'env', 'env field');
  assertIncludes(http, 'x-correlation-id', 'x-correlation-id response header');

  console.log('OK: observability log schema guard passed');
}

main().catch((err) => {
  console.error('ERROR: observability log schema guard failed');
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
