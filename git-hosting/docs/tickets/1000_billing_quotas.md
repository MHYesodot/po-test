# Epic — Billing / Quotas (CZGIT-1000)

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

## CZGIT-1001 — Quotas model v1

### CZGIT-1001-S1 (FS/DATA) — Define billable meters
- storage bytes (git + LFS)
- bandwidth
- CI minutes

### CZGIT-1001-S2 (FS) — Enforcement hooks
- deny pushes when quota exceeded (configurable)

### CZGIT-1001-S3 (FS+UX) — Billing UI
- route `/orgs/:org/billing`
- usage cards + alerts

## CZGIT-1002 — Cost attribution

### CZGIT-1002-S1 (DATA) — Monthly rollups
- curated tables per org

