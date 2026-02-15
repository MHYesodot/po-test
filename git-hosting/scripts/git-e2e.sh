#!/usr/bin/env bash
set -euo pipefail

# End-to-end Git HTTPS sanity checks for Codeza git-hosting.
#
# This script supports two modes:
#
# 1) Public domain mode (recommended for prod / real domain):
#    - You create the repo and PAT via the UI.
#    - The script only performs HTTP/Git operations against the Git URL.
#
#    Usage:
#      GH_E2E_GIT_URL="https://app.getcodeza.com/git/<owner>/<repo>.git" \
#      GH_E2E_PAT_TOKEN="cz_pat_..." \
#      bash git-hosting/scripts/git-e2e.sh
#
#    Optional:
#      GH_E2E_PROMPT_REVOKE=1  # script pauses to let you revoke the token in UI, then verifies push fails
#
# 2) Internal/local mode (for local stack):
#    - The script creates repo/grant/PAT via internal gh-* services.
#
#    Usage:
#      GH_E2E_OWNER_ID=<codeza-user-id> GH_E2E_OWNER_HANDLE=<handle> GH_E2E_METADATA_BASE_URL=http://localhost:7101 \
#      GH_E2E_AUTH_BASE_URL=http://localhost:7102 GH_E2E_AUTH_INTERNAL_API_KEY=<key> GH_E2E_STORAGE_HTTP_URL=http://localhost:7104 \
#      bash git-hosting/scripts/git-e2e.sh
#
#    Notes:
#      - GH_E2E_OWNER_ID is optional for local/internal runs; if omitted, the script will auto-derive a stable local id
#        from GH_E2E_OWNER_HANDLE (no dependency on the main Codeza DB).

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORK_DIR="${GH_E2E_WORK_DIR:-$ROOT_DIR/.tmp/git-e2e}"

MODE="${GH_E2E_MODE:-}"
PUBLIC_GIT_URL="${GH_E2E_GIT_URL:-}"
PUBLIC_PAT_TOKEN="${GH_E2E_PAT_TOKEN:-}"

META_BASE_URL="${GH_E2E_METADATA_BASE_URL:-http://localhost:7101}"
AUTH_BASE_URL="${GH_E2E_AUTH_BASE_URL:-http://localhost:7102}"
STORAGE_HTTP_URL="${GH_E2E_STORAGE_HTTP_URL:-http://localhost:7104}"

OWNER_TYPE="USER"
OWNER_ID="${GH_E2E_OWNER_ID:-}"
OWNER_HANDLE="${GH_E2E_OWNER_HANDLE:-}"

INTERNAL_KEY="${GH_E2E_AUTH_INTERNAL_API_KEY:-}"

fail() {
  echo "ERROR: $*" >&2
  exit 1
}

need() {
  local name="$1"
  command -v "$name" >/dev/null 2>&1 || fail "missing dependency: $name"
}

http_status() {
  # curl prints body to /dev/null and returns status code
  curl -sS -o /dev/null -w "%{http_code}" "$@"
}

json() {
  python3 - <<'PY'
import json,sys
print(json.dumps(json.load(sys.stdin), indent=2, sort_keys=True))
PY
}

need git
need curl
need python3
need base64

basic_auth_header() {
  # Avoid printing the token; caller can use this to send an Authorization header.
  local user="${1}"
  local pass="${2}"
  local b64
  if base64 --help 2>&1 | grep -q -- '--wrap'; then
    b64=$(printf '%s' "$user:$pass" | base64 --wrap=0)
  elif base64 --help 2>&1 | grep -q -- '-w'; then
    b64=$(printf '%s' "$user:$pass" | base64 -w0)
  else
    b64=$(printf '%s' "$user:$pass" | base64 | tr -d '\n')
  fi
  printf 'Basic %s' "$b64"
}

if [[ -z "$MODE" ]]; then
  if [[ -n "$PUBLIC_GIT_URL" ]]; then
    MODE="public"
  else
    MODE="internal"
  fi
fi

mkdir -p "$WORK_DIR"

