#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/docker-compose.git-hosting.ci-smoke.yml}"

TIMEOUT_SECS="${TIMEOUT_SECS:-240}"
SLEEP_SECS="${SLEEP_SECS:-1}"

need() {
  command -v "$1" >/dev/null 2>&1 || {
    echo "ERROR: missing required command: $1" >&2
    exit 1
  }
}

need docker
need curl
need git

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
  od -An -N32 -tx1 /dev/urandom | tr -d ' \n'
}

if ! docker compose version >/dev/null 2>&1; then
  echo "ERROR: docker compose (v2) is required" >&2
  exit 1
fi

if [[ -z "${GH_AUTH_INTERNAL_API_KEY:-}" || -z "${GH_AUTH_JWT_SECRET:-}" ]]; then
  load_dotenv_if_present
fi

# For structured log assertions we need request logs. Keep default CI output quiet
# by allowing an override, but default to info for this smoke.
export GH_LOG_LEVEL="${GH_LOG_LEVEL:-info}"

if [[ -z "${CI:-}" ]] && [[ "${SMOKE_STRICT_SECRETS:-0}" != "1" ]]; then
  echo "[flow-smoke] using ephemeral internal secrets for local run (set SMOKE_STRICT_SECRETS=1 to disable)" >&2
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

echo "[flow-smoke] bringing up git-hosting services (build)" >&2
docker compose -f "$COMPOSE_FILE" up -d --build

get_host_port() {
  local service="$1"
  local target_port="$2"
  local deadline=$((SECONDS + TIMEOUT_SECS))

  while (( SECONDS < deadline )); do
    local mapping
    if mapping="$(docker compose -f "$COMPOSE_FILE" port "$service" "$target_port" 2>/dev/null)"; then
      if [[ -n "$mapping" ]]; then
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

metadata_port="$(get_host_port gh-metadata 7101)"
auth_port="$(get_host_port gh-auth 7102)"
storage_port="$(get_host_port gh-storage 7104)"
router_port="$(get_host_port gh-router 7103)"
browse_port="$(get_host_port gh-browse 7105)"

wait_for_ok "http://127.0.0.1:${metadata_port}/healthz"
wait_for_ok "http://127.0.0.1:${auth_port}/healthz"
wait_for_ok "http://127.0.0.1:${storage_port}/healthz"
wait_for_ok "http://127.0.0.1:${router_port}/healthz"
wait_for_ok "http://127.0.0.1:${browse_port}/healthz"

echo "[flow-smoke] ports: metadata=${metadata_port} auth=${auth_port} storage=${storage_port} router=${router_port} browse=${browse_port}" >&2

# Correlation-id propagation: services must echo x-correlation-id.
corr_id="flow-smoke-corr-${RANDOM}-${RANDOM}"
tmp_corr_headers="$(mktemp)"
trap 'rm -f "$tmp_corr_headers"' RETURN

corr_code="$(
  curl -sS -o /dev/null -D "$tmp_corr_headers" -w '%{http_code}' \
    -H 'accept: application/json' \
    -H "x-correlation-id: ${corr_id}" \
    "http://127.0.0.1:${router_port}/healthz" || true
)"

if [[ "$corr_code" != "200" ]]; then
  echo "ERROR: expected 200 from router /healthz for correlation-id check; got ${corr_code}" >&2
  echo "--- response headers ---" >&2
  cat "$tmp_corr_headers" >&2 || true
  exit 1
fi

if ! tr -d '\r' < "$tmp_corr_headers" | grep -qi "^x-correlation-id: ${corr_id}$"; then
  echo "ERROR: expected x-correlation-id echoed back by router" >&2
  echo "expected: ${corr_id}" >&2
  echo "--- response headers ---" >&2
  cat "$tmp_corr_headers" >&2 || true
  exit 1
fi

# Correlation-id structured logs: correlation_id must appear in JSON logs.
# Hit each service once with the same id, then assert it appears in container logs.
curl -fsS -o /dev/null -H 'accept: application/json' -H "x-correlation-id: ${corr_id}" "http://127.0.0.1:${metadata_port}/healthz"
curl -fsS -o /dev/null -H 'accept: application/json' -H "x-correlation-id: ${corr_id}" "http://127.0.0.1:${auth_port}/healthz"
curl -fsS -o /dev/null -H 'accept: application/json' -H "x-correlation-id: ${corr_id}" "http://127.0.0.1:${storage_port}/healthz"
curl -fsS -o /dev/null -H 'accept: application/json' -H "x-correlation-id: ${corr_id}" "http://127.0.0.1:${router_port}/healthz"
curl -fsS -o /dev/null -H 'accept: application/json' -H "x-correlation-id: ${corr_id}" "http://127.0.0.1:${browse_port}/healthz"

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
  expected_env="$(get_container_env_var gh-auth ENV || true)"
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

wait_for_structured_request_log gh-metadata "git-metadata"
wait_for_structured_request_log gh-auth "git-auth"
wait_for_structured_request_log gh-storage "git-storage"
wait_for_structured_request_log gh-router "git-router"
wait_for_structured_request_log gh-browse "git-browse"

# Use a deterministic owner user and a unique repo name.
owner_id="u_smoke_1"
owner_handle="smoke-user"
repo_name="smoke-repo-${RANDOM}-${RANDOM}"

# 1) Create repo metadata (internal-only)
create_repo_json=$(
  curl -fsS "http://127.0.0.1:${metadata_port}/repos" \
    -H 'content-type: application/json' \
    -H 'accept: application/json' \
    -H "x-internal-api-key: ${GH_AUTH_INTERNAL_API_KEY}" \
    -d "{\"ownerType\":\"USER\",\"ownerId\":\"${owner_id}\",\"ownerHandle\":\"${owner_handle}\",\"name\":\"${repo_name}\",\"visibility\":\"PRIVATE\",\"actorUserId\":\"${owner_id}\",\"actorUserHandle\":\"${owner_handle}\"}"
)

