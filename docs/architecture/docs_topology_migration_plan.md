# Platform Documentation Topology — Migration Plan (Draft)

Status: DRAFT

Goal: Move platform-wide documentation to a repo-root `docs/` structure that reflects ownership boundaries and prevents architectural coupling.

This plan explicitly preserves existing docs (notably `git-hosting/docs/*`) until a dedicated migration PR executes file moves.

---

## Target documentation tree

- `/docs/kernel/*`
- `/docs/architecture/*`
  - `/docs/architecture/adrs/*`
- `/docs/roadmap/*`
- `/docs/runbooks/*`
- `/docs/layers/git-hosting/*`
- `/docs/layers/web/*`
- `/docs/layers/realtime/*`
- `/docs/layers/future/*`

## Governance rules (effective immediately)

1) Platform master plans MUST live under `/docs/*` at repo root.
2) Layer-specific docs MUST live under `/docs/layers/<layer>/*`.
3) No new platform-wide doc may be introduced under a layer directory (e.g. not under `git-hosting/`).
4) Every non-trivial architectural decision requires an ADR under `/docs/architecture/adrs/`.
5) Docs are contracts: if docs are stale, architecture is broken.

## Current state (as-is)

- Platform gateway README exists at repo root.
- Substantial master planning exists under `git-hosting/docs/*`.

Risk: Master plans embedded in a layer subtree create ownership ambiguity and hidden coupling.

## Seed inventory (git-hosting legacy) — mapping table (DOC-040-T02)

This is an initial mapping seed for the dedicated migration PR.
It is intentionally incomplete and should be updated as we discover more docs.

Legend:

- **Doc Class**: `roadmap | kernel | architecture | runbook | layer`
- **Owner**: `Platform Foundations | Kernel WG | Layer (git-hosting)`
- **Shim Needed**: `yes` when external links are likely or when referenced from other docs

