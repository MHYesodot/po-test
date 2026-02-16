# CI Baseline Gates (Platform)

Status: DRAFT

This document defines the minimum CI discipline for the monorepo.
It is intentionally platform-owned (not a single-layer checklist).

---

## 1) Goals

- Make builds reproducible across environments.
- Enforce the kernel contracts (events/auth) as early as possible.
- Prevent silent breakage and hidden coupling.

## 2) Required commands per package (baseline)

This is the authoritative list CI must run for each package.

### 2.1 apps/web

- `npm ci`
- `npm run lint`
- `npm run typecheck` (or equivalent)
- `npm run test` (if present)
- `npm run build`

### 2.2 apps/realtime

- `npm ci`
- `npm run lint` (if present)
- `npm run typecheck` (if present)
- `npm run test` (if present)
- `npm run build` (if present)

### 2.3 git-hosting (layer)

- CI contract is owned by the layer, but must satisfy platform gates:
  - build
  - tests
  - conformance checklist (kernel invariants)

## 3) Platform-wide required checks

### 3.1 Type safety

- Typecheck for TypeScript packages.

### 3.2 Lint / formatting

- Lint runs and fails builds on errors.

### 3.3 Build reproducibility

- Production builds must pass (e.g. Next.js `build`).

### 3.4 Docs reliability

- Link check for `docs/` (at least internal relative links).
- Ensure root `docs/README.md` remains the entrypoint.

Recommended command:

- `./scripts/docs_link_scan.sh`

### 3.5 Web runtime smoke (production)

- Ensure the web layer can boot in production mode (`next start`) and serve a minimal set of endpoints.

CI gate:
- GitLab job: `web:lint_typecheck_build` runs `scripts/ci-smoke-web-prod.sh`

### 3.6 Dev stack smoke (infra + realtime)

- Ensure core infra containers boot and health endpoints respond.

CI gate:
- GitLab job: `dev-stack:smoke` runs `scripts/ci-smoke-dev-stack.sh`

### 3.7 Git-hosting smoke (core services)

- Ensure core git-hosting services boot in production-like mode and answer `/healthz`.

Implementation notes (to avoid CI flakiness):
- Uses ephemeral published ports (no fixed `7101..7105` on the CI runner).
- Uses a unique Compose project name in CI to avoid cross-job collisions on networks/volumes.

CI gate:
- GitLab job: `git-hosting:smoke` runs `scripts/ci-smoke-git-hosting.sh`

Artifacts:
- Compose file: [docker-compose.git-hosting.ci-smoke.yml](../../docker-compose.git-hosting.ci-smoke.yml)
- Smoke script: [scripts/ci-smoke-git-hosting.sh](../../scripts/ci-smoke-git-hosting.sh)

Local notes:
- For local runs (not CI), the smoke scripts may generate ephemeral strong secrets to satisfy production env validation.
  - Disable this behavior with: `SMOKE_STRICT_SECRETS=1`
  - CI behavior is unchanged.
- If repo-root `.env` is not present, the scripts will also try `apps/web/.env` (common local dev location).

Related (end-to-end flow smoke):
- Script: [scripts/ci-smoke-git-hosting-flow.sh](../../scripts/ci-smoke-git-hosting-flow.sh)

### 3.8 Secrets discipline

- No plaintext secrets committed.
- CI should include a baseline secret-scan step (tool choice is an Open Decision).

### 3.9 Repo hygiene + no-bypass guard

- Prevent tracked `node_modules/` and tracked `.env` files.
- Prevent internal-identity header bypasses: any use of `x-internal-user-id` must enforce the kernel no-bypass rule.

CI gate:
- GitLab job: `repo:hygiene`

Local command:
- `node ./scripts/no_bypass_check.mjs`
- `node ./scripts/metadata_internal_key_check.mjs`
- `node ./scripts/no_allowlists_guard.mjs`

Additional policy:
- Guard scripts must be exception-free (no expandable allowlists). Enforcement: `scripts/no_allowlists_guard.mjs`.

### 3.10 Local CI equivalence (developer-run)

When GitLab shared runner compute minutes are exhausted or CI is temporarily unavailable, developers must still be able to produce CI-equivalent evidence locally.

Canonical local entrypoint:

- `./scripts/ci-local.sh`

Fast subset support:

- List steps: `./scripts/ci-local.sh --list`
- Run a single step: `./scripts/ci-local.sh --only 'web:lint_typecheck_build'`
- Run from a step onward: `./scripts/ci-local.sh --from 'dev-stack:smoke'`

Notes:

- Default behavior runs the full suite (platform baseline).
- Local runs should be treated as evidence when server-side pipelines cannot execute.

## 4) Contract validation (kernel gates)

These are “do not regress” checks.

### 4.1 Event envelope validation

- Ensure event envelope v1 examples remain valid JSON.
- Validate required fields presence (schema-check approach TBD).

### 4.2 Authorization golden cases

- Maintain a set of must-pass authorization fixtures for common actions.
- CI runs the fixture suite against the PDP implementation (or a reference evaluator).

Initial (v0) definition + runner:

- Definition: [docs/kernel/auth_golden_cases_v0.md](../kernel/auth_golden_cases_v0.md)
- Runner (local): `node git-hosting/scripts/auth-golden-cases.mjs`

Notes:
- The runner always executes contract-level PDP cases.
- If `GH_METADATA_BASE_URL` is reachable, it also runs a small seeded RBAC scenario against `gh-metadata`.
- `gh-metadata` is internal-only; seeded RBAC calls require `x-internal-api-key`.

CI gate:
- GitLab job: `git-hosting:auth_golden_cases`

Local CI-like smoke helper:
- `git-hosting/scripts/ci-smoke-auth-golden.sh`

## 5) Evidence requirements

Any task marked Done in the master plan should link evidence here (or in the PR):

- CI run URL
- Affected doc/spec link
- Test output summary

---

## 6) Definition of Done (DoD) enforcement via CI

CI enforcement is how we make “Done” mean the same thing across layers.

Minimum enforcement (platform-wide):

- CI MUST run the required commands for the touched package(s).
- CI MUST run docs reliability checks when `docs/**` changes.
- CI MUST fail the build on typecheck/lint/build failures.

Recommended enforcement mechanism:

- A required status check named `ci` (or equivalent) on the default branch.
- Branch protection requiring:
  - all required checks passing
  - up-to-date base branch (no stale merges)
  - at least 1 reviewer for kernel/architecture docs changes

Runbook:

- [docs/runbooks/gitlab_branch_protection_required_checks.md](../runbooks/gitlab_branch_protection_required_checks.md)

DoD ↔ evidence expectations:

- Any master plan task marked **Done** must link at least one Evidence item:
  - spec/ADR section link, and
  - a test/CI run or validation artifact (logs, screenshots, JSON validation output)

Local equivalence:

- CI commands must be runnable locally (no hidden CI-only steps).
- If a command is too slow for local use, it must have a documented fast subset.

---

## References

- Master plan: [docs/roadmap/master_work_plan_v5.md](master_work_plan_v5.md)
- Docs governance: [docs/architecture/docs_governance.md](../architecture/docs_governance.md)
