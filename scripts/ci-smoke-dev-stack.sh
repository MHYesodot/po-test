#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/docker-compose.ci-smoke.yml}"

REALTIME_PORT="${REALTIME_PORT:-8787}"
MINIO_PORT="${MINIO_PORT:-9000}"
NEO4J_HTTP_PORT="${NEO4J_HTTP_PORT:-7475}"

TIMEOUT_SECS="${TIMEOUT_SECS:-120}"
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

echo "[smoke] bringing up infra + realtime (build)" >&2
# REALTIME_SECRET/REALTIME_PUBLISH_SECRET must be provided by caller.
docker compose -f "$COMPOSE_FILE" up -d --build

container_health() {
  local service="$1"
  local id
  id=$(docker compose -f "$COMPOSE_FILE" ps -q "$service")
  if [[ -z "$id" ]]; then
    echo "missing"
    return 0
  fi

  docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id" 2>/dev/null || echo "unknown"
}

wait_for_health() {
  local service="$1"
  local deadline=$((SECONDS + TIMEOUT_SECS))

  while (( SECONDS < deadline )); do
    local status
    status=$(container_health "$service")
    if [[ "$status" == "healthy" || "$status" == "running" ]]; then
      echo "[smoke] ${service}: ${status}" >&2
      return 0
    fi
    sleep "$SLEEP_SECS"
  done

  echo "ERROR: timeout waiting for ${service} to become healthy" >&2
  echo "[smoke] ${service} status: $(container_health "$service")" >&2
  return 1
}

echo "[smoke] waiting for containers" >&2
wait_for_health db
wait_for_health minio
wait_for_health neo4j
wait_for_health realtime

echo "[smoke] probing endpoints" >&2
curl -fsS "http://127.0.0.1:${MINIO_PORT}/minio/health/live" >/dev/null
curl -fsS "http://127.0.0.1:${NEO4J_HTTP_PORT}" >/dev/null
curl -fsS "http://127.0.0.1:${REALTIME_PORT}/health" >/dev/null

echo "[smoke] ok: db + minio + neo4j + realtime" >&2
