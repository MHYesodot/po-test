# README & DX Reliability Audit (Draft)

Status: DRAFT

Purpose: Evaluate documentation trustworthiness and define a “Guaranteed Working Quickstart” contract.

---

## Reliability score table (initial)

Scores: 1 (low) → 5 (high)

| Dimension | Score | Notes |
|---|---:|---|
| Architecture accuracy | 4 | Root README is broadly truthful about layers and infra |
| Onboarding reliability | 3 | One-command dev exists; depends on local env and Docker assumptions |
| Operational maturity signaling | 2 | Deploy doc is honest but incomplete for real production readiness |
| Dev vs prod separation | 3 | Present but needs explicit matrices and guarantees |
| Trust signals (tests/CI) | 2 | CI gates and “must pass” validation need formalization |

## Findings

- Current docs are architecturally honest but operationally incomplete.
- Biggest doc risk is topology/ownership: platform plans historically live inside git-hosting docs.

## Recent quickstart reliability fixes (implemented)

- Web DB port alignment: ensure new clones default to Postgres on `localhost:5433` (to avoid collisions with local Postgres on `:5432`).
  - Evidence: [apps/web/.env.example](../../apps/web/.env.example)
- Realtime startup reliability: avoid container-side `npm install` during `docker compose up` (was crashing) and install realtime deps on the host during `scripts/dev.sh`.
  - Evidence: [docker-compose.yml](../../docker-compose.yml), [scripts/dev.sh](../../scripts/dev.sh)

- Next.js dev stability: avoid missing `vendor-chunks/*` server modules in dev (observed with Neo4j driver) by disabling server-side chunk splitting in dev and externalizing Neo4j packages.
  - Evidence: [apps/web/next.config.ts](../../apps/web/next.config.ts)

- TypeScript production-only config: keep `.next/*` generated artifacts out of the TypeScript program (prevents “file not found” after cleaning `.next`).
  - Evidence: [apps/web/tsconfig.json](../../apps/web/tsconfig.json)

- Git-hosting CI smoke reliability: avoid fixed host port collisions and make the smoke gate safe for concurrent CI jobs.
  - Evidence: [docker-compose.git-hosting.ci-smoke.yml](../../docker-compose.git-hosting.ci-smoke.yml)
  - Evidence: [scripts/ci-smoke-git-hosting.sh](../../scripts/ci-smoke-git-hosting.sh)
  - Evidence: [GitLab CI baseline pipeline](../../.gitlab-ci.yml)

---

## “Guaranteed Working Quickstart” spec

### Contract
If prerequisites are satisfied, running the quickstart must produce:
- Web reachable
- Realtime health endpoint reachable
- Git-hosting services health endpoints reachable (when git-hosting is enabled)

### Prerequisites (must be explicit)
- Docker installed and running
- Node.js installed (version range defined)
- Ports available (documented list)

### Steps
1) Start dev stack
- `bash scripts/dev.sh`

2) Verify
- `bash scripts/status.sh`

3) URLs
- `bash scripts/urls.sh`

### Validation checklist (manual)
- Load `http://localhost:3000`
- Confirm realtime health endpoint
- Confirm git-hosting health endpoints when enabled

### Known failure modes (must be documented)
- Port conflicts
- Docker not running
- Missing env vars
- Prisma migration failures
- Realtime health not reachable (service crashed before binding port)

---

## Dev vs Prod separation plan (documentation)

- Create an explicit env var matrix:
  - dev defaults
  - prod required
  - prod optional
- Separate:
  - local docker-compose workflows
  - production compose workflows
- Add production maturity disclaimer aligned to operational reality.

---

## CI baseline plan (documentation)

Minimum required checks per layer:
- Build
- Typecheck
- Lint
- Smoke tests (health endpoints)
- Contract checks (event schema + auth golden cases)

Definition of Done (DoD) policy:
- No task is “done” until build/tests pass and manual behavior matches expected.
