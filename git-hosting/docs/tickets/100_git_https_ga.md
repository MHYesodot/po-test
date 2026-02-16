# Epic — Git HTTPS GA (CZGIT-100)

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

מכסה clone/fetch/push תחת `https://app.getcodeza.com/git/<owner>/<repo>.git` עם PAT כ־password (Basic Auth), תקלות, rate limit, ותאימות Git clients.

## CZGIT-101 — Push 403 / E2E יציבות

### CZGIT-101-S1 (FS) — Git CLI harness (clone/fetch/push)
- **מטרה**: סקריפט קבוע שמריץ תרחישים ומפיק output קבוע להשוואה.
- **Paths**:
  - חדש: `git-hosting/scripts/git-e2e.sh`
  - חדש: `git-hosting/scripts/git-e2e.env.example`
- **Steps**:
  1) create repo דרך UI או curl ל־metadata
  2) wait provisioner init
  3) `git clone` (public/private cases)
  4) `git push` עם PAT WRITE
  5) revoke PAT → push fails
- **Assertions**:
  - 401 מחזיר `WWW-Authenticate: Basic realm="Codeza Git"`
  - 403 מחזיר body קצר `{"error":"forbidden"}` (או Git-friendly) בלי challenge
- **Tests**: hook ל־CI step `bash scripts/gh-verify.sh && bash git-hosting/scripts/git-e2e.sh`.

### CZGIT-101-S2 (FS) — VS Code flow runbook
- **מטרה**: תיעוד ברור לאיך VS Code מבקש credentials ואיך לנקות cached creds.
- **Paths**:
  - חדש: `git-hosting/docs/runbooks/vscode_git_credentials.md`
- **Content requirements**:
  - username: אפשר כל טקסט; password: PAT
  - איפה VS Code שומר creds (credential helper) + איך למחוק עבור `app.getcodeza.com`

### CZGIT-101-S3 (FS) — Git protocol conformance regression
- **מטרה**: לייצר סט בדיקות HTTP-level שמדמה `info/refs` ו־`git-receive-pack` negotiation.
- **Paths**:
  - חדש: `git-hosting/services/storage/src/__tests__/smart-http.spec.ts` (או `test/` לפי הסטאק)
- **Algorithm**:
  - GET `info/refs?service=git-upload-pack` expect `application/x-git-upload-pack-advertisement`
  - POST `git-receive-pack` with correct content-type expect 200/401/403.

## CZGIT-105 — Proxy correctness (Next.js)

### CZGIT-105-S1 (FS) — Harden header forwarding rules
- **Paths**: `apps/web/src/app/git/[...path]/route.ts`
- **Changes**:
  - Forward `range` header if present
  - Preserve `www-authenticate`
  - Ensure `content-encoding` is forwarded appropriately in response (already forwarding all non hop-by-hop)
- **DoD**: harness includes large clone/push sample.

### CZGIT-105-S2 (FS) — Git endpoints must stay public (no redirect)
- **Paths**: `apps/web/src/middleware.ts`
- **DoD**:
  - Add test/manual step: request `/git/.../info/refs` without session never redirects to `/auth`.

## CZGIT-104 — Rate limiting

### CZGIT-104-S1 (OPS/FS) — Storage-level rate limit plugin
- **Paths**: `git-hosting/services/storage/src/index.ts` (register plugin), routes file `.../git-http.ts`
- **Limits**:
  - READ: higher (e.g., 60 req/min/IP)
  - WRITE: lower (e.g., 10 req/min/IP)
  - separate buckets for missing/invalid token
- **Response**:
  - 429 + `Retry-After` + `Cache-Control: no-store`

### CZGIT-104-S2 (OPS) — Edge rate limits (Cloudflare)
- **Deliverable**: config doc + ruleset for `/git/*`.
- **Runbook**: `git-hosting/docs/runbooks/cloudflare_git_edge_rules.md`

## CZGIT-103 — Visibility & anonymous reads

### CZGIT-103-S1 (FS) — Decide and implement public read policy
- **Decision**:
  - Option A: auth service supports anonymous principals for `repo.read`.
  - Option B: storage calls metadata directly for visibility.
- **Implementation (מומלץ A)**:
  - Update `git-hosting/services/auth/src/routes/authorize.ts` to accept `accessToken` optional and a `principalKind: "anonymous" | "pat" | "jwt"`.
  - Allow anonymous only for `repo.read` and only when repo visibility=PUBLIC (metadata lookup in auth).
- **DoD**: public repo clone works without creds; private denies.
