# Authorization Golden Cases v0

Status: DRAFT

This document defines a **must-pass** suite of authorization fixtures.

Goal:
- Prevent regressions in the PDP contract and privileged endpoint hardening.
- Provide a stable, minimal set of checks that CI can enforce.

Non-goals (v0):
- Proving the full policy model (RBAC/ABAC/hybrid is still an Open Decision).
- End-to-end repo lifecycle + policy correctness.

---

## v0 scope (contract-level)

The first suite is intentionally **contract-level** and does not require seeded DB state.
It validates:
- Internal key enforcement for privileged PDP endpoints.
- Stable response shape for deny decisions.
- Stable reason codes for unsupported inputs.

### Target endpoint

- `POST /pdp/decide` on `gh-auth`

### Required headers

- `x-internal-api-key: <INTERNAL_API_KEY>`

---

## Must-pass cases (v0)

### Case A — Missing internal key

- Request: valid `/pdp/decide` body, **no** `x-internal-api-key`
- Expected: `401` with JSON `{ "error": "unauthorized" }`

### Case B — Invalid request body

- Request: invalid body, **with** `x-internal-api-key`
- Expected: `400` with JSON `{ "error": "invalid_request" }`

### Case C — Unsupported artifact type

- Request: `artifact_ref.type != "repo"`, **with** `x-internal-api-key`
- Expected: `200` with JSON:
  - `allowed: false`
  - `decision_id: string`
  - `policy_ids: string[]`
  - `reason: "unsupported_artifact"`

### Case D — Unsupported action

- Request: `action` not in `{ repo.read, repo.write, repo.admin }`, **with** `x-internal-api-key`
- Expected: `200` with JSON:
  - `allowed: false`
  - `decision_id: string`
  - `policy_ids: string[]`
  - `reason: "unsupported_action"`

---

## Reference runner (local)

A minimal runner exists at:

- `git-hosting/scripts/auth-golden-cases.mjs`

Example:

```bash
GH_AUTH_BASE_URL=http://localhost:7102 \
GH_AUTH_INTERNAL_API_KEY=dev-internal-api-key-change-me \
GH_METADATA_BASE_URL=http://localhost:7101 \
node git-hosting/scripts/auth-golden-cases.mjs
```

Notes:
- The runner always executes the **contract-level** cases defined in this document.
- If `GH_METADATA_BASE_URL` is reachable, the runner additionally executes a small **seeded RBAC** scenario that:
  - Creates a repo in `gh-metadata`
  - Upserts repo grants in `gh-auth` (`READ` -> `WRITE`)
  - Validates allow/deny behavior for `repo.read`/`repo.write`
  - Archives the repo and validates `repo.write` is denied with reason `archived`
- `gh-metadata` is internal-only: the seeded scenario authenticates to metadata with `x-internal-api-key` (using `GH_AUTH_INTERNAL_API_KEY`).
- The seeded scenario mutates local dev state (creates a repo and grants) and is skipped if metadata is not reachable.

Local CI-like smoke helper:
- `git-hosting/scripts/ci-smoke-auth-golden.sh`

---

## CI integration (planned)

Once the git-hosting slice is available in CI, the runner should be executed as a required check.
See:
- `docs/roadmap/ci_baseline_gates.md` (Authorization golden cases)
