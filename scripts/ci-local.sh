#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export ROOT_DIR

usage() {
  cat >&2 <<'USAGE'
Usage:
  ./scripts/ci-local.sh               # run all steps (default)
  ./scripts/ci-local.sh --list        # list step names
  ./scripts/ci-local.sh --only NAME   # run only a named step (repeatable)
  ./scripts/ci-local.sh --from NAME   # run from a named step (inclusive)

Notes:
  - Step names must match the banner text exactly.
  - --only can be provided multiple times.
USAGE
}

STEP_ORDER=()
RUN_ONLY=()
RUN_FROM=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --list)
      LIST_ONLY=1
      shift
      ;;
    --only)
      [[ $# -ge 2 ]] || { echo "ERROR: --only requires a step name" >&2; usage; exit 2; }
      RUN_ONLY+=("$2")
      shift 2
      ;;
    --from)
      [[ $# -ge 2 ]] || { echo "ERROR: --from requires a step name" >&2; usage; exit 2; }
      RUN_FROM="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: unknown argument: $1" >&2
      usage
      exit 2
      ;;
  esac
done

need() {
  command -v "$1" >/dev/null 2>&1 || {
    echo "ERROR: missing required command: $1" >&2
    exit 1
  }
}

banner() {
  echo ""
  echo "== $1 ==" >&2
}

run_step() {
  local name="$1"
  shift
  banner "$name"
  "$@"
}

register_step() {
  STEP_ORDER+=("$1")
}

step_should_run() {
  local name="$1"

  if [[ -n "${LIST_ONLY:-}" ]]; then
    return 1
  fi

  if [[ ${#RUN_ONLY[@]} -gt 0 ]]; then
    local wanted
    for wanted in "${RUN_ONLY[@]}"; do
      if [[ "$name" == "$wanted" ]]; then
        return 0
      fi
    done
    return 1
  fi

  if [[ -n "$RUN_FROM" ]]; then
    if [[ "${RUN_FROM_ACTIVE:-0}" == "1" ]]; then
      return 0
    fi
    if [[ "$name" == "$RUN_FROM" ]]; then
      RUN_FROM_ACTIVE=1
      return 0
    fi
    return 1
  fi

  return 0
}

run_step_if_selected() {
  local name="$1"
  shift
  register_step "$name"
  if step_should_run "$name"; then
    run_step "$name" "$@"
  fi
}

generate_secret_hex_64() {
  od -An -N32 -tx1 /dev/urandom | tr -d ' \n'
}

export_default_if_unset() {
  local key="$1"
  local value="$2"
  if [[ -z "${!key:-}" ]]; then
    export "$key"="$value"
  fi
}

cd "$ROOT_DIR"

need node
need npm
need git
need bash
need curl
need python3
need docker

if ! docker compose version >/dev/null 2>&1; then
  echo "ERROR: docker compose (v2) is required" >&2
  exit 1
fi

# ------------------------
# repo:hygiene
# ------------------------
run_step_if_selected "repo:hygiene (CI-equivalent)" bash -lc '
  set -euo pipefail
  if git ls-files | grep -E "(^|/)node_modules/" >/dev/null; then
    echo "ERROR: node_modules is tracked by git." >&2
    git ls-files | grep -E "(^|/)node_modules/" | head -n 50 >&2
    exit 1
  fi

  tracked_env_files=$(git ls-files | grep -E "(^|/)\.env(\.|$)" | grep -v -E "\.example$" || true)
  if [ -n "$tracked_env_files" ]; then
    echo "ERROR: .env files are tracked by git." >&2
    echo "$tracked_env_files" | head -n 50 >&2
    exit 1
  fi

  node ./scripts/no_bypass_check.mjs
  node ./scripts/web_internal_header_guard.mjs
  node ./scripts/web_internal_headers_centralization_guard.mjs
  node ./scripts/web_gh_auth_wrapper_guard.mjs
  node ./scripts/web_gh_metadata_wrapper_guard.mjs
  node ./scripts/web_gh_router_wrapper_guard.mjs
  node ./scripts/web_gh_storage_wrapper_guard.mjs
  node ./scripts/web_gh_browse_wrapper_guard.mjs
  node ./scripts/web_git_hosting_no_prisma_guard.mjs
  node ./scripts/web_git_hosting_ui_no_prisma_guard.mjs
  node ./scripts/web_messages_api_no_prisma_guard.mjs
  node ./scripts/web_messages_ui_no_prisma_guard.mjs
  node ./scripts/web_push_api_no_prisma_guard.mjs
  node ./scripts/web_home_page_no_prisma_graph_guard.mjs
  node ./scripts/web_typeahead_api_no_prisma_guard.mjs
  node ./scripts/web_post_engagement_api_no_prisma_guard.mjs
  node ./scripts/web_core_pages_no_prisma_guard.mjs
  node ./scripts/web_profile_projects_spaces_pages_no_prisma_guard.mjs
  node ./scripts/web_auth_realtime_internal_dm_no_prisma_guard.mjs
  node ./scripts/web_api_responder_wrapper_guard.mjs
  node ./scripts/observability_log_schema_guard.mjs
  node ./scripts/web_observability_field_case_guard.mjs
  node ./scripts/web_env_var_contract_guard.mjs
  node ./scripts/web_base_url_env_guard.mjs
  node ./scripts/metadata_internal_key_check.mjs
  node ./scripts/no_allowlists_guard.mjs
  node ./scripts/git_hosting_docs_governance_guard.mjs
  node ./scripts/git_hosting_internal_header_trust_guard.mjs
  node ./scripts/git_hosting_correlation_id_guard.mjs
  node ./scripts/git_hosting_structured_logging_guard.mjs
  node ./scripts/git_hosting_metrics_baseline_guard.mjs
  node ./scripts/realtime_metrics_baseline_guard.mjs
'

# ------------------------
# docs:links
# ------------------------
run_step_if_selected "docs:links" bash ./scripts/docs_link_scan.sh

# ------------------------
# repo:separation_report (non-gating)
# ------------------------
run_step_if_selected "repo:separation_report (non-gating)" bash -lc '
  set -euo pipefail
  node ./scripts/web_separation_report.mjs
'

# ------------------------
# kernel:event_envelope_examples
# ------------------------
run_step_if_selected "kernel:event_envelope_examples" python3 ./scripts/event_envelope_validate.py

# ------------------------
# web:lint_typecheck_build (CI-equivalent)
# ------------------------
# Mirror CI defaults without overriding a developer's environment.
export_default_if_unset DATABASE_URL "postgresql://placeholder:placeholder@localhost:5432/portfolio_network?schema=public"
export_default_if_unset NEXTAUTH_SECRET "ci-nextauth-secret-0123456789abcdef"
export_default_if_unset REALTIME_SECRET "ci-realtime-secret-0123456789abcdef"
export_default_if_unset REALTIME_PUBLISH_SECRET "ci-realtime-publish-secret-0123456789abcdef"
export_default_if_unset GH_AUTH_INTERNAL_API_KEY "ci-gh-auth-internal-api-key-012345"
export_default_if_unset GH_AUTH_JWT_SECRET "ci-gh-auth-jwt-secret-0123456789abcdef"

run_step_if_selected "web:lint_typecheck_build" bash -lc '
  set -euo pipefail
  cd apps/web
  npm ci
  npm run lint
  npm run typecheck
  npm run build
  cd ../..
  PORT=${PORT:-3010} BASE_URL=${BASE_URL:-http://127.0.0.1:3010} bash ./scripts/ci-smoke-web-prod.sh
'

# ------------------------
# realtime:install
# ------------------------
run_step_if_selected "realtime:install" bash -lc '
  set -euo pipefail
  cd apps/realtime
  npm ci
  npm run lint --if-present
  npm run typecheck --if-present
  npm run test --if-present
'

# ------------------------
# dev-stack:smoke
# ------------------------
# CI provides these. For local, ensure they exist without leaking secrets.
if [[ -z "${REALTIME_SECRET:-}" ]]; then export REALTIME_SECRET="$(generate_secret_hex_64)"; fi
if [[ -z "${REALTIME_PUBLISH_SECRET:-}" ]]; then export REALTIME_PUBLISH_SECRET="$(generate_secret_hex_64)"; fi
run_step_if_selected "dev-stack:smoke" bash ./scripts/ci-smoke-dev-stack.sh

# ------------------------
# git-hosting:smoke + flow_smoke
# ------------------------
run_step_if_selected "git-hosting:smoke" bash ./scripts/ci-smoke-git-hosting.sh
run_step_if_selected "git-hosting:flow_smoke" bash ./scripts/ci-smoke-git-hosting-flow.sh

# ------------------------
# git-hosting:auth_golden_cases (local equivalent)
# ------------------------
# The CI job starts gh-auth + gh-metadata against ephemeral postgres/redis services.
# Locally we use the existing git-hosting CI-smoke compose to boot the same services,
# then run the golden-case runner against the published ports.
run_step_if_selected "git-hosting:auth_golden_cases (local equivalent)" bash -lc '
  set -euo pipefail
  COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/docker-compose.git-hosting.ci-smoke.yml}"
  export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-local-gh-golden-$(date +%s)}"

  if [[ -z "${CI:-}" ]] && [[ "${SMOKE_STRICT_SECRETS:-0}" != "1" ]]; then
    export GH_AUTH_INTERNAL_API_KEY="$(od -An -N32 -tx1 /dev/urandom | tr -d " \n")"
    export GH_AUTH_JWT_SECRET="$(od -An -N32 -tx1 /dev/urandom | tr -d " \n")"
  fi

  if [[ -z "${GH_AUTH_INTERNAL_API_KEY:-}" ]]; then
    echo "ERROR: GH_AUTH_INTERNAL_API_KEY must be set" >&2
    exit 1
  fi
  if [[ -z "${GH_AUTH_JWT_SECRET:-}" ]]; then
    echo "ERROR: GH_AUTH_JWT_SECRET must be set" >&2
    exit 1
  fi

  cleanup() {
    docker compose -f "$COMPOSE_FILE" down -v >/dev/null 2>&1 || true
  }
  trap cleanup EXIT

  docker compose -f "$COMPOSE_FILE" up -d --build

  get_port() {
    docker compose -f "$COMPOSE_FILE" port "$1" "$2" | awk -F: "{print \$NF}";
  }

  auth_port="$(get_port gh-auth 7102)"
  metadata_port="$(get_port gh-metadata 7101)"

  export GH_AUTH_BASE_URL="http://127.0.0.1:${auth_port}"
  export GH_METADATA_BASE_URL="http://127.0.0.1:${metadata_port}"

  # Wait for /healthz.
  node <<'NODE'
const urls = [
  process.env.GH_AUTH_BASE_URL + "/healthz",
  process.env.GH_METADATA_BASE_URL + "/healthz",
];
const deadline = Date.now() + 180_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  while (Date.now() < deadline) {
    const ok = [];
    for (const u of urls) {
      try {
        const res = await fetch(u, { headers: { accept: "application/json" } });
        ok.push(res.ok);
      } catch {
        ok.push(false);
      }
    }
    if (ok.every(Boolean)) process.exit(0);
    await sleep(1000);
  }
  console.error("timeout waiting for gh-auth/gh-metadata healthz");
  process.exit(1);
})();
NODE

  node git-hosting/scripts/auth-golden-cases.mjs
'

if [[ -n "${LIST_ONLY:-}" ]]; then
  for s in "${STEP_ORDER[@]}"; do
    echo "$s"
  done
  exit 0
fi

if [[ ${#RUN_ONLY[@]} -gt 0 ]]; then
  for wanted in "${RUN_ONLY[@]}"; do
    found=0
    for s in "${STEP_ORDER[@]}"; do
      if [[ "$s" == "$wanted" ]]; then
        found=1
        break
      fi
    done
    if [[ "$found" != "1" ]]; then
      echo "ERROR: unknown step name for --only: $wanted" >&2
      echo "Run: ./scripts/ci-local.sh --list" >&2
      exit 2
    fi
  done
fi

if [[ -n "$RUN_FROM" ]]; then
  found=0
  for s in "${STEP_ORDER[@]}"; do
    if [[ "$s" == "$RUN_FROM" ]]; then
      found=1
      break
    fi
  done
  if [[ "$found" != "1" ]]; then
    echo "ERROR: unknown step name for --from: $RUN_FROM" >&2
    echo "Run: ./scripts/ci-local.sh --list" >&2
    exit 2
  fi
fi

echo ""
echo "ALL LOCAL CI STEPS: PASS" >&2
