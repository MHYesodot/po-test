#!/usr/bin/env bash
set -euo pipefail

# Secure wrapper for running git-hosting/scripts/git-e2e.sh against the real domain.
# Prompts for PAT without echoing it (won't go into shell history as part of the command line).

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

read -r -p "Git URL (e.g. https://app.getcodeza.com/git/<owner>/<repo>.git): " GH_E2E_GIT_URL
if [[ -z "${GH_E2E_GIT_URL:-}" ]]; then
  echo "Missing Git URL" >&2
  exit 1
fi

read -r -s -p "PAT token (input hidden): " GH_E2E_PAT_TOKEN
echo
if [[ -z "${GH_E2E_PAT_TOKEN:-}" ]]; then
  echo "Missing PAT" >&2
  exit 1
fi

export GH_E2E_MODE=public
export GH_E2E_GIT_URL
export GH_E2E_PAT_TOKEN

exec bash "$ROOT_DIR/git-hosting/scripts/git-e2e.sh"