| Doc Class | Old Path | New Path (target) | Owner | Shim Needed | Notes |
|---|---|---|---|---|---|
| layer | git-hosting/docs/00_spec_map.md | docs/layers/git-hosting/spec_map.md | Layer (git-hosting) | yes | Keep layer-owned spec map under layer docs. |
| layer | git-hosting/docs/01_tickets.md | docs/layers/git-hosting/tickets_overview.md | Layer (git-hosting) | yes | Overview index for ticketing. |
| layer | git-hosting/docs/02_git_data_plane_mvp.md | docs/layers/git-hosting/data_plane_mvp.md | Layer (git-hosting) | yes | Layer-owned architecture notes. |
| layer | git-hosting/docs/03_prd_full.md | docs/layers/git-hosting/prd_full.md | Layer (git-hosting) | yes | Git-hosting product/spec doc. |
| layer | git-hosting/docs/04_roadmap_sprints.md | docs/layers/git-hosting/roadmap_sprints.md | Layer (git-hosting) | yes | Layer roadmap; master plan remains platform-owned. |
| layer | git-hosting/docs/05_jira_backlog.md | docs/layers/git-hosting/jira_backlog.md | Layer (git-hosting) | yes | Layer backlog details. |
| layer | git-hosting/docs/06_sprint_allocation_capacity.md | docs/layers/git-hosting/sprint_capacity.md | Layer (git-hosting) | yes | Layer capacity planning. |
| layer | git-hosting/docs/07_execution_level_tickets.md | docs/layers/git-hosting/execution_tickets.md | Layer (git-hosting) | yes | Layer execution ticketing doc. |
| layer | git-hosting/docs/08_progress_tracker.md | docs/layers/git-hosting/progress_tracker.md | Layer (git-hosting) | yes | Keep authoritative until migrated; platform master plan links to it via legacy index. |
| layer | git-hosting/docs/tickets/00_index.md | docs/layers/git-hosting/tickets/00_index.md | Layer (git-hosting) | yes | Tickets pack index. |
| layer | git-hosting/docs/tickets/100_git_https_ga.md | docs/layers/git-hosting/tickets/100_git_https_ga.md | Layer (git-hosting) | yes | |
| layer | git-hosting/docs/tickets/120_auth_tokens_rbac.md | docs/layers/git-hosting/tickets/120_auth_tokens_rbac.md | Layer (git-hosting) | yes | |
| layer | git-hosting/docs/tickets/140_repo_lifecycle.md | docs/layers/git-hosting/tickets/140_repo_lifecycle.md | Layer (git-hosting) | yes | |
| layer | git-hosting/docs/tickets/160_storage_quarantine.md | docs/layers/git-hosting/tickets/160_storage_quarantine.md | Layer (git-hosting) | yes | |
| layer | git-hosting/docs/tickets/180_repo_browsing.md | docs/layers/git-hosting/tickets/180_repo_browsing.md | Layer (git-hosting) | yes | |
| layer | git-hosting/docs/tickets/200_ssh.md | docs/layers/git-hosting/tickets/200_ssh.md | Layer (git-hosting) | yes | |
| layer | git-hosting/docs/tickets/220_lfs.md | docs/layers/git-hosting/tickets/220_lfs.md | Layer (git-hosting) | yes | |
| layer | git-hosting/docs/tickets/300_branch_protection.md | docs/layers/git-hosting/tickets/300_branch_protection.md | Layer (git-hosting) | yes | |
| layer | git-hosting/docs/tickets/400_prs.md | docs/layers/git-hosting/tickets/400_prs.md | Layer (git-hosting) | yes | |
| layer | git-hosting/docs/tickets/500_ci.md | docs/layers/git-hosting/tickets/500_ci.md | Layer (git-hosting) | yes | Platform CI baseline stays in docs/roadmap/ci_baseline_gates.md; this remains layer-specific. |
| layer | git-hosting/docs/tickets/600_issues_boards.md | docs/layers/git-hosting/tickets/600_issues_boards.md | Layer (git-hosting) | yes | |
| layer | git-hosting/docs/tickets/700_webhooks_integrations.md | docs/layers/git-hosting/tickets/700_webhooks_integrations.md | Layer (git-hosting) | yes | |
| layer | git-hosting/docs/tickets/800_search_indexing.md | docs/layers/git-hosting/tickets/800_search_indexing.md | Layer (git-hosting) | yes | |
| layer | git-hosting/docs/tickets/900_compliance_admin.md | docs/layers/git-hosting/tickets/900_compliance_admin.md | Layer (git-hosting) | yes | |
| layer | git-hosting/docs/tickets/1000_billing_quotas.md | docs/layers/git-hosting/tickets/1000_billing_quotas.md | Layer (git-hosting) | yes | |
| layer | git-hosting/docs/tickets/1200_data_platform.md | docs/layers/git-hosting/tickets/1200_data_platform.md | Layer (git-hosting) | yes | |
| runbook | git-hosting/docs/runbooks/cloudflare_git_edge_rules.md | docs/layers/git-hosting/runbooks/cloudflare_git_edge_rules.md | Layer (git-hosting) | yes | |
| runbook | git-hosting/docs/runbooks/rbac_smoke_test.md | docs/layers/git-hosting/runbooks/rbac_smoke_test.md | Layer (git-hosting) | yes | |
| runbook | git-hosting/docs/runbooks/vscode_git_credentials.md | docs/layers/git-hosting/runbooks/vscode_git_credentials.md | Layer (git-hosting) | yes | |

Notes:

- This mapping keeps git-hosting docs **layer-owned** under `docs/layers/git-hosting/`.
- Platform-wide docs (master plan, kernel spec, ADRs, CI baseline, docs governance) remain under `docs/` root.
- The dedicated migration PR will implement this mapping (moves + shims + link updates).

## Preservation strategy (no loss)

- Existing docs under `git-hosting/docs/*` remain unchanged until migration execution.
- A root-level index points to legacy docs:
  - `/docs/layers/git-hosting/legacy_plans_index.md`

## Migration execution (when approved)

### Step 1 — Inventory
- Create mapping table: old path → new path.
- Classify each doc as:
  - kernel
  - architecture
  - roadmap
  - runbook
  - layer (git-hosting/web/realtime)

### Step 2 — Create destination stubs + indices
- Ensure `/docs/README.md` is the entrypoint.
- Add per-area index pages.

### Step 3 — Move files (single PR)
- Move content, preserve filenames where possible.
- Prefer minimal diffs (move-only).

### Step 4 — Update references
- Update links in:
  - repo root README
  - layer READMEs
  - internal cross-links

### Step 4a — Reference update checklist (DOC-040-T05)

Use this checklist during (and after) the migration PR.

#### A) Build the mapping table

Create/maintain a mapping table for moved docs.

Template:

| Doc Class | Old Path | New Path | Owner | Shim Needed | Notes |
|---|---|---|---|---|---|
| roadmap | git-hosting/docs/... | docs/roadmap/... | Platform Foundations | yes/no | |

#### B) Update known entrypoints

- Root README
  - Ensure it links to `docs/README.md` and the master plan.
