#!/usr/bin/env bash
set -euo pipefail

# Smoke test for Git RBAC using the public domain Git URL.
# - Picks the first repo under /tmp/gh-storage/repos/michael/*.git
# - Creates a synthetic userId + PAT in gh-auth
# - Grants ADMIN on the repo
# - Verifies git-receive-pack probe + push succeed
# - Revokes the grant
# - Verifies probe + push fail

AUTH_BASE_URL="${AUTH_BASE_URL:-http://localhost:7102}"
INTERNAL_KEY="${INTERNAL_KEY:-dev-internal-api-key-change-me}"
OWNER_HANDLE="${OWNER_HANDLE:-michael}"
REPO_ID_OVERRIDE="${REPO_ID:-}"
REPO_NAME_OVERRIDE="${REPO_NAME:-}"
GIT_URL_OVERRIDE="${GIT_URL:-}"

need_cmd() {
  command -v "$1" >/dev/null 2>&1 || { echo "ERROR: missing dependency: $1" >&2; exit 1; }
}

need_cmd git
need_cmd curl
need_cmd python3
need_cmd uuidgen

WORK=""
cleanup() {
  if [[ -n "$WORK" && -d "$WORK" ]]; then
    rm -rf "$WORK" || true
  fi
}
trap cleanup EXIT

if [[ ! -d "/tmp/gh-storage/repos/${OWNER_HANDLE}" ]]; then
  echo "ERROR: missing storage repo dir: /tmp/gh-storage/repos/${OWNER_HANDLE}" >&2
  exit 1
fi

REPO_LINK=""
REPO_NAME=""
REPO_ID=""

if [[ -n "${REPO_ID_OVERRIDE}" ]]; then
  REPO_ID="$REPO_ID_OVERRIDE"

  if [[ -n "${GIT_URL_OVERRIDE}" ]]; then
    GIT_URL="$GIT_URL_OVERRIDE"
  else
    # Best-effort: if REPO_NAME is provided, use it; otherwise fall back to by-id URL.
    if [[ -n "${REPO_NAME_OVERRIDE}" ]]; then
      REPO_NAME="$REPO_NAME_OVERRIDE"
      GIT_URL="https://app.getcodeza.com/git/${OWNER_HANDLE}/${REPO_NAME}.git"
    else
      GIT_URL="https://app.getcodeza.com/git/${REPO_ID}.git"
    fi
  fi
else
  REPO_LINK="$(find "/tmp/gh-storage/repos/${OWNER_HANDLE}" -maxdepth 1 -type l -name '*.git' -print -quit || true)"
  if [[ -z "${REPO_LINK}" ]]; then
    echo "ERROR: no repos found under /tmp/gh-storage/repos/${OWNER_HANDLE}/*.git" >&2
    echo "Tip: set REPO_ID (and optionally REPO_NAME/GIT_URL) to target a specific repo." >&2
    exit 1
  fi

  REPO_NAME="$(basename "$REPO_LINK" .git)"
  TARGET="$(readlink "$REPO_LINK")"
  REPO_ID="$(basename "$TARGET" .git)"

  if [[ -n "${GIT_URL_OVERRIDE}" ]]; then
    GIT_URL="$GIT_URL_OVERRIDE"
  else
    GIT_URL="https://app.getcodeza.com/git/${OWNER_HANDLE}/${REPO_NAME}.git"
  fi
fi

echo "repo=${OWNER_HANDLE}/${REPO_NAME} repoId=${REPO_ID}"

auth_post_json() {
  local path="$1"
  local json="$2"
  curl -sS -X POST "${AUTH_BASE_URL}${path}" \
    -H "x-internal-api-key: ${INTERNAL_KEY}" \
    -H "content-type: application/json" \
    -H "accept: application/json" \
    -d "$json"
}

auth_post_json_no_echo() {
  local path="$1"
  local json="$2"
  auth_post_json "$path" "$json" >/dev/null
}

auth_delete() {
  local path="$1"
  curl -sS -X DELETE "${AUTH_BASE_URL}${path}" \
    -H "x-internal-api-key: ${INTERNAL_KEY}" \
    -H "accept: application/json"
}

SMOKE_USER_ID="$(uuidgen | tr -d '-')"
SMOKE_HANDLE="smoke-admin-$(date +%s)"

