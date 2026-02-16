# Epic — Repo lifecycle + settings (CZGIT-140)

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

## CZGIT-141 — Rename / Transfer / Archive / Delete

### CZGIT-141-S1 (FS+UX) — Repo settings shell (tabs)
- **Route**: `apps/web/src/app/git-hosting/repos/[id]/settings/page.tsx` (new)
- **Tabs**:
  - General
  - Members
  - Branches
  - Webhooks
  - Danger zone
- **Visual**: left nav + content card layout.

### CZGIT-141-S2 (FS) — Metadata API: rename
- **Service**: `git-hosting/services/metadata`
- **Endpoint**: `POST /repos/:id/rename` body `{ newName }`
- **DB**: table `RepoAlias`.
- **Events**: `repo.renamed`.

### CZGIT-141-S3 (FS) — Storage by-name mapping update
- **Service**: `git-hosting/services/storage`
- **Algorithm**:
  - maintain mapping file `by-name/<owner>/<name>/.repo-id`
  - on rename: create new mapping, keep old mapping as alias until retention.

### CZGIT-141-S4 (FS+UX) — Rename UI + confirm modal
- **Screen**: settings/general
- **UX**:
  - requires typing repo name to confirm
  - shows new clone URL + old URL redirect note

### CZGIT-141-S5 (FS) — Transfer ownership
- **API**: `POST /repos/:id/transfer` body `{ ownerType, ownerId }`
- **Auth**: only OWNER
- **Edge cases**: update grants; update by-name mapping path

### CZGIT-141-S6 (FS+UX) — Archive toggle
- **Enforcement**:
  - authz denies `repo.write` when archived
- **UI**:
  - banner on repo details; toggle in settings

### CZGIT-141-S7 (FS/OPS) — Delete (soft-delete + purge job)
- **DB**: `deletedAt`, `purgeAt`
- **Jobs**: worker to purge bare repo directory after retention
- **UI**: Danger zone with destructive confirmation.

## CZGIT-142 — Default branch management

### CZGIT-142-S1 (FS) — Store defaultBranch + update endpoints
- **Metadata**: add field `defaultBranch`.

### CZGIT-142-S2 (FS+UX) — UI select default branch
- **UX**: fetch branches (via storage) + set as default.
