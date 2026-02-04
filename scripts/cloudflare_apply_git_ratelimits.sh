#!/usr/bin/env bash
set -euo pipefail

# Applies Codeza Git Hosting rate limiting rules to a Cloudflare zone via Rulesets API.
#
# Requirements:
#   - CF_API_TOKEN: API token with permission to edit zone rulesets / rate limiting
#   - CF_ZONE_ID: Cloudflare zone id
#
# Optional tuning (defaults match the runbook):
#   - CF_GIT_RL_READ_RPP (default 1200)
#   - CF_GIT_RL_WRITE_RPP (default 120)
#   - CF_GIT_RL_MISSING_AUTH_RPP (default 60)
#   - CF_GIT_RL_PERIOD (default 60)
#   - CF_GIT_RL_READ_TIMEOUT (default 60)
#   - CF_GIT_RL_WRITE_TIMEOUT (default 120)
#   - CF_GIT_RL_MISSING_AUTH_TIMEOUT (default 300)
#
# Plan notes:
#   Cloudflare plan limits the number of rate limiting rules per zone.
#   If you're on Free, set CF_PLAN=free (applies only the missing-auth rule).
#   Supported: free | pro | business | enterprise

: "${CF_API_TOKEN:?missing CF_API_TOKEN}"
: "${CF_ZONE_ID:?missing CF_ZONE_ID}"

API_BASE="https://api.cloudflare.com/client/v4"
PHASE="http_ratelimit"

PLAN="${CF_PLAN:-}"

default_period="60"
default_read_rpp="1200"
default_write_rpp="120"
default_miss_rpp="60"
default_read_to="60"
default_write_to="120"
default_miss_to="300"

desired_rules=("reads" "writes" "missing_auth")
case "${PLAN}" in
  "free")
    # Free plan typically supports only 1 rate limiting rule.
    # Use missing-auth at the edge; rely on origin rate limiting for read/write.
    desired_rules=("missing_auth")
    default_period="10"
    default_miss_rpp="10"
    default_miss_to="10"
    ;;
  "pro")
    # Pro plan often supports 2 rules. Missing-auth + writes is the best abuse/CPU tradeoff.
    desired_rules=("writes" "missing_auth")
    ;;
  "business"|"enterprise"|"")
    # Default: apply all three rules.
    ;;
  *)
    echo "Unknown CF_PLAN='${PLAN}'. Supported: free | pro | business | enterprise" >&2
    exit 2
    ;;
esac

READ_RPP="${CF_GIT_RL_READ_RPP:-$default_read_rpp}"
WRITE_RPP="${CF_GIT_RL_WRITE_RPP:-$default_write_rpp}"
MISS_RPP="${CF_GIT_RL_MISSING_AUTH_RPP:-$default_miss_rpp}"
PERIOD="${CF_GIT_RL_PERIOD:-$default_period}"

READ_TO="${CF_GIT_RL_READ_TIMEOUT:-$default_read_to}"
WRITE_TO="${CF_GIT_RL_WRITE_TIMEOUT:-$default_write_to}"
MISS_TO="${CF_GIT_RL_MISSING_AUTH_TIMEOUT:-$default_miss_to}"

expr_reads='http.request.uri.path contains "/git/" and (http.request.method eq "GET" or http.request.method eq "HEAD")'
expr_writes='http.request.method eq "POST" and http.request.uri.path contains "/git/" and http.request.uri.path contains "/git-receive-pack"'
# Prefer a robust missing/empty authorization check. If your zone plan/UI has issues with the header index,
# you can adjust this expression to use len(...) > 0 patterns.
expr_missing_auth='http.request.uri.path contains "/git/" and len(http.request.headers["authorization"]) eq 0'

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
  # Like cf(), but returns non-zero and prints response on errors.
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
  rule_id=$(python3 - <<PY
import json,sys
obj=json.loads(sys.stdin.read())
if not obj.get('success'):
  sys.exit(2)
rs=obj.get('result') or {}
rules=rs.get('rules') or []
for r in rules:
  if r.get('ref')=="$rule_ref":
    print(r.get('id') or "")
    break
PY
<<<"$entry")

  if [[ -n "${rule_id:-}" ]]; then
    echo "Updating rule ref=${rule_ref} id=${rule_id}"
    cf PUT "/zones/${CF_ZONE_ID}/rulesets/${ruleset_id}/rules/${rule_id}" "$rule_json" >/dev/null
    return
  fi

  echo "Creating rule ref=${rule_ref}"
  cf POST "/zones/${CF_ZONE_ID}/rulesets/${ruleset_id}/rules" "$rule_json" >/dev/null
}

