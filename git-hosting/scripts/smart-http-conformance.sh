#!/usr/bin/env bash
set -euo pipefail

# Smart HTTP conformance regression checks.
#
# Two modes:
#
# 1) Internal/local mode (recommended for deterministic regression runs):
#    - Creates a repo via gh-metadata
#    - Creates OWNER grant + PATs via gh-auth (internal key)
#    - Verifies expected auth behavior for upload-pack/receive-pack and git clone/push
#
#    Usage:
#      GH_CONF_OWNER_ID=<userId> GH_CONF_OWNER_HANDLE=<handle> \
#      GH_CONF_METADATA_BASE_URL=http://localhost:7101 \
#      GH_CONF_AUTH_BASE_URL=http://localhost:7102 \
#      GH_CONF_AUTH_INTERNAL_API_KEY=<key> \
#      GH_CONF_STORAGE_HTTP_URL=http://localhost:7104 \
#      bash git-hosting/scripts/smart-http-conformance.sh
#
# 2) Public domain mode:
#    - Uses existing repo + PATs that you provide
#
#    Usage:
#      GH_CONF_MODE=public \
#      GH_CONF_GIT_URL="https://app.getcodeza.com/git/<owner>/<repo>.git" \
#      GH_CONF_PAT_READ="cz_pat_..." \
#      GH_CONF_PAT_WRITE="cz_pat_..." \
#      bash git-hosting/scripts/smart-http-conformance.sh

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORK_DIR="${GH_CONF_WORK_DIR:-$ROOT_DIR/.tmp/git-smart-http-conformance}"

MODE="${GH_CONF_MODE:-internal}"

META_BASE_URL="${GH_CONF_METADATA_BASE_URL:-http://localhost:7101}"
AUTH_BASE_URL="${GH_CONF_AUTH_BASE_URL:-http://localhost:7102}"
STORAGE_HTTP_URL="${GH_CONF_STORAGE_HTTP_URL:-http://localhost:7104}"
INTERNAL_KEY="${GH_CONF_AUTH_INTERNAL_API_KEY:-}"

OWNER_ID="${GH_CONF_OWNER_ID:-}"
OWNER_HANDLE="${GH_CONF_OWNER_HANDLE:-}"

PUBLIC_GIT_URL="${GH_CONF_GIT_URL:-}"
PUBLIC_PAT_READ="${GH_CONF_PAT_READ:-}"
PUBLIC_PAT_WRITE="${GH_CONF_PAT_WRITE:-}"

fail() {
  echo "ERROR: $*" >&2
  exit 1
}

need_cmd() {
  command -v "$1" >/dev/null 2>&1 || fail "missing dependency: $1"
}

need_cmd git
need_cmd curl
need_cmd python3
need_cmd base64

mkdir -p "$WORK_DIR"

WORK=""
cleanup() {
  if [[ -n "${WORK}" && -d "${WORK}" ]]; then
    rm -rf "$WORK" || true
  fi
}
trap cleanup EXIT

basic_auth_header() {
  local user="$1"
  local pass="$2"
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

http_probe() {
  local url="$1"
  shift
  curl -sS -D - -o /dev/null -w "\n%{http_code}" "$@" "$url"
}

expect_http_401_www_auth() {
  local url="$1"
  local out
  out=$(http_probe "$url")
  local status
  status=$(tail -n 1 <<<"$out" | tr -d '\r\n')
  if [[ "$status" != "401" ]]; then
    echo "$out" >&2
    fail "expected 401 for $url, got $status"
  fi
  if ! grep -qi '^www-authenticate: Basic realm="Codeza Git"' <<<"$out"; then
    echo "$out" >&2
    fail "expected WWW-Authenticate Basic realm header"
  fi
}

expect_http_status_with_auth() {
  local url="$1"
  local token="$2"
  local expected="$3"

  local hdr
  hdr=$(basic_auth_header "codeza" "$token")
  local out
  out=$(http_probe "$url" -H "authorization: $hdr")
  local status
  status=$(tail -n 1 <<<"$out" | tr -d '\r\n')
  if [[ "$status" != "$expected" ]]; then
    echo "$out" >&2
    fail "expected $expected for $url, got $status"
  fi
}

mk_askpass() {
  local token="$1"
  local dir="$2"
  local askpass="$dir/askpass.sh"
  cat >"$askpass" <<'SH'
#!/usr/bin/env bash
case "$1" in
  *Username*) echo "codeza" ;;
  *Password*) echo "$GH_CONF_PAT_TOKEN" ;;
  *) echo "" ;;
