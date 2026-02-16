# Epic — Auth/Tokens/RBAC/Audit (CZGIT-120)

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

מכסה PATs (כמו GitHub/GitLab), grants, org/team RBAC, audit log, security hardening.

## CZGIT-121 — PAT governance (UI+API)

### CZGIT-121-S1 (FS+UX) — PAT create form: scopes + expiry
- **Screens**:
  - `apps/web/src/app/settings/access-tokens/page.tsx`
  - `apps/web/src/components/PersonalAccessTokensPanel.tsx`
- **UI spec**:
  - Section “Create token”
    - Name input
    - Scopes: checkboxes (READ/WRITE/ADMIN)
      - default selected: WRITE (כדי להתאים ל־Git push)
      - ADMIN בחירה מציגה warning box (border + muted bg) עם טקסט ברור
    - Expiry: select (7/30/90/custom date)
      - כאשר "custom": להציג date input עם validation (עתידי בלבד)
    - CTA primary “Create token”
  - Token reveal box: “Token (shown once)” + Copy
  - Inline warning if ADMIN selected
- **Empty/Loading/Error states**:
  - creating=true: disable CTA, show “Creating…”
  - error: message human + details collapsed
- **API**:
  - `POST /api/git-hosting/pats` body: `{ name, scopes: TokenScope[], expiresAt?: string }`
  - Error mapping: show friendly message; include `details` collapsed.
- **DoD**: create token with expiry, list shows expiresAt.

### CZGIT-121-S1a (FS) — Extend web proxy to send scopes/expiry
- **Paths**:
  - `apps/web/src/components/PersonalAccessTokensPanel.tsx`
  - `apps/web/src/app/api/git-hosting/pats/route.ts`
- **DoD**: request payload includes `scopes` + `expiresAt` when set.

### CZGIT-121-S2 (FS+UX) — PAT list: status pills + revoke
- **UI spec**:
  - Each token row shows: name, scopes, createdAt, lastUsedAt, expiresAt
  - Status: Active / Expired / Revoked (small pill, consistent color tokens)
  - Revoke button disabled while pending
- **DoD**: revoke updates list instantly + audit event.

### CZGIT-121-S2a (FS) — Sort/filter tokens
- **Behavior**:
  - sort: lastUsedAt desc, fallback createdAt desc
  - filter: Active/All

### CZGIT-121-S3 (FS) — PAT scopes enforcement everywhere
- **Paths**:
  - `git-hosting/services/auth/src/routes/authorize.ts`
- **Rules**:
  - READ allows read
  - WRITE allows read+write
  - ADMIN allows all
- **DoD**: push fails with READ-only token.

## CZGIT-102 / CZGIT-123 — Grants + Org/Team RBAC

### CZGIT-102-S1 (FS) — Grants API: list/update/delete
- **Paths**:
  - `git-hosting/services/auth/src/routes/grants.ts`
  - `apps/web/src/app/api/git-hosting/grants/route.ts` (extend)
- **Endpoints**:
  - `GET /grants?repoId=...` → list
  - `POST /grants` → upsert
  - `DELETE /grants/:id` → remove
- **Auth**:
  - Internal key required for mutating grants.
  - Actor must be OWNER/ADMIN of repo.

### CZGIT-102-S2 (FS+UX) — Repo members screen
- **Route**: `apps/web/src/app/git-hosting/repos/[id]/members/page.tsx` (new)
- **Navigation**:
  - add link from repo details (`apps/web/src/app/git-hosting/repos/[id]/page.tsx`) to Members
- **UI spec (table)**:
  - Columns: Member, Role, Added, Actions
  - Member cell: avatar circle + handle + userId in muted small text
  - Role dropdown: OWNER/ADMIN/MAINTAINER/WRITE/READ (OWNER only for self/transfer rules as product decision)
  - Remove action: secondary button + confirm modal
- **UI spec (add member)**:
  - Input: handle or userId (placeholder: `@username or userId`)
  - Role select
  - CTA: primary “Add”
  - Errors: “User not found”, “Not authorized”, “Invalid role”
- **DoD**: add member grants WRITE; member can push.

### CZGIT-102-S2a (FS) — Grants proxy endpoints in web
- **Paths**:
  - `apps/web/src/app/api/git-hosting/grants/route.ts` (extend)
- **Endpoints**:
  - support `GET ?repoId=` list
  - support `DELETE ?repoId=&userId=` or `/grants/:id` (choose one)

### CZGIT-123-S1 (FS) — Org/team entities source-of-truth
- **Decision ticket**: האם Codeza כבר מחזיק org/team ב־DB הראשי.
- **If exists**: implement bridge in web to display and use memberships.
- **If not**: create control-plane service `identity` (Phase 2).

## CZGIT-124 — Audit log

### CZGIT-124-S1 (FS) — Audit model + write helpers
- **Paths**:
  - `git-hosting/services/auth/prisma/schema.prisma` (new model `AuditEvent`)
  - new migration
- **Fields**:
  - id, actorUserId, action, targetType, targetId, ip, userAgent, createdAt, details(JSON)

### CZGIT-124-S2 (FS) — Emit audit events
- **Where**:
  - on PAT create/revoke
  - on grant create/update/delete
  - on authorize failures (rate-limited)

### CZGIT-124-S3 (FS+UX) — Admin audit UI
- **Route**: `apps/web/src/app/admin/audit/page.tsx` (new)
- **UI spec**:
  - Filters: actor, action, repoId, date range
  - Table with expandable JSON details

## CZGIT-122 — Security hardening

### CZGIT-122-S1 (SEC/FS) — Brute-force protection on /authorize
- **Mechanism**: tokenHash bucket + IP bucket in Redis
- **DoD**: repeated invalid tokens hit 429.

### CZGIT-122-S2 (SEC) — Redaction tests
- **Deliverable**: unit tests that ensure logs never print `Authorization` header or PAT prefix.
