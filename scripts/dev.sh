#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB_DIR="$ROOT_DIR/apps/web"
GH_DIR="$ROOT_DIR/git-hosting"
GH_INFRA_COMPOSE="$GH_DIR/infra/docker-compose.yml"
GH_METADATA_DIR="$GH_DIR/services/metadata"
GH_AUTH_DIR="$GH_DIR/services/auth"
GH_ROUTER_DIR="$GH_DIR/services/router"
GH_STORAGE_DIR="$GH_DIR/services/storage"
GH_BROWSE_DIR="$GH_DIR/services/browse"
GH_PROVISIONER_DIR="$GH_DIR/services/provisioner"

BG_PIDS=()

MODE="all"
DETACH="0"

usage() {
  cat <<'EOF'
Usage: bash scripts/dev.sh [--git-hosting-only] [--detach] [--help]

Starts local dev stack.

Modes:
  --git-hosting-only   Start git-hosting infra + services only (no Next.js)
  --detach             Start services in background and exit (no interactive wait)
  --help               Show this help
EOF
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  usage
  exit 0
fi

if [[ "${1:-}" == "--git-hosting-only" ]]; then
  MODE="git-hosting-only"
  shift
fi

if [[ "${1:-}" == "--detach" ]]; then
  DETACH="1"
  shift
fi

if [[ ${#@} -gt 0 ]]; then
  echo "ERROR: unknown args: $*" >&2
  usage >&2
  exit 2
fi

PIDFILES=(
  "/tmp/gh-metadata.pid"
  "/tmp/gh-outbox.pid"
  "/tmp/gh-auth.pid"
  "/tmp/gh-router.pid"
  "/tmp/gh-storage.pid"
  "/tmp/gh-browse.pid"
  "/tmp/gh-provisioner.pid"
  "/tmp/web-next.pid"
)

cleanup() {
  if [[ ${#BG_PIDS[@]} -gt 0 ]]; then
    echo "Stopping background services..." >&2
  fi

  for pid in "${BG_PIDS[@]}"; do
    if kill -0 "$pid" >/dev/null 2>&1; then
      kill "$pid" >/dev/null 2>&1 || true
    fi
  done

  for f in "${PIDFILES[@]}"; do
    rm -f "$f" >/dev/null 2>&1 || true
  done
}

trap cleanup INT TERM

if [[ ! -d "$WEB_DIR" ]]; then
  echo "ERROR: apps/web not found at $WEB_DIR" >&2
  exit 1
fi

if [[ "${SKIP_PREFLIGHT:-}" != "1" ]]; then
  # Ensure web .env exists before preflight (preflight reads it).
  if [[ -f "$WEB_DIR/.env.example" && ! -f "$WEB_DIR/.env" ]]; then
    echo ".env not found; copying from .env.example (for preflight)" >&2
    cp "$WEB_DIR/.env.example" "$WEB_DIR/.env"
  fi

  echo "Running preflight (env validation)..." >&2
  PREFLIGHT_SKIP_CONNECTIVITY=1 bash "$ROOT_DIR/scripts/preflight.sh"
fi

command -v npm >/dev/null 2>&1 || {
  echo "ERROR: npm is required (install Node.js)." >&2
  exit 1
}

command -v docker >/dev/null 2>&1 || {
  echo "ERROR: Docker is required (install Docker + Docker Compose)." >&2
  exit 1
}

if ! docker compose version >/dev/null 2>&1; then
  echo "ERROR: docker compose is required (Docker Compose v2)." >&2
  exit 1
fi

if [[ -d "$GH_DIR" ]]; then
  echo "Starting git-hosting infra (Docker)..." >&2
  docker compose -f "$GH_INFRA_COMPOSE" up -d

  echo "Waiting for git-hosting Postgres health..." >&2
  GH_POSTGRES_USER="${GH_POSTGRES_USER:-gh}"
  GH_POSTGRES_DB="${GH_POSTGRES_DB:-gh_metadata}"
  for i in {1..30}; do
    if docker exec gh_platform_postgres pg_isready -U "$GH_POSTGRES_USER" -d "$GH_POSTGRES_DB" >/dev/null 2>&1; then
      break
    fi
    sleep 1
  done
  if ! docker exec gh_platform_postgres pg_isready -U "$GH_POSTGRES_USER" -d "$GH_POSTGRES_DB" >/dev/null 2>&1; then
    echo "ERROR: git-hosting Postgres did not become ready in time." >&2
    exit 1
  fi

  echo "Waiting for git-hosting MinIO health..." >&2
  GH_MINIO_PORT="${GH_MINIO_PORT:-9010}"
  for i in {1..30}; do
    if curl -fsS "http://localhost:${GH_MINIO_PORT}/minio/health/live" >/dev/null 2>&1; then
      break
    fi
    sleep 1
  done
  if ! curl -fsS "http://localhost:${GH_MINIO_PORT}/minio/health/live" >/dev/null 2>&1; then
    echo "ERROR: git-hosting MinIO did not become ready in time." >&2
    exit 1
  fi

  echo "Waiting for git-hosting NATS health..." >&2
  GH_NATS_MONITOR_PORT="${GH_NATS_MONITOR_PORT:-8225}"
  for i in {1..30}; do
    if curl -fsS "http://localhost:${GH_NATS_MONITOR_PORT}/varz" >/dev/null 2>&1; then
      break
    fi
    sleep 1
  done
  if ! curl -fsS "http://localhost:${GH_NATS_MONITOR_PORT}/varz" >/dev/null 2>&1; then
    echo "ERROR: git-hosting NATS did not become ready in time." >&2
    exit 1
  fi

  if [[ -d "$GH_METADATA_DIR" ]]; then
    echo "Bootstrapping git-hosting metadata service..." >&2
    cd "$GH_METADATA_DIR"

    if [[ ! -f .env ]]; then
      echo "git-hosting metadata .env not found; copying from .env.example" >&2
      cp .env.example .env
    fi

    npm install
    npx prisma generate
    echo "Applying Prisma migrations (non-interactive)..." >&2
    if ! npx prisma migrate deploy; then
      echo "ERROR: Prisma migrate deploy failed for git-hosting metadata." >&2
      echo "If you changed schema.prisma, create a migration explicitly:" >&2
      echo "  cd $GH_METADATA_DIR && npx prisma migrate dev --name <migration_name>" >&2
      exit 1
    fi

    echo "Starting git-hosting metadata service..." >&2
    (npm run dev >/tmp/gh-metadata.log 2>&1) &
    BG_PIDS+=("$!")
    echo "$!" >/tmp/gh-metadata.pid

    echo "Starting git-hosting outbox worker..." >&2
    (npm run worker:outbox >/tmp/gh-outbox.log 2>&1) &
    BG_PIDS+=("$!")
    echo "$!" >/tmp/gh-outbox.pid

    echo "Waiting for git-hosting metadata health..." >&2
    for i in {1..30}; do
      if curl -fsS http://localhost:7101/healthz >/dev/null 2>&1; then
        break
      fi
      sleep 1
    done
    if ! curl -fsS http://localhost:7101/healthz >/dev/null 2>&1; then
      echo "ERROR: git-hosting metadata did not become ready in time." >&2
      echo "Logs: tail -n 200 /tmp/gh-metadata.log" >&2
      echo "Logs: tail -n 200 /tmp/gh-outbox.log" >&2
      exit 1
    fi

    cd "$WEB_DIR"
  fi

  if [[ -d "$GH_AUTH_DIR" ]]; then
    echo "Bootstrapping git-hosting auth service..." >&2
    cd "$GH_AUTH_DIR"

    if [[ ! -f .env ]]; then
      echo "git-hosting auth .env not found; copying from .env.example" >&2
      cp .env.example .env
    fi

    npm install
    npx prisma generate
    echo "Applying Prisma migrations (non-interactive)..." >&2
    if ! npx prisma migrate deploy; then
      echo "ERROR: Prisma migrate deploy failed for git-hosting auth." >&2
      echo "If you changed schema.prisma, create a migration explicitly:" >&2
      echo "  cd $GH_AUTH_DIR && npx prisma migrate dev --name <migration_name>" >&2
      exit 1
    fi

    echo "Starting git-hosting auth service..." >&2
    (npm run dev >/tmp/gh-auth.log 2>&1) &
    BG_PIDS+=("$!")
    echo "$!" >/tmp/gh-auth.pid

    echo "Waiting for git-hosting auth health..." >&2
    for i in {1..30}; do
      if curl -fsS http://localhost:7102/healthz >/dev/null 2>&1; then
        break
      fi
      sleep 1
    done
    if ! curl -fsS http://localhost:7102/healthz >/dev/null 2>&1; then
      echo "ERROR: git-hosting auth did not become ready in time." >&2
      echo "Logs: tail -n 200 /tmp/gh-auth.log" >&2
      exit 1
    fi
  fi

  if [[ -d "$GH_ROUTER_DIR" ]]; then
    echo "Bootstrapping git-hosting router service..." >&2
    cd "$GH_ROUTER_DIR"

    if [[ ! -f .env ]]; then
      echo "git-hosting router .env not found; copying from .env.example" >&2
      cp .env.example .env
    fi

    npm install

    echo "Starting git-hosting router service..." >&2
    (npm run dev >/tmp/gh-router.log 2>&1) &
    BG_PIDS+=("$!")
    echo "$!" >/tmp/gh-router.pid

    echo "Waiting for git-hosting router health..." >&2
    for i in {1..30}; do
      if curl -fsS http://localhost:7103/healthz >/dev/null 2>&1; then
        break
      fi
      sleep 1
    done
    if ! curl -fsS http://localhost:7103/healthz >/dev/null 2>&1; then
      echo "ERROR: git-hosting router did not become ready in time." >&2
      echo "Logs: tail -n 200 /tmp/gh-router.log" >&2
      exit 1
    fi
  fi

  if [[ -d "$GH_STORAGE_DIR" ]]; then
    echo "Bootstrapping git-hosting storage service..." >&2
    cd "$GH_STORAGE_DIR"

    if [[ ! -f .env ]]; then
      echo "git-hosting storage .env not found; copying from .env.example" >&2
      cp .env.example .env
    fi

    npm install

    echo "Starting git-hosting storage service..." >&2
    (npm run dev >/tmp/gh-storage.log 2>&1) &
    BG_PIDS+=("$!")
    echo "$!" >/tmp/gh-storage.pid

    echo "Waiting for git-hosting storage health..." >&2
    for i in {1..30}; do
      if curl -fsS http://localhost:7104/healthz >/dev/null 2>&1; then
        break
      fi
      sleep 1
    done
    if ! curl -fsS http://localhost:7104/healthz >/dev/null 2>&1; then
      echo "ERROR: git-hosting storage did not become ready in time." >&2
      echo "Logs: tail -n 200 /tmp/gh-storage.log" >&2
      exit 1
    fi
  fi

  if [[ -d "$GH_BROWSE_DIR" ]]; then
    echo "Bootstrapping git-hosting browse service..." >&2
    cd "$GH_BROWSE_DIR"

    if [[ ! -f .env ]]; then
      echo "git-hosting browse .env not found; copying from .env.example" >&2
      cp .env.example .env
    fi

    npm install

    echo "Starting git-hosting browse service..." >&2
    (npm run dev >/tmp/gh-browse.log 2>&1) &
    BG_PIDS+=("$!")
    echo "$!" >/tmp/gh-browse.pid

    echo "Waiting for git-hosting browse health..." >&2
    for i in {1..30}; do
      if curl -fsS http://localhost:7105/healthz >/dev/null 2>&1; then
        break
      fi
      sleep 1
    done
    if ! curl -fsS http://localhost:7105/healthz >/dev/null 2>&1; then
      echo "ERROR: git-hosting browse did not become ready in time." >&2
      echo "Logs: tail -n 200 /tmp/gh-browse.log" >&2
      exit 1
    fi
  fi

  if [[ -d "$GH_PROVISIONER_DIR" ]]; then
    echo "Bootstrapping git-hosting provisioner..." >&2
    cd "$GH_PROVISIONER_DIR"

    if [[ ! -f .env ]]; then
      echo "git-hosting provisioner .env not found; copying from .env.example" >&2
      cp .env.example .env
    fi

    npm install

    echo "Starting git-hosting provisioner..." >&2
    (npm run dev >/tmp/gh-provisioner.log 2>&1) &
    BG_PIDS+=("$!")
    echo "$!" >/tmp/gh-provisioner.pid
  fi

  cd "$WEB_DIR"
fi

if [[ "$MODE" == "git-hosting-only" ]]; then
  echo "git-hosting stack is up." >&2
  echo "- metadata: http://localhost:7101/healthz" >&2
  echo "- auth:     http://localhost:7102/healthz" >&2
  echo "- router:   http://localhost:7103/healthz" >&2
  echo "- storage:  http://localhost:7104/healthz" >&2
  echo "- browse:   http://localhost:7105/healthz" >&2
  if [[ "$DETACH" == "1" ]]; then
    echo "Detached: services running in background." >&2
    echo "Logs: /tmp/gh-*.log" >&2
    exit 0
  fi
  echo "Press Ctrl+C to stop background services." >&2
  wait
fi

cd "$WEB_DIR"

if [[ ! -f .env ]]; then
  echo ".env not found; copying from .env.example" >&2
  cp .env.example .env
fi

# Load .env so we can honor port overrides (e.g. NEO4J_HTTP_PORT)
set -a
source .env
set +a

WEB_PORT="${PORT:-3000}"
SKIP_NEXT_START="0"

is_port_listening() {
  local port="$1"
  ss -ltnH "sport = :$port" 2>/dev/null | grep -q .
}

# If Next dev already runs, don't fail or wait; just skip starting it again.
# If the lock is stale (no listener), remove it and proceed.
if [[ -f "$WEB_DIR/.next/dev/lock" ]]; then
  if is_port_listening "$WEB_PORT"; then
    echo "NOTE: Next dev appears to be already running on :$WEB_PORT (lock exists)." >&2
    echo "Skipping Next.js start; continuing with infra/migrations." >&2
    SKIP_NEXT_START="1"
  else
    echo "NOTE: Found stale Next dev lock (no listener on :$WEB_PORT); removing it." >&2
    rm -f "$WEB_DIR/.next/dev/lock" >/dev/null 2>&1 || true
  fi
fi

echo "Installing dependencies..." >&2
npm install

if [[ -d "$ROOT_DIR/apps/realtime" ]]; then
  echo "Installing realtime dependencies (host)..." >&2
  (cd "$ROOT_DIR/apps/realtime" && npm install)
fi

echo "Starting database (Docker)..." >&2
bash "$ROOT_DIR/scripts/web_infra.sh" up

echo "Waiting for database health..." >&2
for i in {1..30}; do
  if docker exec portfolio_network_db pg_isready -U postgres -d portfolio_network >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

if ! docker exec portfolio_network_db pg_isready -U postgres -d portfolio_network >/dev/null 2>&1; then
  echo "ERROR: Database did not become ready in time." >&2
  echo "Try: cd apps/web && npm run db:logs" >&2
  exit 1
fi

echo "Waiting for MinIO health..." >&2
for i in {1..30}; do
  if curl -fsS http://localhost:9000/minio/health/live >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

if ! curl -fsS http://localhost:9000/minio/health/live >/dev/null 2>&1; then
  echo "ERROR: MinIO did not become ready in time." >&2
  exit 1
fi

echo "Waiting for Neo4j health..." >&2
NEO4J_HTTP_PORT="${NEO4J_HTTP_PORT:-7475}"
for i in {1..45}; do
  if curl -fsS "http://localhost:${NEO4J_HTTP_PORT}" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

if ! curl -fsS "http://localhost:${NEO4J_HTTP_PORT}" >/dev/null 2>&1; then
  echo "ERROR: Neo4j did not become ready in time." >&2
  exit 1
fi

echo "Waiting for Realtime health..." >&2
for i in {1..30}; do
  if curl -fsS http://localhost:8787/health >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

if ! curl -fsS http://localhost:8787/health >/dev/null 2>&1; then
  echo "ERROR: Realtime service did not become ready in time." >&2
  echo "Try: cd apps/web && npm run infra:logs" >&2
  exit 1
fi

echo "Applying Prisma migrations (non-interactive)..." >&2
if ! npx prisma migrate deploy; then
  echo "ERROR: Prisma migrate deploy failed for apps/web." >&2
  echo "If you changed schema.prisma, create a migration explicitly:" >&2
  echo "  cd $WEB_DIR && npx prisma migrate dev --name <migration_name>" >&2
  exit 1
fi

echo "Generating Prisma client..." >&2
npx prisma generate

echo "Starting Next.js dev server..." >&2
if [[ "$SKIP_NEXT_START" == "1" ]]; then
  echo "Next.js dev already running on :$WEB_PORT; not starting another instance." >&2
  if [[ "$DETACH" == "1" ]]; then
    echo "Detached: services are running in background." >&2
    echo "Logs: /tmp/gh-*.log" >&2
    exit 0
  fi
  wait
fi

if is_port_listening "$WEB_PORT"; then
  echo "ERROR: Port :$WEB_PORT is already in use; cannot start Next.js dev." >&2
  echo "Stop the process using :$WEB_PORT or set PORT in apps/web/.env (then rerun)." >&2
  exit 1
fi

if [[ "$DETACH" == "1" ]]; then
  (nohup npm run dev >/tmp/web-next.log 2>&1) &
  BG_PIDS+=("$!")
  echo "$!" >/tmp/web-next.pid
  echo "Detached: Next.js is starting in background." >&2
  echo "Logs: /tmp/web-next.log" >&2
  exit 0
fi

npm run dev