repo_id="$(printf '%s' "$create_repo_json" | sed -n 's/.*"repo"[ ]*:[ ]*{[^}]*"id"[ ]*:[ ]*"\([^"]*\)".*/\1/p')"
if [[ -z "$repo_id" ]]; then
  echo "ERROR: failed to parse repo id from metadata response" >&2
  echo "$create_repo_json" | head -c 600 >&2 || true
  echo >&2
  exit 1
fi

echo "[flow-smoke] created repo: id=${repo_id} owner=${owner_handle} name=${repo_name}" >&2

# 2) Ask router to compute a route (this also best-effort initializes storage)
curl -fsS "http://127.0.0.1:${router_port}/route/${repo_id}" -H 'accept: application/json' >/dev/null

# 3) Create PAT for the owner (internal-only). Token returned only once.
create_pat_json=$(
  curl -fsS "http://127.0.0.1:${auth_port}/pats" \
    -H 'content-type: application/json' \
    -H 'accept: application/json' \
    -H "x-internal-api-key: ${GH_AUTH_INTERNAL_API_KEY}" \
    -d "{\"userId\":\"${owner_id}\",\"userHandle\":\"${owner_handle}\",\"name\":\"ci-flow-smoke\",\"scopes\":[\"REPO_WRITE\"]}"
)

pat_token="$(printf '%s' "$create_pat_json" | sed -n 's/.*"token"[ ]*:[ ]*"\([^"]*\)".*/\1/p')"
if [[ -z "$pat_token" ]]; then
  echo "ERROR: failed to parse PAT token from auth response" >&2
  echo "$create_pat_json" | head -c 600 >&2 || true
  echo >&2
  exit 1
fi

remote_url="http://127.0.0.1:${storage_port}/git/${owner_handle}/${repo_name}.git"

# 3.5) Negative test: internal identity headers must be ignored unless the internal API key is valid.
# Without x-internal-api-key, x-internal-user-id must not bypass auth.
tmp_headers="$(mktemp)"
tmp_body="$(mktemp)"
trap 'rm -f "$tmp_headers" "$tmp_body"' RETURN

unauth_url="${remote_url}/info/refs?service=git-upload-pack"
unauth_code="$(
  curl -sS -o "$tmp_body" -D "$tmp_headers" -w '%{http_code}' \
    -H "x-internal-user-id: ${owner_id}" \
    "$unauth_url" || true
)"

if [[ "$unauth_code" != "401" ]]; then
  echo "ERROR: expected 401 when sending x-internal-user-id without internal key; got ${unauth_code}" >&2
  echo "url: $unauth_url" >&2
  echo "--- response headers ---" >&2
  cat "$tmp_headers" >&2 || true
  echo "--- response body (head) ---" >&2
  head -c 400 "$tmp_body" >&2 || true
  echo >&2
  exit 1
fi

if ! grep -qi '^www-authenticate: Basic realm="Codeza Git"' "$tmp_headers"; then
  echo "ERROR: expected WWW-Authenticate header on 401 for git smart http" >&2
  echo "--- response headers ---" >&2
  cat "$tmp_headers" >&2 || true
  exit 1
fi

# Also ensure an invalid internal API key does not make internal identity headers trusted.
tmp_headers_bad="$(mktemp)"
tmp_body_bad="$(mktemp)"
trap 'rm -f "$tmp_headers" "$tmp_body" "$tmp_headers_bad" "$tmp_body_bad"' RETURN

unauth_code_bad="$(
  curl -sS -o "$tmp_body_bad" -D "$tmp_headers_bad" -w '%{http_code}' \
    -H "x-internal-user-id: ${owner_id}" \
    -H "x-internal-api-key: invalid-key" \
    "$unauth_url" || true
)"

if [[ "$unauth_code_bad" != "401" ]]; then
  echo "ERROR: expected 401 when sending x-internal-user-id with invalid internal key; got ${unauth_code_bad}" >&2
  echo "url: $unauth_url" >&2
  echo "--- response headers ---" >&2
  cat "$tmp_headers_bad" >&2 || true
  echo "--- response body (head) ---" >&2
  head -c 400 "$tmp_body_bad" >&2 || true
  echo >&2
  exit 1
fi

if ! grep -qi '^www-authenticate: Basic realm="Codeza Git"' "$tmp_headers_bad"; then
  echo "ERROR: expected WWW-Authenticate header on 401 for git smart http (invalid internal key case)" >&2
  echo "--- response headers ---" >&2
  cat "$tmp_headers_bad" >&2 || true
  exit 1
fi

# 4) Create a local repo, commit, push via Git Smart HTTP
workdir="$(mktemp -d)"
trap 'rm -rf "$workdir"' RETURN

(
  cd "$workdir"
  git init -q
  git config user.email "ci@example.invalid"
  git config user.name "ci-flow-smoke"

  echo "hello" > README.md
  git add README.md
  git commit -q -m "init"

  git remote add origin "$remote_url"

  export GIT_TERMINAL_PROMPT=0

  # Use Authorization header (avoid embedding token in URL).
  git -c "http.extraheader=Authorization: Bearer ${pat_token}" push -q -u origin HEAD:main

  # Read path: clone into a second dir. (Remote HEAD symref may not be set yet.)
  git -c "http.extraheader=Authorization: Bearer ${pat_token}" clone -q --branch main "$remote_url" cloned

  test -f cloned/README.md
)

echo "[flow-smoke] ok: create repo + PAT + push + clone" >&2
