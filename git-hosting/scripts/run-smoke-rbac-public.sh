#!/usr/bin/env bash
set -euo pipefail

# Convenience runner for the public-domain RBAC smoke test.
# Captures output to /tmp/smoke-rbac-public.out (written by the underlying script).

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SCRIPT_DIR="$ROOT_DIR/git-hosting/scripts"

need_cmd() {
  command -v "$1" >/dev/null 2>&1 || { echo "ERROR: missing dependency: $1" >&2; exit 1; }
}

need_cmd bash
need_cmd curl

AUTH_BASE_URL="${AUTH_BASE_URL:-http://localhost:7102}"

echo "Checking gh-auth health..."
if ! curl -fsS "${AUTH_BASE_URL}/healthz" >/dev/null; then
  echo "ERROR: gh-auth not healthy at ${AUTH_BASE_URL}/healthz" >&2
  echo "Tip: start services via: bash scripts/dev.sh --git-hosting-only" >&2
  exit 1
fi

echo "Running RBAC smoke (public /git URL)..."
cd "$SCRIPT_DIR"
./smoke-rbac-public.sh 2>&1 | tee /tmp/smoke-rbac-public.out

echo "---"
echo "Last run output: /tmp/smoke-rbac-public.out"
if [[ -f /tmp/smoke-rbac-public.out ]]; then
  tail -n 60 /tmp/smoke-rbac-public.out || true
fi