main() {
  if [[ -n "${PLAN}" ]]; then
    echo "Plan mode: ${PLAN}"
  fi
  echo "Rules to apply: ${desired_rules[*]}"

  echo "Fetching ${PHASE} entrypoint ruleset..."
  local entry
  entry=$(get_entrypoint)

  local success
  success=$(python3 - <<'PY'
import json,sys
obj=json.loads(sys.stdin.read() or '{}')
print('true' if obj.get('success') else 'false')
PY
<<<"$entry")

  local ruleset_id=""
  if [[ "$success" == "true" ]]; then
    ruleset_id=$(python3 - <<'PY'
import json,sys
obj=json.loads(sys.stdin.read())
print((obj.get('result') or {}).get('id') or '')
PY
<<<"$entry")
  else
    # If not found, Cloudflare returns success=false with errors; treat as missing and create.
    ruleset_id=""
  fi

  if [[ -z "$ruleset_id" ]]; then
    echo "Entrypoint missing; attempting to create/update phase entrypoint for ${PHASE}..."

    local rules_payload
    rules_payload=$(python3 - <<PY
import json
rules=[]

def rl_rule(ref, desc, expr, rpp, timeout):
  return {
    "ref": ref,
    "description": desc,
    "expression": expr,
    "action": "block",
    "action_parameters": {
      "response": {
        "status_code": 429,
        "content_type": "application/json",
        "content": "{\"error\":\"rate_limited\"}" 
      }
    },
    "ratelimit": {
      "characteristics": ["cf.colo.id", "ip.src"],
      "period": int("$PERIOD"),
      "requests_per_period": int(rpp),
      "mitigation_timeout": int(timeout)
    },
    "enabled": True
  }

desired = set("${desired_rules[*]}".split())
if "reads" in desired:
  rules.append(rl_rule("codeza_git_reads_v1", "Codeza Git: reads (GET/HEAD)", "$expr_reads", "$READ_RPP", "$READ_TO"))
if "writes" in desired:
  rules.append(rl_rule("codeza_git_writes_v1", "Codeza Git: writes (receive-pack)", "$expr_writes", "$WRITE_RPP", "$WRITE_TO"))
if "missing_auth" in desired:
  rules.append(rl_rule("codeza_git_missing_auth_v1", "Codeza Git: missing Authorization", "$expr_missing_auth", "$MISS_RPP", "$MISS_TO"))

payload={
  "name": "codeza-git-rate-limits",
  "description": "Rate limiting for /git/* (Codeza Git Hosting)",
  "rules": rules
}
print(json.dumps(payload))
PY
)

    local put_out
    put_out=$(cf_try PUT "/zones/${CF_ZONE_ID}/rulesets/phases/${PHASE}/entrypoint" "$rules_payload")

    local put_success
    put_success=$(python3 - <<'PY'
import json,sys
obj=json.loads(sys.stdin.read() or '{}')
print('true' if obj.get('success') else 'false')
PY
<<<"$put_out")

    if [[ "$put_success" == "true" ]]; then
      ruleset_id=$(python3 - <<'PY'
import json,sys
obj=json.loads(sys.stdin.read() or '{}')
print((obj.get('result') or {}).get('id') or '')
PY
<<<"$put_out")

      if [[ -z "$ruleset_id" ]]; then
        echo "Failed to read ruleset id from entrypoint PUT response." >&2
        exit 1
      fi

      echo "Created/updated entrypoint ruleset id=${ruleset_id}"
    else
      echo "Entrypoint PUT failed; falling back to creating a standalone ruleset (may not activate automatically)." >&2

      local create_payload
      create_payload=$(python3 - <<PY
import json
obj=json.loads('''$rules_payload''')
payload={
  "name": obj.get("name") or "codeza-git-rate-limits",
  "description": obj.get("description") or "Rate limiting for /git/* (Codeza Git Hosting)",
  "kind": "zone",
  "phase": "$PHASE",
  "rules": obj.get("rules") or []
}
print(json.dumps(payload))
PY
)

      local created
      created=$(cf POST "/zones/${CF_ZONE_ID}/rulesets" "$create_payload")

      ruleset_id=$(python3 - <<'PY'
import json,sys
obj=json.loads(sys.stdin.read() or '{}')
if not obj.get('success'):
  print(json.dumps(obj, indent=2))
  sys.exit(1)
print((obj.get('result') or {}).get('id') or '')
PY
<<<"$created")

      if [[ -z "$ruleset_id" ]]; then
        echo "Failed to create ruleset." >&2
        exit 1
      fi

      echo "Created standalone ruleset id=${ruleset_id}"
      echo "NOTE: Cloudflare may require rate limiting rules to be in the phase entrypoint ruleset."
      echo "If your zone does not pick these up, create the entrypoint in the dashboard then re-run this script." 
      return
    fi
  fi

  echo "Entrypoint ruleset id=${ruleset_id}"

  # Ensure/Update rules in the entrypoint ruleset.
  local rule_reads
  rule_reads=$(python3 - <<PY
import json
print(json.dumps({
  "ref": "codeza_git_reads_v1",
  "description": "Codeza Git: reads (GET/HEAD)",
  "expression": "$expr_reads",
  "action": "block",
  "action_parameters": {
    "response": {"status_code": 429, "content_type": "application/json", "content": "{\\\"error\\\":\\\"rate_limited\\\"}"}
  },
  "ratelimit": {"characteristics": ["cf.colo.id", "ip.src"], "period": int("$PERIOD"), "requests_per_period": int("$READ_RPP"), "mitigation_timeout": int("$READ_TO")},
  "enabled": True
}))
PY
)

  local rule_writes
  rule_writes=$(python3 - <<PY
import json
print(json.dumps({
  "ref": "codeza_git_writes_v1",
  "description": "Codeza Git: writes (receive-pack)",
  "expression": "$expr_writes",
  "action": "block",
  "action_parameters": {
    "response": {"status_code": 429, "content_type": "application/json", "content": "{\\\"error\\\":\\\"rate_limited\\\"}"}
  },
  "ratelimit": {"characteristics": ["cf.colo.id", "ip.src"], "period": int("$PERIOD"), "requests_per_period": int("$WRITE_RPP"), "mitigation_timeout": int("$WRITE_TO")},
  "enabled": True
}))
PY
)

  local rule_missing
  rule_missing=$(python3 - <<PY
import json
print(json.dumps({
  "ref": "codeza_git_missing_auth_v1",
  "description": "Codeza Git: missing Authorization",
  "expression": "$expr_missing_auth",
  "action": "block",
  "action_parameters": {
    "response": {"status_code": 429, "content_type": "application/json", "content": "{\\\"error\\\":\\\"rate_limited\\\"}"}
  },
  "ratelimit": {"characteristics": ["cf.colo.id", "ip.src"], "period": int("$PERIOD"), "requests_per_period": int("$MISS_RPP"), "mitigation_timeout": int("$MISS_TO")},
  "enabled": True
}))
PY
)

  for r in "${desired_rules[@]}"; do
    case "$r" in
      "reads")
        ensure_rule "$ruleset_id" "codeza_git_reads_v1" "$rule_reads"
        ;;
      "writes")
        ensure_rule "$ruleset_id" "codeza_git_writes_v1" "$rule_writes"
        ;;
      "missing_auth")
        ensure_rule "$ruleset_id" "codeza_git_missing_auth_v1" "$rule_missing"
        ;;
    esac
  done

  echo "Done."
}

main "$@"