esac
SH
  chmod +x "$askpass"
  export GH_CONF_PAT_TOKEN="$token"
  export GIT_ASKPASS="$askpass"
  export GIT_TERMINAL_PROMPT=0
}

run_git_clone() {
  local token="$1"
  local url="$2"
  local dest="$3"

  mk_askpass "$token" "$(dirname "$dest")"
  rm -rf "$dest"
  if ! git -c credential.helper= clone "$url" "$dest" >/dev/null 2>&1; then
    fail "git clone failed"
  fi
}

run_git_ls_remote() {
  local token="$1"
  local url="$2"
  mk_askpass "$token" "$WORK"
  git -c credential.helper= ls-remote "$url" >/dev/null 2>&1
}

run_git_push_expect_fail() {
  local token="$1"
  local repo_dir="$2"
  local refspec="$3"
  local log_file="$4"

  mk_askpass "$token" "$WORK"

  set +e
  (cd "$repo_dir" && git -c credential.helper= push origin "$refspec") >"$log_file" 2>&1
  local rc=$?
  set -e
  if [[ $rc -eq 0 ]]; then
    tail -n 80 "$log_file" >&2 || true
    {
      echo "" >&2
      echo "HINT: The token you provided as REPO_READ was able to push." >&2
      echo "- Most common cause: you pasted a REPO_WRITE/REPO_ADMIN token into the REPO_READ prompt." >&2
      echo "- Or: the PAT was created with REPO_WRITE scope enabled." >&2
      echo "Create a new PAT with ONLY REPO_READ selected and rerun conformance." >&2
      echo "" >&2
    } || true
    fail "expected push to fail, but it succeeded"
  fi
}

run_git_push_expect_ok() {
  local token="$1"
  local repo_dir="$2"
  local refspec="$3"
  local log_file="$4"

  mk_askpass "$token" "$WORK"
  if ! (cd "$repo_dir" && git -c credential.helper= push origin "$refspec") >"$log_file" 2>&1; then
    tail -n 120 "$log_file" >&2 || true
    fail "expected push to succeed, but it failed"
  fi
}

auth_post_json() {
  local path="$1"
  local payload="$2"
  curl -sS -X POST "${AUTH_BASE_URL}${path}" \
    -H "x-internal-api-key: ${INTERNAL_KEY}" \
    -H "content-type: application/json" \
    -H "accept: application/json" \
    -d "$payload"
}

auth_post_json_no_echo() {
  local path="$1"
  local payload="$2"
  auth_post_json "$path" "$payload" >/dev/null
}

create_repo_internal() {
  local name="$1"
  local payload
  payload=$(cat <<JSON
{
  "ownerType": "USER",
  "ownerId": "$OWNER_ID",
  "ownerHandle": "$OWNER_HANDLE",
  "name": "$name",
  "visibility": "PRIVATE"
}
JSON
)
  local resp
  resp=$(curl -sS -X POST "${META_BASE_URL}/repos" \
    -H "x-internal-api-key: ${INTERNAL_KEY}" \
    -H 'content-type: application/json' -H 'accept: application/json' \
    --data "$payload")
  python3 -c 'import json,sys; obj=json.loads(sys.stdin.read()); print(obj["repo"]["id"])' <<<"$resp"
}

create_pat_internal() {
  local user_id="$1"
  local user_handle="$2"
  local scopes_json="$3" # like ["REPO_READ"]
  local name="$4"
  local resp
  resp=$(auth_post_json "/pats" "{\"userId\":\"${user_id}\",\"userHandle\":\"${user_handle}\",\"name\":\"${name}\",\"scopes\":${scopes_json}}")
  python3 -c 'import json,sys; obj=json.loads(sys.stdin.read()); print(obj["pat"]["id"] + " " + obj["token"])' <<<"$resp"
}

