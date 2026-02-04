#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB_ENV="$ROOT_DIR/apps/web/.env"
GH_AUTH_ENV="$ROOT_DIR/git-hosting/services/auth/.env"
GH_METADATA_ENV="$ROOT_DIR/git-hosting/services/metadata/.env"
GH_BROWSE_ENV="$ROOT_DIR/git-hosting/services/browse/.env"

# shellcheck disable=SC1090
load_env_file() {
  local f="$1"
  if [[ -f "$f" ]]; then
    set -a
    # shellcheck disable=SC1090
    source "$f"
    set +a
    return 0
  fi
  return 1
}

fail=0

say() { printf '%s\n' "$*"; }

check_var() {
  local name="$1"
  local v="${!name-}"
  if [[ -z "${v// }" ]]; then
    say "FAIL: missing $name"
    fail=1
  else
    say "OK:   $name is set"
  fi
}

diff_keys() {
  local labelA="$1" valA="$2" labelB="$3" valB="$4" name="$5"
  if [[ -z "${valA// }" || -z "${valB// }" ]]; then
    return 0
  fi
  if [[ "$valA" != "$valB" ]]; then
    say "FAIL: $name mismatch ($labelA != $labelB)"
    say "      $labelA=$valA"
    say "      $labelB=$valB"
    fail=1
  else
    say "OK:   $name matches ($labelA == $labelB)"
  fi
}

check_url() {
  local name="$1" url="$2"
  if [[ -z "${url// }" ]]; then
    say "SKIP: $name (unset)"
    return
  fi
  if curl -fsS "$url" >/dev/null 2>&1; then
    say "OK:   $name reachable ($url)"
  else
    say "WARN: $name not reachable ($url)"
    fail=1
  fi
}

say "== Env preflight =="

if ! load_env_file "$WEB_ENV"; then
  say "FAIL: apps/web/.env not found ($WEB_ENV)"
  say "      Run: bash scripts/dev.sh (it will copy .env.example)"
  exit 2
fi

check_var DATABASE_URL
check_var NEXTAUTH_SECRET
check_var REALTIME_SECRET
check_var REALTIME_PUBLISH_SECRET
check_var GH_METADATA_BASE_URL
check_var GH_BROWSE_BASE_URL
check_var GH_AUTH_BASE_URL
check_var GH_AUTH_INTERNAL_API_KEY
check_var GH_AUTH_JWT_SECRET
check_var GH_STORAGE_INTERNAL_BASE_URL

WEB_INTERNAL_KEY="$GH_AUTH_INTERNAL_API_KEY"

# git-hosting service env files are created by scripts/dev.sh if missing, but check if present.
GH_AUTH_INTERNAL_KEY=""
if load_env_file "$GH_AUTH_ENV"; then
  GH_AUTH_INTERNAL_KEY="${INTERNAL_API_KEY-}"
  check_var INTERNAL_API_KEY
fi

GH_METADATA_INTERNAL_KEY=""
if load_env_file "$GH_METADATA_ENV"; then
  GH_METADATA_INTERNAL_KEY="${INTERNAL_API_KEY-}"
  check_var INTERNAL_API_KEY
fi

GH_BROWSE_INTERNAL_KEY=""
if load_env_file "$GH_BROWSE_ENV"; then
  GH_BROWSE_INTERNAL_KEY="${INTERNAL_API_KEY-}"
  check_var INTERNAL_API_KEY
fi

# Compare keys if we have them.
diff_keys "apps/web GH_AUTH_INTERNAL_API_KEY" "$WEB_INTERNAL_KEY" "gh-auth INTERNAL_API_KEY" "$GH_AUTH_INTERNAL_KEY" "Internal API key"
diff_keys "apps/web GH_AUTH_INTERNAL_API_KEY" "$WEB_INTERNAL_KEY" "gh-metadata INTERNAL_API_KEY" "$GH_METADATA_INTERNAL_KEY" "Internal API key"
diff_keys "apps/web GH_AUTH_INTERNAL_API_KEY" "$WEB_INTERNAL_KEY" "gh-browse INTERNAL_API_KEY" "$GH_BROWSE_INTERNAL_KEY" "Internal API key"

say ""
if [[ "${PREFLIGHT_SKIP_CONNECTIVITY:-}" == "1" ]]; then
  say "== Connectivity preflight =="
  say "SKIP: connectivity checks disabled (PREFLIGHT_SKIP_CONNECTIVITY=1)"
else
  say "== Connectivity preflight =="

  check_url "Web realtime health" "http://localhost:8787/health"
  check_url "Web MinIO health" "http://localhost:9000/minio/health/live"
  check_url "Web Neo4j" "http://localhost:${NEO4J_HTTP_PORT:-7475}"

  check_url "gh-metadata health" "http://localhost:7101/healthz"
  check_url "gh-auth health" "http://localhost:7102/healthz"
  check_url "gh-router health" "http://localhost:7103/healthz"
  check_url "gh-storage health" "http://localhost:7104/healthz"
  check_url "gh-browse health" "http://localhost:7105/healthz"
fi

say ""
if [[ "$fail" -ne 0 ]]; then
  say "Preflight: FAIL (see messages above)"
  exit 1
fi

say "Preflight: OK"