if [[ "$MODE" == "public" ]]; then
  [[ -n "$PUBLIC_GIT_URL" ]] || fail "public mode requires GH_E2E_GIT_URL"
  [[ -n "$PUBLIC_PAT_TOKEN" ]] || fail "public mode requires GH_E2E_PAT_TOKEN (create a PAT in UI)"

  REPO_NAME="e2e-$(date +%s)"
  REPO_DIR="$WORK_DIR/$REPO_NAME"

  GIT_URL="$PUBLIC_GIT_URL"

  echo "==> Sanity: missing creds should be 401 + WWW-Authenticate" >&2
  HDRS_FILE="$(mktemp -t gh_e2e_headers.XXXXXX)"
  STATUS=$(curl -sS -D "$HDRS_FILE" -o /dev/null -w "%{http_code}" \
    "$GIT_URL/info/refs?service=git-upload-pack")

  if [[ "$STATUS" != "401" ]]; then
    echo "--- response headers ---" >&2
    cat "$HDRS_FILE" >&2
    fail "expected 401 for missing creds, got $STATUS"
  fi

  if ! grep -qi '^www-authenticate: Basic realm="Codeza Git"' "$HDRS_FILE"; then
    echo "--- response headers ---" >&2
    cat "$HDRS_FILE" >&2
    fail "expected WWW-Authenticate Basic realm header"
  fi

  echo "==> Cloning repo via Smart HTTP" >&2
  rm -rf "$REPO_DIR"
  GIT_ASKPASS="$WORK_DIR/askpass.sh"
  cat >"$GIT_ASKPASS" <<'SH'
#!/usr/bin/env bash
case "$1" in
  *Username*) echo "codeza" ;;
  *Password*) echo "$GH_E2E_PAT_TOKEN" ;;
  *) echo "" ;;
esac
SH
  chmod +x "$GIT_ASKPASS"

  export GH_E2E_PAT_TOKEN="$PUBLIC_PAT_TOKEN"
  export GIT_ASKPASS="$GIT_ASKPASS"
  export GIT_TERMINAL_PROMPT=0

  set +e
  CLONE_OUT=$(git -c credential.helper= clone "$GIT_URL" "$REPO_DIR" 2>&1)
  RC=$?
  set -e
  if [[ $RC -ne 0 ]]; then
    echo "--- git clone output ---" >&2
    echo "$CLONE_OUT" >&2
    fail "git clone failed"
  fi

  echo "==> Making initial commit and pushing" >&2
  cd "$REPO_DIR"
  git config user.email "e2e@codeza.local"
  git config user.name "Codeza E2E"

  echo "hello" > README.md
  git add README.md
  git commit -m "init" >/dev/null

  set +e
  PUSH_OUT=$(git -c credential.helper= push origin HEAD:main 2>&1)
  RC=$?
  set -e
  if [[ $RC -ne 0 ]]; then
    echo "--- git push output ---" >&2
    echo "$PUSH_OUT" >&2

    echo "--- probe (authenticated) receive-pack info/refs status ---" >&2
    AUTH_HDR=$(basic_auth_header "codeza" "$PUBLIC_PAT_TOKEN")
    HDRS_FILE2="$(mktemp -t gh_e2e_probe_headers.XXXXXX)"
    BODY_FILE2="$(mktemp -t gh_e2e_probe_body.XXXXXX)"
    STATUS2=$(curl -sS -D "$HDRS_FILE2" -o "$BODY_FILE2" -w "%{http_code}" \
      -H "authorization: $AUTH_HDR" \
      "$GIT_URL/info/refs?service=git-receive-pack")
    echo "HTTP $STATUS2" >&2
    grep -i '^www-authenticate:' "$HDRS_FILE2" >&2 || true
    if [[ "$STATUS2" != "200" ]]; then
      echo "Body (first 300 chars):" >&2
      head -c 300 "$BODY_FILE2" >&2 || true
      echo >&2
    fi
    if [[ "$STATUS2" == "401" ]]; then
      echo "Hint: token is missing/invalid/expired, or Git is not sending Authorization." >&2
      echo "Hint: ensure PAT has REPO_WRITE and is not revoked." >&2
    elif [[ "$STATUS2" == "403" ]]; then
      echo "Hint: token is valid but lacks permission (grants/role) or scopes." >&2
    fi

    fail "git push failed"
  fi

  if [[ "${GH_E2E_PROMPT_REVOKE:-}" == "1" ]]; then
    echo "==> ACTION REQUIRED: Revoke the PAT in the UI, then press Enter" >&2
    read -r

    echo "after revoke" >> README.md
    git add README.md
    git commit -m "after revoke" >/dev/null

    set +e
    OUT=$(git push origin HEAD:main 2>&1)
    RC=$?
    set -e

    if [[ $RC -eq 0 ]]; then
      fail "expected push to fail after revoke, but it succeeded"
    fi

    echo "$OUT" | grep -Eqi "(401|unauthorized|invalid_token|token_expired)" || {
      echo "Push failed as expected, but output did not include an auth hint:" >&2
      echo "$OUT" >&2
    }
  fi

  echo "OK: public-domain git HTTPS checks passed" >&2
  exit 0
