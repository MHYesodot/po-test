#!/usr/bin/env bash
set -euo pipefail

# Secure wrapper for running Smart HTTP conformance against the real domain.
# Prompts for PATs without echoing them (won't go into shell history as part of the command line).

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

read -r -p "Git URL (e.g. https://app.getcodeza.com/git/<owner>/<repo>.git): " GH_CONF_GIT_URL
if [[ -z "${GH_CONF_GIT_URL:-}" ]]; then
  echo "Missing Git URL" >&2
  exit 1
fi

read -r -s -p "PAT token (REPO_READ) (input hidden): " GH_CONF_PAT_READ
echo
if [[ -z "${GH_CONF_PAT_READ:-}" ]]; then
  echo "Missing REPO_READ PAT" >&2
  exit 1
fi

read -r -s -p "PAT token (REPO_WRITE) (input hidden): " GH_CONF_PAT_WRITE
echo
if [[ -z "${GH_CONF_PAT_WRITE:-}" ]]; then
  echo "Missing REPO_WRITE PAT" >&2
  exit 1
fi

export GH_CONF_MODE=public
export GH_CONF_GIT_URL
export GH_CONF_PAT_READ
export GH_CONF_PAT_WRITE

exec bash "$ROOT_DIR/git-hosting/scripts/smart-http-conformance.sh"
