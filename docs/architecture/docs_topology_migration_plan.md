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

## Rollback strategy

- Because the migration is file moves + link edits, rollback is revert-able as a single PR.

## Open decisions

- Docs versioning policy: docs follow main branch only vs release tags.
- Whether to keep shims under `git-hosting/docs/*` permanently.