fi

[[ -n "$OWNER_HANDLE" ]] || fail "internal mode requires GH_E2E_OWNER_HANDLE (repo handle in URL)"
[[ -n "$INTERNAL_KEY" ]] || fail "internal mode requires GH_E2E_AUTH_INTERNAL_API_KEY (to create PATs/grants via gh-auth internal endpoints)"

if [[ -z "$OWNER_ID" ]]; then
  SAFE_HANDLE=$(printf '%s' "$OWNER_HANDLE" | tr -cd 'a-zA-Z0-9._-')
  if [[ -z "$SAFE_HANDLE" ]]; then
    SAFE_HANDLE="owner"
  fi
  OWNER_ID="local-e2e-${SAFE_HANDLE}"
  echo "NOTE: GH_E2E_OWNER_ID not set; using derived local owner id: $OWNER_ID" >&2
fi

REPO_NAME="e2e-$(date +%s)"
REPO_DIR="$WORK_DIR/$REPO_NAME"

echo "==> Creating repo $OWNER_HANDLE/$REPO_NAME" >&2
CREATE_PAYLOAD=$(cat <<JSON
{
  "ownerType": "$OWNER_TYPE",
  "ownerId": "$OWNER_ID",
  "ownerHandle": "$OWNER_HANDLE",
  "name": "$REPO_NAME",
  "visibility": "PRIVATE"
}
JSON
)

CREATE_RESP=$(curl -sS -X POST "$META_BASE_URL/repos" \
  -H "x-internal-api-key: $INTERNAL_KEY" \
  -H 'content-type: application/json' -H 'accept: application/json' \
  --data "$CREATE_PAYLOAD")

REPO_ID=$(python3 - <<PY
import json
obj=json.loads('''$CREATE_RESP''')
print(obj['repo']['id'])
PY
)

[[ -n "$REPO_ID" ]] || fail "failed to parse repo id"

echo "==> Ensuring repo is initialized in storage" >&2
set +e
curl -sS -X POST "${STORAGE_HTTP_URL}/repos/${REPO_ID}/init" \
  -H 'content-type: application/json' -H 'accept: application/json' \
  --data "{\"ownerHandle\":\"${OWNER_HANDLE}\",\"name\":\"${REPO_NAME}\"}" >/dev/null
set -e

for _i in $(seq 1 20); do
  set +e
  EXISTS=$(curl -sS "${STORAGE_HTTP_URL}/repos/${REPO_ID}/exists" | python3 -c 'import json,sys; obj=json.load(sys.stdin); print("1" if obj.get("exists") else "0")' 2>/dev/null)
  RC=$?
  set -e
  if [[ $RC -eq 0 && "$EXISTS" == "1" ]]; then
    break
  fi
  sleep 0.25
done

GIT_URL="$STORAGE_HTTP_URL/git/$OWNER_HANDLE/$REPO_NAME.git"

echo "==> Sanity: missing creds should be 401 + WWW-Authenticate" >&2
HDRS_FILE="$(mktemp -t gh_e2e_headers.XXXXXX)"
STATUS=$(curl -sS -D "$HDRS_FILE" -o /dev/null -w "%{http_code}" \
  "$GIT_URL/info/refs?service=git-upload-pack")

