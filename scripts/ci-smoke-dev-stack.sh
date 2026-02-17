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

corr_id="smoke-corr-${RANDOM}-${RANDOM}"
curl -fsS -H "x-correlation-id: ${corr_id}" "http://127.0.0.1:${REALTIME_PORT}/health" >/dev/null

get_container_env_var() {
  local service="$1"
  local var_name="$2"

  local container_id
  container_id="$(docker compose -f "$COMPOSE_FILE" ps -q "$service" 2>/dev/null || true)"
  if [[ -z "$container_id" ]]; then
    return 1
  fi

  docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$container_id" 2>/dev/null \
    | awk -F= -v v="$var_name" '$1==v {print substr($0, length(v)+2); exit}'
}

expected_env="${EXPECTED_ENV:-}"
if [[ -z "$expected_env" ]]; then
  expected_env="$(get_container_env_var realtime ENV || true)"
fi
if [[ -z "$expected_env" ]]; then
  expected_env="ci"
fi

wait_for_structured_request_log() {
  local compose_service="$1"
  local expected_service_name="$2"
  local deadline=$((SECONDS + 30))

  local corr_token="\"correlation_id\":\"${corr_id}\""
  local service_token="\"service\":\"${expected_service_name}\""
  local env_token="\"env\":\"${expected_env}\""
  local ts_token="\"ts\":\""
  local level_token="\"level\":\"info\""

  while (( SECONDS < deadline )); do
    if docker compose -f "$COMPOSE_FILE" logs --no-color --tail 400 "$compose_service" 2>/dev/null \
      | tr -d '\r' \
      | grep -F "$corr_token" \
      | grep -F "$service_token" \
      | grep -F "$env_token" \
      | grep -F "$ts_token" \
      | grep -F "$level_token" >/dev/null; then
      return 0
    fi
    sleep "$SLEEP_SECS"
  done

  echo "ERROR: expected structured request log with platform fields in ${compose_service} logs" >&2
  echo "expected: ${corr_token} ${service_token} ${env_token} ${level_token} ${ts_token}..." >&2
  echo "--- ${compose_service} logs (tail) ---" >&2
  docker compose -f "$COMPOSE_FILE" logs --no-color --tail 250 "$compose_service" 2>/dev/null || true
  return 1
}

wait_for_structured_request_log realtime "realtime"

echo "[smoke] ok: db + minio + neo4j + realtime" >&2
