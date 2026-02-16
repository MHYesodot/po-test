# Epic — Search / Indexing (CZGIT-800)

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

## CZGIT-801 — Choose stack + POC

### CZGIT-801-S1 (DATA) — Benchmark plan
- corpuses: small/medium/large
- metrics: index time, query latency, memory

### CZGIT-801-S2 (DATA) — POC implementation
- run OpenSearch + Meili + PG trigram (subset)
- doc decision

## CZGIT-802 — Code search v1

### CZGIT-802-S1 (DATA) — Indexer worker
- consumes push events
- fetches repo snapshot at commit
- indexes files with path + content + repoId

### CZGIT-802-S2 (FS) — Authz filter on query
- enforce repo permissions at query time

### CZGIT-804 — UI

### CZGIT-804-S1 (FS+UX) — Search page
- route `/search`
- UI: query input, filters, results list with highlight