if [[ "$MODE" == "public" ]]; then
  [[ -n "$PUBLIC_GIT_URL" ]] || fail "public mode requires GH_CONF_GIT_URL"
  [[ -n "$PUBLIC_PAT_READ" ]] || fail "public mode requires GH_CONF_PAT_READ"
  [[ -n "$PUBLIC_PAT_WRITE" ]] || fail "public mode requires GH_CONF_PAT_WRITE"

  WORK="$(mktemp -d -t gh_conf_pub.XXXXXX)"
  echo "==> Conformance: missing creds should be 401 + WWW-Authenticate" >&2
  expect_http_401_www_auth "${PUBLIC_GIT_URL}/info/refs?service=git-upload-pack"

  echo "==> Conformance: invalid token should be 401" >&2
  expect_http_status_with_auth "${PUBLIC_GIT_URL}/info/refs?service=git-upload-pack" "cz_pat_invalid" "401"

  echo "==> Conformance: REPO_READ token can ls-remote" >&2
  run_git_ls_remote "$PUBLIC_PAT_READ" "$PUBLIC_GIT_URL" || fail "expected ls-remote to succeed for read token"

  echo "==> Conformance: REPO_READ token cannot push" >&2
  REPO_DIR="$WORK/repo"
  run_git_clone "$PUBLIC_PAT_WRITE" "$PUBLIC_GIT_URL" "$REPO_DIR"
  (cd "$REPO_DIR" && git config user.email "conf@codeza.local" && git config user.name "Conformance" && echo "x" >>README.md && git add README.md && git commit -m "conf" >/dev/null)
  run_git_push_expect_fail "$PUBLIC_PAT_READ" "$REPO_DIR" "HEAD:refs/heads/conf-read-$(date +%s)" "$WORK/push_read.log"

  echo "==> Conformance: REPO_WRITE token can push" >&2
  run_git_push_expect_ok "$PUBLIC_PAT_WRITE" "$REPO_DIR" "HEAD:refs/heads/conf-write-$(date +%s)" "$WORK/push_write.log"

  echo "OK: public-mode conformance passed" >&2
  exit 0
fi

[[ -n "$OWNER_HANDLE" ]] || fail "internal mode requires GH_CONF_OWNER_HANDLE"
[[ -n "$INTERNAL_KEY" ]] || fail "internal mode requires GH_CONF_AUTH_INTERNAL_API_KEY"

if [[ -z "$OWNER_ID" ]]; then
  SAFE_HANDLE=$(printf '%s' "$OWNER_HANDLE" | tr -cd 'a-zA-Z0-9._-')
  if [[ -z "$SAFE_HANDLE" ]]; then
    SAFE_HANDLE="owner"
  fi
  OWNER_ID="local-conf-${SAFE_HANDLE}"
  echo "NOTE: GH_CONF_OWNER_ID not set; using derived local owner id: $OWNER_ID" >&2
fi

WORK="$(mktemp -d -t gh_conf_int.XXXXXX)"
REPO_NAME="conf-$(date +%s)"
REPO_ID="$(create_repo_internal "$REPO_NAME")"
[[ -n "$REPO_ID" ]] || fail "failed to create repo"

echo "==> Ensuring repo is initialized in storage" >&2
set +e
curl -sS -X POST "${STORAGE_HTTP_URL}/repos/${REPO_ID}/init" \
  -H 'content-type: application/json' -H 'accept: application/json' \
  --data "{\"ownerHandle\":\"${OWNER_HANDLE}\",\"name\":\"${REPO_NAME}\"}" >/dev/null
set -e

# If the provisioner stack is running, this is redundant; if not, this makes internal conformance deterministic.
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

GIT_URL="${STORAGE_HTTP_URL}/git/${OWNER_HANDLE}/${REPO_NAME}.git"

echo "repo=${OWNER_HANDLE}/${REPO_NAME} repoId=${REPO_ID}" >&2

echo "==> Conformance: missing creds should be 401 + WWW-Authenticate" >&2
expect_http_401_www_auth "${GIT_URL}/info/refs?service=git-upload-pack"

echo "==> Conformance: invalid token should be 401" >&2
expect_http_status_with_auth "${GIT_URL}/info/refs?service=git-upload-pack" "cz_pat_invalid" "401"

echo "==> Creating OWNER grant" >&2
auth_post_json_no_echo "/grants" "{\"userId\":\"${OWNER_ID}\",\"userHandle\":\"${OWNER_HANDLE}\",\"repoId\":\"${REPO_ID}\",\"role\":\"OWNER\"}"

