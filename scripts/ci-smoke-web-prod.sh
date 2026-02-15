#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB_DIR="$ROOT_DIR/apps/web"

PORT="${PORT:-3010}"
HOST="${HOST:-127.0.0.1}"
BASE_URL="http://${HOST}:${PORT}"
LOG_FILE="${LOG_FILE:-/tmp/web-prod-smoke.log}"
START_TIMEOUT_SECS="${START_TIMEOUT_SECS:-60}"

cd "$WEB_DIR"

rm -f "$LOG_FILE"

NODE_ENV=production \
NEXT_TELEMETRY_DISABLED=1 \
PORT="$PORT" \
npm run start -- --port "$PORT" >"$LOG_FILE" 2>&1 &
PID="$!"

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

node <<'NODE'
const base = process.env.BASE_URL;
const timeoutMs = (Number(process.env.START_TIMEOUT_SECS) || 60) * 1000;

const endpoints = [
  '/manifest.webmanifest',
  '/auth',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForOk(url) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = null;

  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { headers: { accept: '*/*' } });
      if (res.ok) return;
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
  for (const p of endpoints) {
    const url = base + p;
    await waitForOk(url);

    const res = await fetch(url, { headers: { accept: '*/*' } });
    console.log(`[smoke] ${p}: ${res.status} ${res.statusText}`);

    const ct = res.headers.get('content-type');
    if (p === '/manifest.webmanifest' && ct && !ct.includes('application/manifest+json')) {
      throw new Error(`unexpected content-type for ${p}: ${ct}`);
    }
  }
})();
NODE

echo "[smoke] ok: web production start + HTTP endpoints" >&2