- `docs/README.md`
  - Ensure it links to: master plan, kernel spec, ADR index, docs governance, CI baseline.
- ADR index
  - Ensure `docs/architecture/adrs/README.md` links all binding ADRs.

#### C) Update layer entrypoints

- `apps/web/README.md`
- `apps/realtime/README.md` (if present)
- `git-hosting/README.md`
- Any `docs/layers/<layer>/README.md` indexes

Rules:

- Platform-wide plans must not be linked as “authoritative” from inside a layer subtree.
- Layers may link to platform docs, but platform docs should not depend on layer-local paths except via legacy indices.

#### D) Update internal cross-links

- Within `docs/`:
  - Prefer relative links.
  - Avoid deep links into legacy unless via a legacy index.

#### E) Legacy compatibility (shims)

If there is a high chance of external references to legacy paths:

- Keep minimal shim files at old paths that link to the new locations.
- Shims must include:
  - one-line “Moved to …” link
  - date of move
  - optional pointer to the migration PR

#### F) Verification

- Manual navigation checks:
  - Start from `docs/README.md` → master plan → kernel spec → ADRs.
  - Confirm legacy index still resolves and is accurate.

- Link checks:
  - Run any existing link-check script (or add one later under CI-050).
  - Spot check common link types:
    - `../architecture/...`
    - `../roadmap/...`
    - links into `git-hosting/docs/...`

### Step 5 — Redirect/compat strategy (optional)
- If external links exist, keep small “shim” files at old locations that link to the new locations.

### Step 6 — Link validation
- Run a link-check script (or manual verification if absent) to confirm no broken internal links.

---

## Migration PR Checklist (DOC-040-T06)

This checklist is intended to be copied into the dedicated migration PR description.
It is designed to minimize risk: one PR, mostly `git mv`, minimal content edits.

### 0) Preconditions

- Mapping table reviewed and agreed: see [Seed inventory (git-hosting legacy) — mapping table (DOC-040-T02)](#seed-inventory-git-hosting-legacy--mapping-table-doc-040-t02)
- Docs governance rules accepted: `docs/architecture/docs_governance.md`
- Decision made on shims:
  - Default: keep shims for legacy entrypoints and commonly-linked docs.

### 1) Create the destination tree

- Ensure the destination directories exist under `docs/`.
- Create/confirm these entrypoints:
  - `docs/README.md`
  - `docs/architecture/adrs/README.md`
  - `docs/layers/git-hosting/legacy_plans_index.md`

### 2) Execute file moves (minimal diffs)

- Prefer `git mv`.
- Avoid content edits during moves unless required for link repairs.

Example pattern:

```bash
git mv git-hosting/docs/08_progress_tracker.md docs/layers/git-hosting/progress_tracker.md
```

### 3) Add shims (if enabled)

For each moved legacy file that is likely referenced externally:

- Leave a small shim at the old path pointing to the new path.

Shim template:

```markdown
# Moved

This document moved to: ../..../docs/layers/git-hosting/<new-file>.md

Moved on: 2026-02-08
```

### 4) Update references (only what is necessary)

Must-update targets:

- Root README: ensure it still points to `docs/README.md` and platform entrypoints.
- `docs/README.md`: ensure it remains a stable entrypoint.
- Cross-links inside `docs/` to moved files.

Migration rule:

- Platform docs should not depend on deep legacy paths except via `docs/layers/git-hosting/legacy_plans_index.md`.

### 5) Verification commands

These commands are intentionally simple and do not require new tooling.

- Preferred docs link scan:

```bash
./scripts/docs_link_scan.sh
```

- Confirm moved files exist:

```bash
test -f docs/README.md && test -f docs/roadmap/master_work_plan_v5.md
```

- Basic broken-link scan (heuristic):

```bash
grep -RIn --include='*.md' '](git-hosting/docs/' docs || true
```

- Verify that legacy index still resolves and points to correct targets:

```bash
grep -RIn --include='*.md' 'legacy_plans_index.md' docs
```

### 6) Manual navigation test

- Start at `docs/README.md`.
- Navigate to:
  - master plan → kernel spec → ADR index
  - legacy index → progress tracker → at least 2 tickets

### 7) Rollback plan

- If anything is wrong: revert the PR.
- If only links are wrong: fix links in a follow-up PR; do not “half-migrate” files.

## Rollback strategy

- Because the migration is file moves + link edits, rollback is revert-able as a single PR.

## Open decisions

- Docs versioning policy: docs follow main branch only vs release tags.
- Whether to keep shims under `git-hosting/docs/*` permanently.
