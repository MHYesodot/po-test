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

load_dotenv_if_present() {
  local dotenv_file=""
  if [[ -f "$ROOT_DIR/.env" ]]; then
    dotenv_file="$ROOT_DIR/.env"
  elif [[ -f "$ROOT_DIR/apps/web/.env" ]]; then
    dotenv_file="$ROOT_DIR/apps/web/.env"
  fi

  if [[ -n "$dotenv_file" ]]; then
    set -a
    # shellcheck disable=SC1090
    source "$dotenv_file"
    set +a
  fi
}

generate_ephemeral_secret() {
  # 64 hex chars (~256-bit) from /dev/urandom; avoids extra deps like openssl.
  # Use `od -N` to avoid SIGPIPE under `set -euo pipefail`.
  od -An -N32 -tx1 /dev/urandom | tr -d ' \n'
}

if ! docker compose version >/dev/null 2>&1; then
  echo "ERROR: docker compose (v2) is required" >&2
  exit 1
fi

if [[ -z "${GH_AUTH_INTERNAL_API_KEY:-}" || -z "${GH_AUTH_JWT_SECRET:-}" ]]; then
  load_dotenv_if_present
fi

# For metrics-as-logs assertions we need request logs. Keep default CI output
# quiet by allowing an override, but default to info for this smoke.
export GH_LOG_LEVEL="${GH_LOG_LEVEL:-info}"

if [[ -z "${CI:-}" ]] && [[ "${SMOKE_STRICT_SECRETS:-0}" != "1" ]]; then
  echo "[smoke] using ephemeral internal secrets for local run (set SMOKE_STRICT_SECRETS=1 to disable)" >&2
  export GH_AUTH_INTERNAL_API_KEY GH_AUTH_JWT_SECRET
  GH_AUTH_INTERNAL_API_KEY="$(generate_ephemeral_secret)"
  GH_AUTH_JWT_SECRET="$(generate_ephemeral_secret)"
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

get_host_port() {
  local service="$1"
  local target_port="$2"
  local deadline=$((SECONDS + TIMEOUT_SECS))

  while (( SECONDS < deadline )); do
    local mapping
    if mapping="$(docker compose -f "$COMPOSE_FILE" port "$service" "$target_port" 2>/dev/null)"; then
      if [[ -n "$mapping" ]]; then
        # mapping looks like: 127.0.0.1:49157
        echo "$mapping" | awk -F: '{print $NF}'
        return 0
      fi
    fi
    sleep "$SLEEP_SECS"
  done

  echo "ERROR: timeout waiting for published port for ${service}:${target_port}" >&2
  return 1
}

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

gh_metadata_port="$(get_host_port gh-metadata 7101)"
gh_auth_port="$(get_host_port gh-auth 7102)"
gh_storage_port="$(get_host_port gh-storage 7104)"
gh_router_port="$(get_host_port gh-router 7103)"
gh_browse_port="$(get_host_port gh-browse 7105)"

echo "[smoke] published ports: metadata=${gh_metadata_port} auth=${gh_auth_port} storage=${gh_storage_port} router=${gh_router_port} browse=${gh_browse_port}" >&2

wait_for_ok "http://127.0.0.1:${gh_metadata_port}/healthz"
wait_for_ok "http://127.0.0.1:${gh_auth_port}/healthz"
wait_for_ok "http://127.0.0.1:${gh_storage_port}/healthz"
wait_for_ok "http://127.0.0.1:${gh_router_port}/healthz"
wait_for_ok "http://127.0.0.1:${gh_browse_port}/healthz"

wait_for_log_token() {
  local service="$1"
  local token="$2"
  local deadline=$((SECONDS + 30))

  while (( SECONDS < deadline )); do
    if docker compose -f "$COMPOSE_FILE" logs --no-color --tail 300 "$service" 2>/dev/null | tr -d '\r' | grep -F "$token" >/dev/null; then
      return 0
    fi
    sleep "$SLEEP_SECS"
  done

  echo "ERROR: expected to find token in ${service} logs" >&2
  echo "token: ${token}" >&2
  echo "--- ${service} logs (tail) ---" >&2
  docker compose -f "$COMPOSE_FILE" logs --no-color --tail 200 "$service" 2>/dev/null || true
  return 1
}

metric_token='"event":"metric.http_requests_total"'
wait_for_log_token gh-metadata "$metric_token"
wait_for_log_token gh-auth "$metric_token"
wait_for_log_token gh-storage "$metric_token"
wait_for_log_token gh-router "$metric_token"
wait_for_log_token gh-browse "$metric_token"

echo "[smoke] ok: gh-auth + gh-metadata + gh-router + gh-storage + gh-browse" >&2