# Create two PATs for scope conformance
# NOTE: In the current model, REPO_READ is sufficient for upload-pack (clone/fetch), and REPO_WRITE for receive-pack (push).
echo "==> Creating PAT (REPO_READ)" >&2
read -r PAT_READ_ID PAT_READ_TOKEN < <(create_pat_internal "$OWNER_ID" "$OWNER_HANDLE" '["REPO_READ"]' "conf-read")
[[ -n "$PAT_READ_TOKEN" ]] || fail "failed to create read PAT"

echo "==> Creating PAT (REPO_WRITE)" >&2
read -r PAT_WRITE_ID PAT_WRITE_TOKEN < <(create_pat_internal "$OWNER_ID" "$OWNER_HANDLE" '["REPO_WRITE"]' "conf-write")
[[ -n "$PAT_WRITE_TOKEN" ]] || fail "failed to create write PAT"

# Service probes (Smart HTTP)
echo "==> Conformance: upload-pack advertised for REPO_READ" >&2
expect_http_status_with_auth "${GIT_URL}/info/refs?service=git-upload-pack" "$PAT_READ_TOKEN" "200"

echo "==> Conformance: receive-pack denied for REPO_READ" >&2
# Depending on how authz is surfaced, this may be 401 or 403. Prefer 403 but accept 401.
STATUS_RP=$(curl -sS -o /dev/null -w "%{http_code}" -H "authorization: $(basic_auth_header "codeza" "$PAT_READ_TOKEN")" "${GIT_URL}/info/refs?service=git-receive-pack")
if [[ "$STATUS_RP" != "401" && "$STATUS_RP" != "403" ]]; then
  fail "expected 401/403 for receive-pack with read token, got $STATUS_RP"
fi

echo "==> Conformance: clone succeeds with REPO_READ" >&2
REPO_DIR="$WORK/repo"
run_git_clone "$PAT_READ_TOKEN" "$GIT_URL" "$REPO_DIR"

(cd "$REPO_DIR" && git config user.email "conf@codeza.local" && git config user.name "Conformance")

echo "==> Conformance: push fails with REPO_READ" >&2
(cd "$REPO_DIR" && echo "read-scope" > READ_SCOPE.md && git add READ_SCOPE.md && git commit -m "read scope" >/dev/null)
run_git_push_expect_fail "$PAT_READ_TOKEN" "$REPO_DIR" "HEAD:refs/heads/conf-read-$(date +%s)" "$WORK/push_read.log"

echo "==> Conformance: push succeeds with REPO_WRITE" >&2
(cd "$REPO_DIR" && echo "write-scope" > WRITE_SCOPE.md && git add WRITE_SCOPE.md && git commit -m "write scope" >/dev/null)
run_git_push_expect_ok "$PAT_WRITE_TOKEN" "$REPO_DIR" "HEAD:refs/heads/conf-write-$(date +%s)" "$WORK/push_write.log"

echo "==> Conformance: rename keeps old URL working (alias)" >&2
OLD_GIT_URL="$GIT_URL"
RENAMED="${REPO_NAME}-renamed"

# Update canonical name in metadata
curl -sS -X PATCH "${META_BASE_URL}/repos/${REPO_ID}" \
  -H "x-internal-api-key: ${INTERNAL_KEY}" \
  -H 'content-type: application/json' -H 'accept: application/json' \
  --data "{\"name\":\"${RENAMED}\"}" >/dev/null

# Ensure storage has a pretty URL for the new name (idempotent)
set +e
curl -sS -X POST "${STORAGE_HTTP_URL}/repos/${REPO_ID}/init" \
  -H 'content-type: application/json' -H 'accept: application/json' \
  --data "{\"ownerHandle\":\"${OWNER_HANDLE}\",\"name\":\"${RENAMED}\"}" >/dev/null
set -e

NEW_GIT_URL="${STORAGE_HTTP_URL}/git/${OWNER_HANDLE}/${RENAMED}.git"

# Both old and new pretty URLs should resolve to the same repoId.
expect_http_status_with_auth "${NEW_GIT_URL}/info/refs?service=git-upload-pack" "$PAT_READ_TOKEN" "200"
expect_http_status_with_auth "${OLD_GIT_URL}/info/refs?service=git-upload-pack" "$PAT_READ_TOKEN" "200"

