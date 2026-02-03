# Epic — Branch protection (CZGIT-300)

## CZGIT-301 — Protected branches

### CZGIT-301-S1 (FS) — Data model
- **Metadata DB**:
  - `BranchRule` (repoId, pattern, protect, allowForcePush, requireLinearHistory, requiredApprovals, createdAt)
  - `RequiredCheck` (ruleId, name)

### CZGIT-301-S2 (FS+UX) — Branch rules UI
- **Route**: `apps/web/src/app/git-hosting/repos/[id]/settings/branches/page.tsx` (new)
- **UI**:
  - list rules
  - create/edit rule modal
  - delete rule confirm

### CZGIT-301-S3 (FS) — Enforcement in policy engine
- **Algorithm**:
  - match ref name against patterns
  - if protected: deny direct pushes to branch
  - if allowForcePush=false: detect non-fast-forward

## CZGIT-302 — Required checks/approvals

### CZGIT-302-S1 (FS) — Merge gate evaluation
- **Where**: PR merge endpoint
- **Rules**:
  - approvals >= requiredApprovals
  - checks all green

