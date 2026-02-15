#!/usr/bin/env bash

set -euo pipefail

# Local CI-like smoke for the GitLab job `git-hosting:auth_golden_cases`.
#
# Spins up ephemeral Postgres + Redis in Docker and runs gh-auth + gh-metadata
# locally on alternate ports to avoid clobbering a running dev stack.

PG_NAME=${PG_NAME:-po_ci_gh_postgres}
REDIS_NAME=${REDIS_NAME:-po_ci_gh_redis}
NETWORK=${NETWORK:-po_ci_net}

PG_PORT=${PG_PORT:-54329}
REDIS_PORT=${REDIS_PORT:-6381}

AUTH_PORT=${AUTH_PORT:-17102}
META_PORT=${META_PORT:-17101}

export GH_AUTH_BASE_URL=${GH_AUTH_BASE_URL:-http://localhost:${AUTH_PORT}}
export GH_METADATA_BASE_URL=${GH_METADATA_BASE_URL:-http://localhost:${META_PORT}}
export GH_AUTH_INTERNAL_API_KEY=${GH_AUTH_INTERNAL_API_KEY:-ci-internal-api-key-012345}
export GH_AUTH_JWT_SECRET=${GH_AUTH_JWT_SECRET:-ci-jwt-secret-0123456789abcdef}

AUTH_PID=""
META_PID=""

AUTH_ENV_SRC="git-hosting/services/auth/.env"
META_ENV_SRC="git-hosting/services/metadata/.env"
AUTH_ENV_BAK=""
META_ENV_BAK=""

kill_by_port() {
  local port="$1"
  local pids
  pids=$(ss -ltnp "( sport = :${port} )" 2>/dev/null | sed -n 's/.*pid=\([0-9]\+\).*/\1/p' | sort -u | tr '\n' ' ')
  if [ -n "${pids}" ]; then
    # shellcheck disable=SC2086
    kill ${pids} >/dev/null 2>&1 || true
  fi
}

cleanup() {
  set +e
  echo "[cleanup] stopping node services"
  if [ -n "${AUTH_PID}" ]; then kill "${AUTH_PID}" >/dev/null 2>&1 || true; fi
  if [ -n "${META_PID}" ]; then kill "${META_PID}" >/dev/null 2>&1 || true; fi
  # npm can spawn child node processes; kill anything still listening.
  kill_by_port "${AUTH_PORT}" || true
  kill_by_port "${META_PORT}" || true

  echo "[cleanup] restoring local .env files"
  if [ -n "${AUTH_ENV_BAK}" ] && [ -f "${AUTH_ENV_BAK}" ]; then
    mv "${AUTH_ENV_BAK}" "${AUTH_ENV_SRC}" || true
  fi
  if [ -n "${META_ENV_BAK}" ] && [ -f "${META_ENV_BAK}" ]; then
    mv "${META_ENV_BAK}" "${META_ENV_SRC}" || true
  fi

  echo "[cleanup] removing containers"
  docker rm -f "${PG_NAME}" "${REDIS_NAME}" >/dev/null 2>&1 || true
  docker network rm "${NETWORK}" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "[env] temporarily disabling local .env files (to simulate CI)"
if [ -f "${AUTH_ENV_SRC}" ]; then
  AUTH_ENV_BAK="/tmp/po-ci-gh-auth.env.$$.bak"
  mv "${AUTH_ENV_SRC}" "${AUTH_ENV_BAK}"
fi
if [ -f "${META_ENV_SRC}" ]; then
  META_ENV_BAK="/tmp/po-ci-gh-metadata.env.$$.bak"
  mv "${META_ENV_SRC}" "${META_ENV_BAK}"
fi

echo "[check] ports free (${META_PORT}, ${AUTH_PORT})"
if ss -ltn "( sport = :${META_PORT} )" 2>/dev/null | grep -q LISTEN; then
  echo "ERROR: META_PORT ${META_PORT} already in use" >&2
  ss -ltnp "( sport = :${META_PORT} )" 2>/dev/null | cat >&2 || true
  exit 1
fi
if ss -ltn "( sport = :${AUTH_PORT} )" 2>/dev/null | grep -q LISTEN; then
  echo "ERROR: AUTH_PORT ${AUTH_PORT} already in use" >&2
  ss -ltnp "( sport = :${AUTH_PORT} )" 2>/dev/null | cat >&2 || true
  exit 1
fi

echo "[docker] creating network ${NETWORK}"
docker network create "${NETWORK}" >/dev/null 2>&1 || true

echo "[docker] starting postgres on :${PG_PORT}"
docker rm -f "${PG_NAME}" >/dev/null 2>&1 || true
docker run -d --name "${PG_NAME}" --network "${NETWORK}" \
  -e POSTGRES_USER=gh -e POSTGRES_PASSWORD=gh -e POSTGRES_DB=gh_metadata \
  -p "${PG_PORT}":5432 \
  postgres:16-alpine >/dev/null

echo "[docker] starting redis on :${REDIS_PORT}"
docker rm -f "${REDIS_NAME}" >/dev/null 2>&1 || true
docker run -d --name "${REDIS_NAME}" --network "${NETWORK}" \
  -p "${REDIS_PORT}":6379 \
  redis:7-alpine >/dev/null

echo "[wait] postgres ready"
for i in $(seq 1 60); do
  if docker exec "${PG_NAME}" pg_isready -U gh -d gh_metadata >/dev/null 2>&1; then
    break
  fi
  sleep 1
  if [ "${i}" -eq 60 ]; then
    echo "[wait] postgres not ready" >&2
    exit 1
  fi
done

echo "[wait] redis ready"
for i in $(seq 1 60); do
  if docker exec "${REDIS_NAME}" redis-cli ping 2>/dev/null | grep -q PONG; then
    break
  fi
  sleep 1
  if [ "${i}" -eq 60 ]; then
    echo "[wait] redis not ready" >&2
    exit 1
  fi
done

echo "[wait] host ports reachable"
for i in $(seq 1 30); do
  if nc -z 127.0.0.1 "${PG_PORT}" && nc -z 127.0.0.1 "${REDIS_PORT}"; then
    break
  fi
  sleep 1
  if [ "${i}" -eq 30 ]; then
    echo "[wait] host port mapping not reachable" >&2
    exit 1
  fi
done

echo "[auth] npm ci + migrate + start (port ${AUTH_PORT})"
pushd git-hosting/services/auth >/dev/null
npm ci --no-audit --no-fund >/dev/null
DATABASE_URL="postgresql://gh:gh@localhost:${PG_PORT}/gh_metadata?schema=auth" \
AUTH_JWT_SECRET="${GH_AUTH_JWT_SECRET}" \
INTERNAL_API_KEY="${GH_AUTH_INTERNAL_API_KEY}" \
METADATA_BASE_URL="${GH_METADATA_BASE_URL}" \
REDIS_URL="redis://127.0.0.1:${REDIS_PORT}" \
PORT="${AUTH_PORT}" \
LOG_LEVEL=warn \
npx prisma migrate deploy >/dev/null

DATABASE_URL="postgresql://gh:gh@localhost:${PG_PORT}/gh_metadata?schema=auth" \
AUTH_JWT_SECRET="${GH_AUTH_JWT_SECRET}" \
INTERNAL_API_KEY="${GH_AUTH_INTERNAL_API_KEY}" \
METADATA_BASE_URL="${GH_METADATA_BASE_URL}" \
REDIS_URL="redis://127.0.0.1:${REDIS_PORT}" \
PORT="${AUTH_PORT}" \
LOG_LEVEL=warn \
npm run start > /tmp/po-ci-gh-auth.log 2>&1 &
AUTH_PID=$!
popd >/dev/null

echo "[metadata] npm ci + migrate + start (port ${META_PORT})"
pushd git-hosting/services/metadata >/dev/null
npm ci --no-audit --no-fund >/dev/null
DATABASE_URL="postgresql://gh:gh@localhost:${PG_PORT}/gh_metadata?schema=public" \
AUTH_BASE_URL="${GH_AUTH_BASE_URL}" \
INTERNAL_API_KEY="${GH_AUTH_INTERNAL_API_KEY}" \
PORT="${META_PORT}" \
LOG_LEVEL=warn \
npx prisma migrate deploy >/dev/null

DATABASE_URL="postgresql://gh:gh@localhost:${PG_PORT}/gh_metadata?schema=public" \
AUTH_BASE_URL="${GH_AUTH_BASE_URL}" \
INTERNAL_API_KEY="${GH_AUTH_INTERNAL_API_KEY}" \
PORT="${META_PORT}" \
LOG_LEVEL=warn \
npm run start > /tmp/po-ci-gh-metadata.log 2>&1 &
META_PID=$!
popd >/dev/null

echo "[wait] /healthz"
AUTH_PORT="${AUTH_PORT}" META_PORT="${META_PORT}" node -e "
const urls = [
  'http://localhost:' + process.env.AUTH_PORT + '/healthz',
  'http://localhost:' + process.env.META_PORT + '/healthz'
];
const deadline = Date.now() + 120_000;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  while (Date.now() < deadline) {
    const ok = [];
    for (const u of urls) {
      try {
        const res = await fetch(u, { headers: { accept: 'application/json' } });
        ok.push(res.ok);
      } catch { ok.push(false); }
    }
    if (ok.every(Boolean)) {
      console.log('[wait] ready');
      process.exit(0);
    }
    await sleep(500);
  }
  console.error('[wait] timeout');
  process.exit(1);
})();
"

echo "[runner] auth golden cases"
node git-hosting/scripts/auth-golden-cases.mjs

echo "OK: local CI-like auth golden case smoke passed"

echo "--- gh-auth log (tail) ---"; tail -n 80 /tmp/po-ci-gh-auth.log || true
echo "--- gh-metadata log (tail) ---"; tail -n 80 /tmp/po-ci-gh-metadata.log || true