echo "==> Conformance: transfer changes owner but keeps old URL working (alias)" >&2
NEW_OWNER_HANDLE="${OWNER_HANDLE}-to"
NEW_OWNER_ID="local-conf-${NEW_OWNER_HANDLE}"

# Update owner in metadata
curl -sS -X PATCH "${META_BASE_URL}/repos/${REPO_ID}" \
  -H "x-internal-api-key: ${INTERNAL_KEY}" \
  -H 'content-type: application/json' -H 'accept: application/json' \
  --data "{\"ownerType\":\"USER\",\"ownerId\":\"${NEW_OWNER_ID}\",\"ownerHandle\":\"${NEW_OWNER_HANDLE}\"}" >/dev/null

# Ensure storage has a pretty URL for the new owner (idempotent)
set +e
curl -sS -X POST "${STORAGE_HTTP_URL}/repos/${REPO_ID}/init" \
  -H 'content-type: application/json' -H 'accept: application/json' \
  --data "{\"ownerHandle\":\"${NEW_OWNER_HANDLE}\",\"name\":\"${RENAMED}\"}" >/dev/null
set -e

TRANSFER_NEW_URL="${STORAGE_HTTP_URL}/git/${NEW_OWNER_HANDLE}/${RENAMED}.git"

echo "==> Creating PAT for new owner (REPO_WRITE)" >&2
read -r PAT_NEW_OWNER_ID PAT_NEW_OWNER_TOKEN < <(create_pat_internal "$NEW_OWNER_ID" "$NEW_OWNER_HANDLE" '["REPO_WRITE"]' "conf-new-owner")
[[ -n "$PAT_NEW_OWNER_TOKEN" ]] || fail "failed to create new owner PAT"

echo "==> Ensuring OWNER grant for new owner" >&2
auth_post_json_no_echo "/grants" "{\"userId\":\"${NEW_OWNER_ID}\",\"userHandle\":\"${NEW_OWNER_HANDLE}\",\"repoId\":\"${REPO_ID}\",\"role\":\"OWNER\"}"

echo "==> Revoking old owner's explicit grant" >&2
set +e
curl -sS -X DELETE "${AUTH_BASE_URL}/grants?repoId=${REPO_ID}&userId=${OWNER_ID}" \
  -H "accept: application/json" \
  -H "x-internal-api-key: ${INTERNAL_KEY}" >/dev/null
set -e

echo "==> Conformance: new owner can access via new URL" >&2
expect_http_status_with_auth "${TRANSFER_NEW_URL}/info/refs?service=git-upload-pack" "$PAT_NEW_OWNER_TOKEN" "200"

echo "==> Conformance: new owner can still access via old URL (alias)" >&2
expect_http_status_with_auth "${NEW_GIT_URL}/info/refs?service=git-upload-pack" "$PAT_NEW_OWNER_TOKEN" "200"
expect_http_status_with_auth "${OLD_GIT_URL}/info/refs?service=git-upload-pack" "$PAT_NEW_OWNER_TOKEN" "200"

echo "==> Conformance: old owner PAT is denied after transfer" >&2
STATUS_OLD_OWNER=$(curl -sS -o /dev/null -w "%{http_code}" -H "authorization: $(basic_auth_header "codeza" "$PAT_READ_TOKEN")" "${TRANSFER_NEW_URL}/info/refs?service=git-upload-pack")
if [[ "$STATUS_OLD_OWNER" != "401" && "$STATUS_OLD_OWNER" != "403" ]]; then
  fail "expected 401/403 for old owner after transfer, got $STATUS_OLD_OWNER"
fi

echo "==> Conformance: revoke write PAT denies subsequent access" >&2
auth_post_json_no_echo "/pats/${PAT_WRITE_ID}/revoke" "{\"userId\":\"${OWNER_ID}\"}"

set +e
run_git_ls_remote "$PAT_WRITE_TOKEN" "$GIT_URL" >/dev/null 2>&1
RC=$?
set -e
if [[ $RC -eq 0 ]]; then
  fail "expected ls-remote to fail after token revoke"
fi

# best-effort cleanup: revoke read token too
auth_post_json_no_echo "/pats/${PAT_READ_ID}/revoke" "{\"userId\":\"${OWNER_ID}\"}" || true

echo "OK: internal-mode Smart HTTP conformance passed" >&2
