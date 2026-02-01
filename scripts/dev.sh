#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB_DIR="$ROOT_DIR/apps/web"

if [[ ! -d "$WEB_DIR" ]]; then
  echo "ERROR: apps/web not found at $WEB_DIR" >&2
  exit 1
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

cd "$WEB_DIR"

if [[ ! -f .env ]]; then
  echo ".env not found; copying from .env.example" >&2
  cp .env.example .env
fi

# Load .env so we can honor port overrides (e.g. NEO4J_HTTP_PORT)
set -a
source .env
set +a

echo "Installing dependencies..." >&2
npm install

echo "Starting database (Docker)..." >&2
npm run infra:up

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
  if curl -fsS https://exciting-anywhere-sleeve-greetings.trycloudflare.com:9000/minio/health/live >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

if ! curl -fsS https://exciting-anywhere-sleeve-greetings.trycloudflare.com:9000/minio/health/live >/dev/null 2>&1; then
  echo "ERROR: MinIO did not become ready in time." >&2
  exit 1
fi

echo "Waiting for Neo4j health..." >&2
NEO4J_HTTP_PORT="${NEO4J_HTTP_PORT:-7475}"
for i in {1..45}; do
  if curl -fsS "https://exciting-anywhere-sleeve-greetings.trycloudflare.com:${NEO4J_HTTP_PORT}" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

if ! curl -fsS "https://exciting-anywhere-sleeve-greetings.trycloudflare.com:${NEO4J_HTTP_PORT}" >/dev/null 2>&1; then
  echo "ERROR: Neo4j did not become ready in time." >&2
  exit 1
fi

echo "Waiting for Realtime health..." >&2
for i in {1..30}; do
  if curl -fsS https://exciting-anywhere-sleeve-greetings.trycloudflare.com:8787/health >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

if ! curl -fsS https://exciting-anywhere-sleeve-greetings.trycloudflare.com:8787/health >/dev/null 2>&1; then
  echo "ERROR: Realtime service did not become ready in time." >&2
  echo "Try: cd apps/web && npm run infra:logs" >&2
  exit 1
fi

echo "Applying Prisma migrations..." >&2
npx prisma migrate dev --name dev

echo "Generating Prisma client..." >&2
npx prisma generate

echo "Starting Next.js dev server..." >&2
npm run dev
