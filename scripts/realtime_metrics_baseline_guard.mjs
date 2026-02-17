import fs from 'node:fs/promises';

function mustInclude(content, tokens, file) {
  const missing = tokens.filter((t) => !content.includes(t));
  if (missing.length > 0) {
    console.error('ERROR: realtime metrics baseline guard failed.');
    console.error(`File: ${file}`);
    for (const m of missing) console.error(`Missing token: ${m}`);
    console.error('Expected realtime to emit v0 metrics as structured logs (Phase 1).');
    console.error('See docs/architecture/observability_metrics_baseline_v0.md');
    process.exit(1);
  }
}

async function main() {
  const file = 'apps/realtime/src/server.ts';
  const content = await fs.readFile(file, 'utf8');

  mustInclude(
    content,
    ['emitMetric("ws_connections_active"', 'emitMetric("ws_auth_failures_total"', 'emitMetric("ws_messages_sent_total"'],
    file
  );

  console.log('OK: realtime metrics baseline guard passed');
}

main().catch((err) => {
  console.error('ERROR: realtime metrics baseline guard failed unexpectedly');
  console.error(err instanceof Error ? err.stack || err.message : String(err));
  process.exit(2);
});
