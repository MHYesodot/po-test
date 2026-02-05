#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

MODE="all"

usage() {
  cat <<'EOF'
Usage: bash scripts/status.sh [--web-only|--git-hosting-only] [--help]

Checks health endpoints for the local dev stack.

Modes:
  --web-only         Check portfolio-network services (realtime, minio, neo4j)
  --git-hosting-only Check git-hosting services (7101-7105 + NATS monitor + MinIO)
  --help             Show this help
EOF
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  usage
  exit 0
fi

if [[ "${1:-}" == "--web-only" ]]; then
  MODE="web"
  shift
elif [[ "${1:-}" == "--git-hosting-only" ]]; then
  MODE="git"
  shift
fi

if [[ ${#@} -gt 0 ]]; then
  echo "ERROR: unknown args: $*" >&2
  usage >&2
  exit 2
fi

load_env_if_present() {
  local f="$1"
  if [[ -f "$f" ]]; then
    set -a
    # shellcheck disable=SC1090
    source "$f"
    set +a
  fi
}

load_env_if_present "$ROOT_DIR/apps/web/.env"

REALTIME_PORT="${REALTIME_PORT:-8787}"
MINIO_PORT="${MINIO_PORT:-9000}"
NEO4J_HTTP_PORT="${NEO4J_HTTP_PORT:-7475}"

GH_NATS_MONITOR_PORT="${GH_NATS_MONITOR_PORT:-8225}"
GH_MINIO_PORT="${GH_MINIO_PORT:-9010}"

ok=0
warn=0

check() {
  local label="$1"
  local url="$2"
  if curl -fsS "$url" >/dev/null 2>&1; then
    printf 'OK   %-24s %s\n' "$label" "$url"
    ok=$((ok + 1))
  else
    printf 'WARN %-24s %s\n' "$label" "$url"
    warn=$((warn + 1))
  fi
}

echo "== Local Dev Status =="

if [[ "$MODE" == "all" || "$MODE" == "web" ]]; then
  echo "\n[web stack]"
  check "realtime" "http://localhost:${REALTIME_PORT}/health"
  check "minio" "http://localhost:${MINIO_PORT}/minio/health/live"
  check "neo4j" "http://localhost:${NEO4J_HTTP_PORT}"
fi

if [[ "$MODE" == "all" || "$MODE" == "git" ]]; then
  echo "\n[git-hosting]"
  check "metadata" "http://localhost:7101/healthz"
  check "auth" "http://localhost:7102/healthz"
  check "router" "http://localhost:7103/healthz"
  check "storage" "http://localhost:7104/healthz"
  check "browse" "http://localhost:7105/healthz"
  check "nats monitor" "http://localhost:${GH_NATS_MONITOR_PORT}/varz"
  check "gh minio" "http://localhost:${GH_MINIO_PORT}/minio/health/live"
fi

echo "\nSummary: OK=${ok} WARN=${warn}"

# Non-zero exit if anything is down (useful for CI/local scripts)
if [[ "$warn" -gt 0 ]]; then
  exit 1
fi
