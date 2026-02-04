#!/usr/bin/env bash
set -euo pipefail

# Applies a Cloudflare Cache Rule to bypass caching for Codeza Git Hosting under /git/*.
#
# Requirements:
#   - CF_API_TOKEN: API token with permission to edit zone cache rules / rulesets
#   - CF_ZONE_ID: Cloudflare zone id
#
# Notes:
#   - This uses the Rulesets API and deploys to the `http_request_cache_settings` phase entrypoint.
#   - Idempotent: creates or updates a single rule with a stable `ref`.

: "${CF_API_TOKEN:?missing CF_API_TOKEN}"
: "${CF_ZONE_ID:?missing CF_ZONE_ID}"

API_BASE="https://api.cloudflare.com/client/v4"
PHASE="http_request_cache_settings"

RULE_REF="codeza_git_cache_bypass_v1"
RULE_DESC="Codeza Git: bypass cache for /git/*"

# Use a conservative expression that works with older parsers.
EXPR='http.request.uri.path contains "/git/"'

cf() {
  local method="$1"; shift
  local path="$1"; shift
  local data="${1:-}"

  if [[ -n "$data" ]]; then
    curl -sS --fail \
      -X "$method" \
      -H "Authorization: Bearer ${CF_API_TOKEN}" \
      -H "Content-Type: application/json" \
      "${API_BASE}${path}" \
      --data "$data"
  else
    curl -sS --fail \
      -X "$method" \
      -H "Authorization: Bearer ${CF_API_TOKEN}" \
      "${API_BASE}${path}"
  fi
}

cf_try() {
  local method="$1"; shift
  local path="$1"; shift
  local data="${1:-}"
  set +e
  local out
  if [[ -n "$data" ]]; then
    out=$(curl -sS \
      -X "$method" \
      -H "Authorization: Bearer ${CF_API_TOKEN}" \
      -H "Content-Type: application/json" \
      "${API_BASE}${path}" \
      --data "$data")
  else
    out=$(curl -sS \
      -X "$method" \
      -H "Authorization: Bearer ${CF_API_TOKEN}" \
      "${API_BASE}${path}")
  fi
  local code=$?
  set -e
  printf '%s' "$out"
  return $code
}

get_entrypoint() {
  cf_try GET "/zones/${CF_ZONE_ID}/rulesets/phases/${PHASE}/entrypoint"
}

ensure_rule() {
  local ruleset_id="$1"
  local rule_ref="$2"
  local rule_json="$3"

  local entry
  entry=$(cf GET "/zones/${CF_ZONE_ID}/rulesets/phases/${PHASE}/entrypoint")

  local rule_id
  rule_id=$(python3 -c 'import json,sys; obj=json.loads(sys.stdin.read() or "{}");
sys.exit(2) if not obj.get("success") else None
rs=obj.get("result") or {}
rules=rs.get("rules") or []
ref=sys.argv[1]
out=""
for r in rules:
  if r.get("ref")==ref:
    out=r.get("id") or ""
    break
sys.stdout.write(out)
' "$rule_ref" <<<"$entry")

  if [[ -n "${rule_id:-}" ]]; then
    echo "Updating rule ref=${rule_ref} id=${rule_id}"
    cf PATCH "/zones/${CF_ZONE_ID}/rulesets/${ruleset_id}/rules/${rule_id}" "$rule_json" >/dev/null
    return
  fi

  echo "Creating rule ref=${rule_ref}"
  cf POST "/zones/${CF_ZONE_ID}/rulesets/${ruleset_id}/rules" "$rule_json" >/dev/null
}

main() {
  echo "Fetching ${PHASE} entrypoint ruleset..."
  local entry
  entry=$(get_entrypoint)

  local success
  success=$(python3 -c 'import json,sys; obj=json.loads(sys.stdin.read() or "{}"); sys.stdout.write("true" if obj.get("success") else "false")' <<<"$entry")

  local ruleset_id=""
  if [[ "$success" == "true" ]]; then
    ruleset_id=$(python3 -c 'import json,sys; obj=json.loads(sys.stdin.read() or "{}"); sys.stdout.write((obj.get("result") or {}).get("id") or "")' <<<"$entry")
  fi

  local entrypoint_payload
  entrypoint_payload=$(RULE_REF="$RULE_REF" RULE_DESC="$RULE_DESC" EXPR="$EXPR" python3 - <<'PY'
import json
import os

payload = {
  "name": "codeza-git-cache-rules",
  "description": "Cache settings for /git/* (Codeza Git Hosting)",
  "rules": [
    {
      "ref": os.environ["RULE_REF"],
      "description": os.environ["RULE_DESC"],
      "expression": os.environ["EXPR"],
      "action": "set_cache_settings",
      "action_parameters": {"cache": False},
      "enabled": True,
    }
  ],
}

print(json.dumps(payload))
PY
  )

  if [[ -z "$ruleset_id" ]]; then
    echo "Entrypoint missing; creating/updating phase entrypoint for ${PHASE}..."
    local out
    out=$(cf_try PUT "/zones/${CF_ZONE_ID}/rulesets/phases/${PHASE}/entrypoint" "$entrypoint_payload")

    local put_success
    put_success=$(python3 -c 'import json,sys; obj=json.loads(sys.stdin.read() or "{}"); sys.stdout.write("true" if obj.get("success") else "false")' <<<"$out")

    if [[ "$put_success" != "true" ]]; then
      echo "Failed to create/update cache rules entrypoint via API." >&2
      echo "$out" >&2
      exit 1
    fi

    ruleset_id=$(python3 -c 'import json,sys; obj=json.loads(sys.stdin.read() or "{}"); sys.stdout.write((obj.get("result") or {}).get("id") or "")' <<<"$out")

    if [[ -z "$ruleset_id" ]]; then
      echo "Cache rules entrypoint update succeeded, but could not read ruleset id." >&2
      echo "$out" >&2
      exit 1
    fi

    echo "Created/updated entrypoint ruleset id=${ruleset_id}"
    echo "Done."
    return
  fi

  echo "Entrypoint ruleset id=${ruleset_id}"

  local rule_json
  rule_json=$(RULE_REF="$RULE_REF" RULE_DESC="$RULE_DESC" EXPR="$EXPR" python3 - <<'PY'
import json
import os

print(json.dumps({
  "ref": os.environ["RULE_REF"],
  "description": os.environ["RULE_DESC"],
  "expression": os.environ["EXPR"],
  "action": "set_cache_settings",
  "action_parameters": {"cache": False},
  "enabled": True,
}))
PY
  )

  ensure_rule "$ruleset_id" "$RULE_REF" "$rule_json"

  echo "Done."
}

main "$@"
