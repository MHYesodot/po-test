#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/docker-compose.git-hosting.ci-smoke.yml}"

TIMEOUT_SECS="${TIMEOUT_SECS:-180}"
SLEEP_SECS="${SLEEP_SECS:-1}"

need() {
  command -v "$1" >/dev/null 2>&1 || {
    echo "ERROR: missing required command: $1" >&2
    exit 1
  }
}

need docker
need curl

if ! docker compose version >/dev/null 2>&1; then
  echo "ERROR: docker compose (v2) is required" >&2
  exit 1
fi

if [[ -z "${GH_AUTH_INTERNAL_API_KEY:-}" ]]; then
  echo "ERROR: GH_AUTH_INTERNAL_API_KEY must be set" >&2
  exit 1
fi
if [[ -z "${GH_AUTH_JWT_SECRET:-}" ]]; then
  echo "ERROR: GH_AUTH_JWT_SECRET must be set" >&2
  exit 1
fi

cd "$ROOT_DIR"

cleanup() {
  exit_code=$?
  if [[ $exit_code -ne 0 ]]; then
    echo "--- docker compose logs (tail) ---" >&2
    docker compose -f "$COMPOSE_FILE" logs --no-color --tail 200 || true
  fi
  docker compose -f "$COMPOSE_FILE" down -v >/dev/null 2>&1 || true
  exit "$exit_code"
}

trap cleanup EXIT

echo "[smoke] bringing up git-hosting services (build)" >&2
docker compose -f "$COMPOSE_FILE" up -d --build

wait_for_ok() {
  local url="$1"
  local deadline=$((SECONDS + TIMEOUT_SECS))

  while (( SECONDS < deadline )); do
    if curl -fsS -H 'accept: application/json' "$url" >/dev/null 2>&1; then
      return 0
    fi
    sleep "$SLEEP_SECS"
  done

  echo "ERROR: timeout waiting for ${url}" >&2
  return 1
}

echo "[smoke] waiting for /healthz endpoints" >&2
wait_for_ok "http://127.0.0.1:7101/healthz"
wait_for_ok "http://127.0.0.1:7102/healthz"
wait_for_ok "http://127.0.0.1:7104/healthz"
wait_for_ok "http://127.0.0.1:7103/healthz"
wait_for_ok "http://127.0.0.1:7105/healthz"

echo "[smoke] ok: gh-auth + gh-metadata + gh-router + gh-storage + gh-browse" >&2
