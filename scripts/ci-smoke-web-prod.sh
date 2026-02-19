#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB_DIR="$ROOT_DIR/apps/web"

PORT="${PORT:-}"
HOST="${HOST:-127.0.0.1}"
LOG_FILE="${LOG_FILE:-/tmp/web-prod-smoke.log}"
START_TIMEOUT_SECS="${START_TIMEOUT_SECS:-60}"

cd "$WEB_DIR"

rm -f "$LOG_FILE"

pick_free_port() {
  node <<'NODE'
const net = require('node:net');
const s = net.createServer();
s.listen(0, '127.0.0.1', () => {
  const { port } = s.address();
  console.log(port);
  s.close();
});
NODE
}

if [[ -z "$PORT" ]]; then
  PORT="$(pick_free_port)"
fi

BASE_URL="http://${HOST}:${PORT}"

start_server() {
  NODE_ENV=production \
  NEXT_TELEMETRY_DISABLED=1 \
  PORT="$PORT" \
  npm run start -- --port "$PORT" >"$LOG_FILE" 2>&1 &
  PID="$!"
}

retry=0
max_retries=5
while true; do
  start_server

  ready=0
  for _ in {1..40}; do
    if grep -q "EADDRINUSE" "$LOG_FILE" 2>/dev/null; then
      ready=0
      break
    fi
    if grep -q "Ready in" "$LOG_FILE" 2>/dev/null || grep -q "✓ Ready" "$LOG_FILE" 2>/dev/null; then
      ready=1
      break
    fi
    if ! kill -0 "$PID" >/dev/null 2>&1; then
      break
    fi
    sleep 0.1
  done

  if [[ $ready -eq 1 ]]; then
    break
  fi

  if grep -q "EADDRINUSE" "$LOG_FILE" 2>/dev/null; then
    retry=$((retry + 1))
    if [[ $retry -gt $max_retries ]]; then
      echo "[smoke] failed to start Next after $max_retries retries (port collisions)" >&2
      echo "--- web prod log (tail) ---" >&2
      tail -n 200 "$LOG_FILE" >&2 || true
      exit 1
    fi

    PORT="$(pick_free_port)"
    BASE_URL="http://${HOST}:${PORT}"
    rm -f "$LOG_FILE"
    continue
  fi

  echo "[smoke] Next failed to start" >&2
  echo "--- web prod log (tail) ---" >&2
  tail -n 200 "$LOG_FILE" >&2 || true
  exit 1
done

cleanup() {
  exit_code=$?

  if kill -0 "$PID" >/dev/null 2>&1; then
    kill "$PID" >/dev/null 2>&1 || true
    # Give Next a moment to exit cleanly.
    for _ in {1..20}; do
      if ! kill -0 "$PID" >/dev/null 2>&1; then
        break
      fi
      sleep 0.1
    done
    kill -9 "$PID" >/dev/null 2>&1 || true
  fi

  wait "$PID" >/dev/null 2>&1 || true

  if [[ $exit_code -ne 0 ]]; then
    echo "--- web prod log (tail) ---" >&2
    tail -n 200 "$LOG_FILE" >&2 || true
  fi

  exit "$exit_code"
}

trap cleanup EXIT

export BASE_URL
export START_TIMEOUT_SECS
export LOG_FILE

node <<'NODE'
const base = process.env.BASE_URL;
const timeoutMs = (Number(process.env.START_TIMEOUT_SECS) || 60) * 1000;

const endpoints = [
  '/manifest.webmanifest',
  '/auth',
  '/api/push/public-key',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForOk(url) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = null;

  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, {
        redirect: 'manual',
        headers: { accept: '*/*' },
      });
      if (res.status >= 200 && res.status < 300) return;
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
    await sleep(500);
  }

  const msg = lastErr instanceof Error ? lastErr.message : String(lastErr);
  throw new Error(`timeout waiting for ${url} (${msg})`);
}

(async () => {
  const expectedCorrelationId = 'smoke-web-prod-metrics';

  for (const p of endpoints) {
    const url = base + p;
    await waitForOk(url);

    const res = await fetch(url, {
      redirect: 'manual',
      headers: {
        accept: '*/*',
        'x-correlation-id': expectedCorrelationId,
      },
    });
    console.log(`[smoke] ${p}: ${res.status} ${res.statusText}`);

    const ct = res.headers.get('content-type');
    if (p === '/manifest.webmanifest' && ct && !ct.includes('application/manifest+json')) {
      throw new Error(`unexpected content-type for ${p}: ${ct}`);
    }

    if (p === '/api/push/public-key' && ct && !ct.includes('application/json')) {
      throw new Error(`unexpected content-type for ${p}: ${ct}`);
    }

    // Correlation propagation must be observable by clients.
    if (p.startsWith('/api/')) {
      const got = res.headers.get('x-correlation-id');
      if (!got) {
        throw new Error(`missing x-correlation-id response header for ${p}`);
      }
      if (got !== expectedCorrelationId) {
        throw new Error(`unexpected x-correlation-id for ${p}: got ${got}, expected ${expectedCorrelationId}`);
      }
    }
  }

  // Give stdout a moment to flush into the redirected log file.
  await sleep(300);

  const fs = await import('node:fs/promises');
  const logFile = process.env.LOG_FILE || '/tmp/web-prod-smoke.log';
  const content = await fs.readFile(logFile, 'utf8');
  if (!content.includes('metric.http_requests_total')) {
    throw new Error('missing metrics-as-logs: expected metric.http_requests_total in web logs');
  }
  if (!content.includes('http.api')) {
    throw new Error('missing api completion log: expected http.api in web logs');
  }
})();
NODE

echo "[smoke] ok: web production start + HTTP endpoints" >&2
