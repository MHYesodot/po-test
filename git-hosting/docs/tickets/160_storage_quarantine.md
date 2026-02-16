# Epic — Storage hardening + quarantine + policies (CZGIT-160)

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

## CZGIT-161 — Atomic refs + corruption safety

### CZGIT-161-S1 (FS) — Failure-mode tests for receive-pack
- **Goal**: verify no repo corruption on aborted pushes.
- **Approach**:
  - start push of large pack
  - abort connection
  - run `git fsck` on bare repo

### CZGIT-161-S2 (OPS) — Disk layout + monitoring
- **Metrics**: free disk, inode usage, repo count
- **Alerts**: low disk triggers push deny (graceful).

## CZGIT-163 — Quarantine + Policy engine

### CZGIT-163-S1 (FS) — Quarantine wiring
- **Where**: storage route `git-http.ts`
- **Implementation**:
  - set `GIT_QUARANTINE_PATH` env per request (unique temp dir)
  - clean up on completion

### CZGIT-163-S2 (FS) — Policy evaluate interface
- **Service**: new `git-hosting/services/policy` (or within auth initially)
- **Endpoint**: `POST /evaluate` body includes:
  - repoId, userId, action, ref updates, commit SHAs, file list summary, pack size
- **Decision**: allow/deny + message

### CZGIT-163-S3 (FS) — Built-in policies v1
- **Rules**:
  - max pack size
  - forbidden file globs
  - reserved refs

### CZGIT-163-S4 (FS+UX) — Git-friendly rejection messages
- **Requirement**: error text should appear in `git push` output.

