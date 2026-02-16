# Epic — Data Platform (CZGIT-1200)

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

מטרת האפיק: להפוך את כל האירועים (git/pr/ci/webhooks/issues) ל־warehouse עם backfill, DQ, dashboards ומודלי עלות.

## CZGIT-1201 — Event contracts

### CZGIT-1201-S1 (DATA) — Canonical event registry
- create `git-hosting/contracts/events/*`
- JSON Schema per event

### CZGIT-1201-S2 (DATA) — Compatibility tests
- CI job validates schema evolution

## CZGIT-1202 — Ingestion pipeline

### CZGIT-1202-S1 (DATA) — Raw landing tables
- include idempotency keys, ingestion time

### CZGIT-1202-S2 (DATA) — Dedupe + late-arrival handling
- algorithm: windowed dedupe by eventId

### CZGIT-1202-S3 (DATA) — Backfill/replay runbook

## CZGIT-1203 — Dashboards

### CZGIT-1203-S1 (DATA) — Activation + retention
### CZGIT-1203-S2 (DATA) — Repo activity + CI usage
### CZGIT-1203-S3 (DATA) — Webhook reliability

## CZGIT-1204 — Data quality

### CZGIT-1204-S1 (DATA) — DQ rules
- lag, duplicates, nullability

### CZGIT-1204-S2 (DATA) — Alerts