if [[ "$STATUS" != "401" ]]; then
  echo "--- response headers ---" >&2
  cat "$HDRS_FILE" >&2
  fail "expected 401 for missing creds, got $STATUS"
fi

if ! grep -qi '^www-authenticate: Basic realm="Codeza Git"' "$HDRS_FILE"; then
  echo "--- response headers ---" >&2
  cat "$HDRS_FILE" >&2
  fail "expected WWW-Authenticate Basic realm header"
fi

echo "==> Creating OWNER grant" >&2
curl -fsS -X POST "$AUTH_BASE_URL/grants" \
  -H 'content-type: application/json' -H 'accept: application/json' \
  -H "x-internal-api-key: $INTERNAL_KEY" \
  --data "{\"userId\":\"$OWNER_ID\",\"userHandle\":\"$OWNER_HANDLE\",\"repoId\":\"$REPO_ID\",\"role\":\"OWNER\"}" \
  >/dev/null

echo "==> Creating PAT (REPO_WRITE)" >&2
PAT_RESP=$(curl -sS -X POST "$AUTH_BASE_URL/pats" \
  -H 'content-type: application/json' -H 'accept: application/json' \
  -H "x-internal-api-key: $INTERNAL_KEY" \
  --data "{\"userId\":\"$OWNER_ID\",\"name\":\"E2E\",\"scopes\":[\"REPO_WRITE\"]}")

PAT_TOKEN=$(python3 - <<PY
import json
obj=json.loads('''$PAT_RESP''')
print(obj['token'])
PY
)
PAT_ID=$(python3 - <<PY
import json
obj=json.loads('''$PAT_RESP''')
print(obj['pat']['id'])
PY
)

[[ -n "$PAT_TOKEN" ]] || fail "failed to create PAT"

echo "==> Cloning repo via Smart HTTP" >&2
rm -rf "$REPO_DIR"
GIT_ASKPASS="$WORK_DIR/askpass.sh"
cat >"$GIT_ASKPASS" <<'SH'
#!/usr/bin/env bash
# Git asks for username/password via prompts; return fixed values.
case "$1" in
  *Username*) echo "codeza" ;;
  *Password*) echo "$GH_E2E_PAT_TOKEN" ;;
  *) echo "" ;;
esac
SH
chmod +x "$GIT_ASKPASS"

export GH_E2E_PAT_TOKEN="$PAT_TOKEN"
export GIT_ASKPASS="$GIT_ASKPASS"
export GIT_TERMINAL_PROMPT=0

# clone (will prompt via askpass)
git clone "$GIT_URL" "$REPO_DIR" >/dev/null 2>&1 || fail "git clone failed"

echo "==> Making initial commit and pushing" >&2
cd "$REPO_DIR"
git config user.email "e2e@codeza.local"
git config user.name "Codeza E2E"

echo "hello" > README.md
git add README.md
git commit -m "init" >/dev/null

git push origin HEAD:main >/dev/null 2>&1 || fail "git push failed"

echo "==> Revoking PAT and verifying push fails" >&2
curl -fsS -X POST "$AUTH_BASE_URL/pats/$PAT_ID/revoke" \
  -H 'content-type: application/json' -H 'accept: application/json' \
  -H "x-internal-api-key: $INTERNAL_KEY" \
  --data "{\"userId\":\"$OWNER_ID\"}" \
  >/dev/null

echo "after revoke" >> README.md
git add README.md
git commit -m "after revoke" >/dev/null

set +e
OUT=$(git push origin HEAD:main 2>&1)
RC=$?
set -e

if [[ $RC -eq 0 ]]; then
  fail "expected push to fail after revoke, but it succeeded"
fi

echo "$OUT" | grep -Eqi "(401|unauthorized|invalid_token|token_expired)" || {
  echo "Push failed as expected, but output did not include an auth hint:" >&2
  echo "$OUT" >&2
}

echo "OK: git HTTPS E2E checks passed" >&2
