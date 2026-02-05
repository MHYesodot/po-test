#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

load_env_if_present() {
  local f="$1"
  if [[ -f "$f" ]]; then
    set -a
    # shellcheck disable=SC1090
    source "$f"
    set +a
  fi
}

# Prefer the web app's .env for port overrides (NEO4J_*, POSTGRES_PORT, etc.)
load_env_if_present "$ROOT_DIR/apps/web/.env"

# ---- Web stack defaults (match scripts/dev.sh + apps/web/package.json) ----
WEB_URL="${WEB_URL:-http://localhost:3000}"
REALTIME_PORT="${REALTIME_PORT:-8787}"
POSTGRES_PORT="${POSTGRES_PORT:-5433}"
MINIO_PORT="${MINIO_PORT:-9000}"
MINIO_CONSOLE_PORT="${MINIO_CONSOLE_PORT:-9001}"
NEO4J_HTTP_PORT="${NEO4J_HTTP_PORT:-7475}"
NEO4J_BOLT_PORT="${NEO4J_BOLT_PORT:-7688}"

# ---- git-hosting defaults (match git-hosting/infra/docker-compose.yml) ----
GH_POSTGRES_PORT="${GH_POSTGRES_PORT:-5440}"
GH_REDIS_PORT="${GH_REDIS_PORT:-6385}"
GH_NATS_PORT="${GH_NATS_PORT:-4225}"
GH_NATS_MONITOR_PORT="${GH_NATS_MONITOR_PORT:-8225}"
GH_MINIO_PORT="${GH_MINIO_PORT:-9010}"
GH_MINIO_CONSOLE_PORT="${GH_MINIO_CONSOLE_PORT:-9011}"

cat <<EOF
Portfolio Network (web stack)
- Web app:            ${WEB_URL}
- Realtime health:    http://localhost:${REALTIME_PORT}/health
- Postgres:           localhost:${POSTGRES_PORT}
- MinIO S3 API:       http://localhost:${MINIO_PORT}
- MinIO console:      http://localhost:${MINIO_CONSOLE_PORT}
- Neo4j browser:      http://localhost:${NEO4J_HTTP_PORT}
- Neo4j bolt:         bolt://localhost:${NEO4J_BOLT_PORT}

Git-hosting (blueprint stack)
- Postgres:           localhost:${GH_POSTGRES_PORT}
- Redis:              localhost:${GH_REDIS_PORT}
- NATS:               localhost:${GH_NATS_PORT}
- NATS monitor:       http://localhost:${GH_NATS_MONITOR_PORT}/varz
- MinIO S3 API:       http://localhost:${GH_MINIO_PORT}
- MinIO console:      http://localhost:${GH_MINIO_CONSOLE_PORT}

Git-hosting services health (started via: bash scripts/dev.sh)
- metadata:           http://localhost:7101/healthz
- auth:               http://localhost:7102/healthz
- router:             http://localhost:7103/healthz
- storage:            http://localhost:7104/healthz
- browse:             http://localhost:7105/healthz
EOF