# Create grant
auth_post_json_no_echo "/grants" "{\"userId\":\"${SMOKE_USER_ID}\",\"userHandle\":\"${SMOKE_HANDLE}\",\"repoId\":\"${REPO_ID}\",\"role\":\"ADMIN\"}"
echo "grant: ADMIN created"

# Create PAT
PAT_JSON="$(auth_post_json "/pats" "{\"userId\":\"${SMOKE_USER_ID}\",\"userHandle\":\"${SMOKE_HANDLE}\",\"name\":\"smoke\",\"scopes\":[\"REPO_WRITE\"]}")"

PAT_ID="$(python3 -c 'import json,sys; j=json.load(sys.stdin); print(j["pat"]["id"])' <<<"$PAT_JSON")"
PAT_TOKEN="$(python3 -c 'import json,sys; j=json.load(sys.stdin); print(j["token"])' <<<"$PAT_JSON")"

echo "pat: created id=${PAT_ID}"

AUTH_HDR="$(python3 -c 'import base64,sys; pat=sys.argv[1]; print("Basic "+base64.b64encode(("codeza:"+pat).encode()).decode())' "$PAT_TOKEN")"

STATUS_BEFORE="$(curl -sS -o /dev/null -w "%{http_code}" -H "authorization: ${AUTH_HDR}" "${GIT_URL}/info/refs?service=git-receive-pack")"
echo "probe before revoke: HTTP ${STATUS_BEFORE}"

WORK="/tmp/gh-smoke-$(date +%s)"
mkdir -p "$WORK"

ASKPASS="$WORK/askpass.sh"
cat >"$ASKPASS" <<SH
#!/usr/bin/env bash
case "\$1" in
  *Username*) echo "codeza" ;;
  *Password*) echo "${PAT_TOKEN}" ;;
  *) echo "" ;;
esac
SH
chmod +x "$ASKPASS"

export GIT_ASKPASS="$ASKPASS"
export GIT_TERMINAL_PROMPT=0

echo "cloning..."
if ! git -c credential.helper= clone "${GIT_URL}" "$WORK/repo" >/tmp/gh_smoke_clone.log 2>&1; then
  echo "ERROR: clone failed" >&2
  tail -n 120 /tmp/gh_smoke_clone.log >&2 || true
  exit 1
fi

echo "pushing (pre-revoke)..."
cd "$WORK/repo"
git config user.email "smoke@codeza.local"
git config user.name "Smoke Admin"
echo "smoke $(date -Is)" >> SMOKE.md
git add SMOKE.md
git commit -m "smoke" >/dev/null
BRANCH="smoke-$(date +%s)"
if ! git -c credential.helper= push origin HEAD:"refs/heads/${BRANCH}" >/tmp/gh_smoke_push1.log 2>&1; then
  echo "ERROR: push1 failed" >&2
  tail -n 160 /tmp/gh_smoke_push1.log >&2 || true
  exit 1
fi

echo "push before revoke: OK (branch=${BRANCH})"

echo "revoking grant..."
_=$(auth_delete "/grants?repoId=${REPO_ID}&userId=${SMOKE_USER_ID}" >/dev/null)

STATUS_AFTER="$(curl -sS -o /dev/null -w "%{http_code}" -H "authorization: ${AUTH_HDR}" "${GIT_URL}/info/refs?service=git-receive-pack")"
echo "probe after revoke: HTTP ${STATUS_AFTER}"

echo "pushing (after revoke; should fail)..."
echo "after revoke $(date -Is)" >> SMOKE.md
git add SMOKE.md
git commit -m "after revoke" >/dev/null
BRANCH2="smoke-after-revoke-$(date +%s)"
set +e
git -c credential.helper= push origin HEAD:"refs/heads/${BRANCH2}" >/tmp/gh_smoke_push2.log 2>&1
RC=$?
set -e
if [[ $RC -eq 0 ]]; then
  echo "ERROR: push after revoke unexpectedly succeeded (branch=${BRANCH2})" >&2
  exit 1
fi

echo "push after revoke: FAILED as expected"

echo "revoking PAT..."
auth_post_json_no_echo "/pats/${PAT_ID}/revoke" "{\"userId\":\"${SMOKE_USER_ID}\"}" || true

echo "OK: RBAC smoke test passed"
