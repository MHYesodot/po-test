#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
GH_DIR="$ROOT_DIR/git-hosting"

svc() {
  local name="$1"
  local dir="$GH_DIR/services/$name"
  echo "==> $name" >&2
  cd "$dir"
  npm install >/dev/null

  if [[ -f tsconfig.json ]]; then
    npx tsc -p tsconfig.json --noEmit
  fi

  if [[ "$name" == "storage" ]]; then
    npm run -s typecheck
  fi
}

svc metadata
svc auth
svc router
svc storage
svc provisioner

echo "OK: git-hosting services typecheck clean" >&2
