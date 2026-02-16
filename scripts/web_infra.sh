#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="$ROOT_DIR/docker-compose.yml"

usage() {
  cat <<'EOF'
Usage: bash scripts/web_infra.sh <up|down|logs> [args]

Canonical control-plane for the web infra docker-compose stack.

Commands:
  up [--db-only]         Start web infra services (db/minio/neo4j/realtime)
  down                   Stop web infra services
  logs [service]         Follow logs (optionally for a single service)

Environment:
  POSTGRES_PORT          Host port to bind postgres to (default: 5433)
  NEO4J_HTTP_PORT        Host port to bind neo4j http to (default: 7475)
  NEO4J_BOLT_PORT        Host port to bind neo4j bolt to (default: 7688)
EOF
}

cmd="${1:-}"
if [[ -z "$cmd" || "$cmd" == "--help" || "$cmd" == "-h" ]]; then
  usage
  exit 0
fi
shift || true

command -v docker >/dev/null 2>&1 || {
  echo "ERROR: Docker is required (install Docker + Docker Compose)." >&2
  exit 1
}

if ! docker compose version >/dev/null 2>&1; then
  echo "ERROR: docker compose is required (Docker Compose v2)." >&2
  exit 1
fi

POSTGRES_PORT="${POSTGRES_PORT:-5433}"
NEO4J_HTTP_PORT="${NEO4J_HTTP_PORT:-7475}"
NEO4J_BOLT_PORT="${NEO4J_BOLT_PORT:-7688}"
export POSTGRES_PORT NEO4J_HTTP_PORT NEO4J_BOLT_PORT

case "$cmd" in
  up)
    db_only="0"
    if [[ "${1:-}" == "--db-only" ]]; then
      db_only="1"
      shift
    fi
    if [[ ${#@} -gt 0 ]]; then
      echo "ERROR: unknown args for up: $*" >&2
      usage >&2
      exit 2
    fi

    if [[ "$db_only" == "1" ]]; then
      docker compose -f "$COMPOSE_FILE" up -d db
    else
      docker compose -f "$COMPOSE_FILE" up -d db minio minio-init neo4j realtime
    fi
    ;;

  down)
    if [[ ${#@} -gt 0 ]]; then
      echo "ERROR: unknown args for down: $*" >&2
      usage >&2
      exit 2
    fi
    docker compose -f "$COMPOSE_FILE" down
    ;;

  logs)
    service="${1:-}"
    if [[ ${#@} -gt 1 ]]; then
      echo "ERROR: too many args for logs: $*" >&2
      usage >&2
      exit 2
    fi
    if [[ -n "$service" ]]; then
      docker compose -f "$COMPOSE_FILE" logs -f "$service"
    else
      docker compose -f "$COMPOSE_FILE" logs -f
    fi
    ;;

  *)
    echo "ERROR: unknown command: $cmd" >&2
    usage >&2
    exit 2
    ;;
esac
