# Epic — Issues / Boards (CZGIT-600)

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

## CZGIT-601 — Issues v1

### CZGIT-601-S1 (FS) — Data model
- `Issue` (repoId, number, title, body, state, authorId, assigneeId?, createdAt, closedAt?)
- `Label`, `IssueLabel`
- `IssueComment`

### CZGIT-601-S2 (FS) — Endpoints
- CRUD issues + comments

### CZGIT-601-S3 (FS+UX) — UI routes
- `/git-hosting/repos/[id]/issues`
- `/git-hosting/repos/[id]/issues/new`
- `/git-hosting/repos/[id]/issues/[issueId]`

### CZGIT-601-S4 (FS+UX) — Visual spec
- list table/cards + filter chips
- detail timeline view

## CZGIT-602 — Boards v1

### CZGIT-602-S1 (FS+UX) — Board screen
- columns configurable
- drag/drop with optimistic updates

