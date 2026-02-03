#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

stop_pidfile() {
  local pidfile="$1"
  if [[ -f "$pidfile" ]]; then
    local pid
    pid="$(cat "$pidfile" 2>/dev/null || true)"
    if [[ -n "$pid" ]] && kill -0 "$pid" >/dev/null 2>&1; then
      echo "Stopping process $pid (from $pidfile)..." >&2
      kill "$pid" >/dev/null 2>&1 || true
    fi
    rm -f "$pidfile" >/dev/null 2>&1 || true
  fi
}

echo "Stopping git-hosting background services..." >&2
stop_pidfile /tmp/gh-provisioner.pid
stop_pidfile /tmp/gh-storage.pid
stop_pidfile /tmp/gh-router.pid
stop_pidfile /tmp/gh-auth.pid
stop_pidfile /tmp/gh-outbox.pid
stop_pidfile /tmp/gh-metadata.pid

echo "Stopping git-hosting infra..." >&2
if [[ -f "$ROOT_DIR/git-hosting/infra/docker-compose.yml" ]]; then
  docker compose -f "$ROOT_DIR/git-hosting/infra/docker-compose.yml" down
else
  echo "(git-hosting infra compose not found; skipping)" >&2
fi

echo "Stopping portfolio-network dev infra..." >&2
if [[ -f "$ROOT_DIR/docker-compose.yml" ]]; then
  docker compose -f "$ROOT_DIR/docker-compose.yml" down
else
  echo "(root docker-compose.yml not found; skipping)" >&2
fi

echo "Done." >&2
