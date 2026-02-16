# Progress Tracker + Checklist — Git Hosting (Codeza)

מטרה: מסמך יחיד שמראה *בדיוק איפה אנחנו עומדים* ומה המשימה הבאה, ברזולוציה של ביצוע (paths/מסכים/API/שכבות).

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

## איך משתמשים במסמך
- כל סעיף הוא checklist. מסמנים `[x]` כשזה *רץ מקומית* + יש DoD (בדיקה/תיעוד קצר).
- אם משהו “קיים בקוד” אבל לא ואלידציה E2E — משאירים `[ ]` ומוסיפים הערה תחת “Blockers/Notes”.
- “Next task” מוגדר בסוף, ומעודכן לפי מה שלא מסומן.
- כלל עבודה: אם מתווספת פיצ’ר/התנהגות חדשה (או שינוי ביחס למה שמתואר כאן/בטיקטים) — מעדכנים **גם** את ה־tracker **וגם** את הטיקט הרלוונטי.

---

## Snapshot — מה קיים כבר בקוד (נכון להיום)

### Web (Next.js)
- [x] Git reverse proxy תחת `/git/*`: `apps/web/src/app/git/[...path]/route.ts`
- [x] `/git/*` מוגדר כ-public ללא redirect ל-login: `apps/web/src/middleware.ts`
- [x] Auth redirect preserves `callbackUrl` (post-login returns to the exact page user came from): `apps/web/src/components/AuthForm.tsx`, `apps/web/src/components/OAuthButtons.tsx`
- [x] Git Hosting layout/sidebar (Git-only navigation; desktop + mobile menu):
  - `apps/web/src/app/git-hosting/layout.tsx`
  - `apps/web/src/components/GitHostingSidebar.tsx`
- [x] Git Hosting landing page includes “Getting started” steps: `apps/web/src/app/git-hosting/page.tsx`
- [x] Git Hosting Status page (health checks + troubleshooting): `apps/web/src/app/git-hosting/status/page.tsx`
- [x] UI בסיסי ל־repos:
  - list/create: `apps/web/src/app/git-hosting/repos/page.tsx`
  - details + clone URL + token box: `apps/web/src/app/git-hosting/repos/[id]/page.tsx`
  - details page links into repo browser (Code/Commits/Branches)
  - copy clone URL button: `apps/web/src/components/CopyToClipboardButton.tsx`
  - create deep-link autofocus (`/git-hosting/repos#create`): `apps/web/src/components/GitCreateRepoAutofocus.tsx`
- [x] UI בסיסי ל־PATs (settings): `apps/web/src/app/settings/access-tokens/page.tsx` + `apps/web/src/components/PersonalAccessTokensPanel.tsx`
- [x] Internal API proxies:
  - PATs: `apps/web/src/app/api/git-hosting/pats/route.ts`
  - revoke: `apps/web/src/app/api/git-hosting/pats/[id]/revoke/route.ts`
  - grants ensure: `apps/web/src/app/api/git-hosting/grants/route.ts`
  - repo info (for sidebar repo context): `apps/web/src/app/api/git-hosting/repos/[id]/route.ts`

### Control plane services
- [x] `metadata` repo CRUD + outbox event create: `git-hosting/services/metadata/src/routes/repos.ts`
- [x] `router` route resolution + cache + best-effort init: `git-hosting/services/router/src/routes/route.ts`
- [x] Health endpoints (`/healthz`) exist (metadata/router/auth)

### Data plane services
- [x] `storage` Smart HTTP (git http-backend) + authz enforcement: `git-hosting/services/storage/src/routes/git-http.ts`
- [x] `provisioner` consumes `repo.created` from NATS and initializes storage: `git-hosting/services/provisioner/src/index.ts`

### Auth
- [x] `/authorize` supports PAT validation + scopes + grant check + owner fallback: `git-hosting/services/auth/src/routes/authorize.ts`
- [x] PAT CRUD endpoints (internal key): `git-hosting/services/auth/src/routes/pats.ts`
- [x] Grants upsert endpoint (internal key): `git-hosting/services/auth/src/routes/grants.ts`

---

## Phase 0/1 — Git HTTPS GA (must be rock-solid)

Working ticket (legacy location): `git-hosting/docs/tickets/100_git_https_ga.md`

### Transport correctness
- [x] Missing creds returns 401 + `WWW-Authenticate: Basic realm="Codeza Git"` (storage)
- [x] Auth token extracted from Basic (password = PAT) (storage)
- [x] Proxy streams POST bodies (`duplex: "half"`) (web)
- [x] Proxy forwards `range` / `if-range` headers (partial content support): `apps/web/src/app/git/[...path]/route.ts`

### E2E validation (must-have)
- [x] Add git E2E harness script (`git-hosting/scripts/git-e2e.sh`) — validated (public domain run passed)
- [x] Add VS Code credential caching runbook (`git-hosting/docs/runbooks/vscode_git_credentials.md`) — reviewed
  - Helper runner (prompts token safely): `git-hosting/scripts/run-git-e2e-public.sh`
- [x] Add conformance regression tests (Smart HTTP): `git-hosting/scripts/smart-http-conformance.sh`
  - Public runner (prompts for PATs safely): `git-hosting/scripts/run-smart-http-conformance-public.sh`
- [x] Validate `git push` succeeds for OWNER with PAT WRITE in prod-like env

### Rate limiting / abuse
- [x] Storage-level rate limit plugin
- [x] Cloudflare edge rules for `/git/*` (Free plan: push rule in dashboard + cache rule enabled: "Bypass cache")

**Blockers/Notes**
- E2E (real domain) passed end-to-end: clone + commit + push.
- Fixes applied during validation: enable `http.receivepack` on repos, accept Git Smart HTTP content-types (avoid 415), forward parsed POST bodies to `git http-backend` to avoid hangs.

---

## Phase 1 — Auth/Tokens/RBAC/Audit (GitHub/GitLab parity)

Working ticket (legacy location): `git-hosting/docs/tickets/120_auth_tokens_rbac.md`

### PAT UX parity
- [x] Create/list/revoke PATs works via internal proxy (web)
- [x] PAT UI supports choosing scopes (READ/WRITE/ADMIN)
- [x] PAT UI supports expiry presets + custom date
- [x] PAT list shows status pills (Active/Expired/Revoked)
- [x] PAT revoke emits audit event

### Repo collaborators / grants
- [x] Owner grant is ensured best-effort for repo owner (web + auth fallback)
- [x] Grants API supports list grants by repo
- [x] Grants API supports delete/revoke grant
- [x] Repo members screen exists (`/git-hosting/repos/[id]/members`)
- [x] Permission checks: only OWNER/ADMIN can change members
- [x] RBAC smoke test: grant ADMIN => push OK; revoke => push denied

### Audit log
- [x] DB model + migration for `AuditEvent`
- [x] Emit audit events on PAT + grants
- [x] User UI: Security activity (`/settings/security`)
- [x] Emit audit events on repo changes
- [x] Admin UI `/admin/audit`
- [x] Admin export: streaming NDJSON/JSONL download + filters/presets

**Notes**
- `gh-auth` requires `INTERNAL_API_KEY` (enforced in env validation) for `/pats`, `/grants`, and `/audit*` endpoints.

### Security hardening
- [x] Brute-force protection on `/authorize` (rate limiting; Redis-backed when `REDIS_URL` is set)
- [x] Log redaction tests (Authorization/PAT never logged):
  - `git-hosting/services/auth`: `npm run -s log:redaction:check`
  - `git-hosting/services/storage`: `npm run -s log:redaction:check`

---

## Phase 2 — Repo lifecycle (rename/transfer/archive/delete)

Source: `git-hosting/docs/tickets/140_repo_lifecycle.md`
- [x] Repo settings shell/tabs (`/git-hosting/repos/[id]/settings`)
- [x] Rename + aliases (metadata rename + storage pretty-url init keeps old symlink)
- [x] Transfer ownership
- [x] Archive read-only enforcement (UI toggle + auth denies `repo.write` when archived)
- [x] Soft delete + purge worker + UI danger zone
- [x] Default branch management

---

## Phase 2.5 — Repo browsing UI (GitHub/GitLab parity)

Source: `git-hosting/docs/tickets/180_repo_browsing.md`
- [x] URL scheme decision: GitLab-style `/<owner>/<repo>` with `/-/` for subpages
- [x] Public repo browsing while logged out (no login redirect on `/<owner>/<repo>`; private/internal still 404): `apps/web/src/middleware.ts`
- [x] Branch selector preserves path + branches list
- [x] Commits list + commit detail + diff view
- [x] Code browsing: tree view + file view + raw download
- [x] Files list uses GitLab-like rows (table) in repo root + tree pages
- [x] Folder view columns: “Last commit” + “Last updated”: `git-hosting/services/browse/src/routes/browse.ts`, `apps/web/src/components/RepoFilesTable.tsx`
- [x] Files list UX polish (responsive + overflow safe): 3 columns only (Name/Last commit/Last updated), mobile collapses meta under filename, commit subject shortened with ellipsis, table constrained to card
- [x] Repo browsing main content area widened for large screens (closer to GitLab density; `max-w-screen-2xl`) and breaks out of global root container width: `apps/web/src/app/[owner]/[name]/layout.tsx`
- [x] GitLab-like “Files” sidebar (tree) + dynamic icon coloring + row highlight on selection: `apps/web/src/components/RepoFilesSidebar.tsx`
- [x] Files sidebar behaves like GitLab: fixed on the side, content area never sits under it (auto padding), and has a collapsible chevron toggle (persisted): `apps/web/src/components/RepoFilesPane.tsx`
- [x] Sidebar padding applies to the full page (including the top header/controls), not just the file list/code card: `apps/web/src/app/[owner]/[name]/page.tsx`, `apps/web/src/app/[owner]/[name]/-/tree/[...path]/page.tsx`, `apps/web/src/app/[owner]/[name]/-/blob/[...path]/page.tsx`
- [x] No first-paint overlap/jump: server renders initial sidebar padding from cookie, and client keeps cookie/localStorage in sync: `apps/web/src/app/[owner]/[name]/layout.tsx`, `apps/web/src/components/RepoFilesPane.tsx`
- [x] Sidebar folders can be expanded/collapsed via chevron without navigating away (closes gaps like GitLab) — works for any folder via lazy-load: `apps/web/src/components/RepoFilesSidebarClient.tsx`, `apps/web/src/app/api/git-hosting/browse/tree/route.ts`
- [x] Sidebar uses real, more accurate file-type icons (name + extension mapping): `apps/web/src/components/RepoFilesSidebarClient.tsx`
- [x] Blob breadcrumbs are interactive + correct (clicking a folder goes to that folder, not the grandparent): `apps/web/src/app/[owner]/[name]/-/blob/[...path]/page.tsx`
- [x] File (blob) viewer line number interaction: click to toggle row highlight; click+drag selects a range; click again or outside clears; no scroll jump; Ctrl/Cmd+C copies selected lines as rich code (HTML) + plain text: `apps/web/src/components/BlobCodeViewer.tsx`
- [x] Blob viewer has no per-line separator borders (cleaner like GitLab)
- [x] File (blob) viewer renders syntax-highlighted code (GitLab-like): `apps/web/src/lib/codeHighlight.ts`, `apps/web/src/app/[owner]/[name]/-/blob/[...path]/page.tsx`
- [x] README rendering (Markdown) + safe sanitization + relative links/images
- [x] Tags list (+ optional lightweight releases)

---

## Phase 3 — Storage hardening + quarantine + policy hooks

Source: `git-hosting/docs/tickets/160_storage_quarantine.md`
- [ ] Failure-mode tests + `git fsck` checks
- [ ] Quarantine wiring (`GIT_QUARANTINE_PATH` per request)
- [ ] Policy service interface + initial policies
- [ ] Git-friendly rejection messages

---

## Phase 4 — SSH Transport

Source: `git-hosting/docs/tickets/200_ssh.md`
- [ ] SSH keys settings screen + API
- [ ] `ssh-gateway` service scaffold
- [ ] AuthorizedKeysCommand + forced command dispatcher
- [ ] SSH hardening + audit

---

## Phase 5 — Branch protection

Source: `git-hosting/docs/tickets/300_branch_protection.md`
- [ ] Branch rules DB model + UI
- [ ] Enforcement in policy engine
- [ ] Required approvals/checks gating

---

## Phase 6 — Pull Requests

Source: `git-hosting/docs/tickets/400_prs.md`
- [ ] PR data model + service endpoints
- [ ] PR list/create/detail UI
- [ ] Diff worker + caching
- [ ] Merge simulation + execution + UX

---

## Phase 7 — CI/CD

Source: `git-hosting/docs/tickets/500_ci.md`
- [ ] Workflow spec decision + parser
- [ ] Orchestrator + pipeline/job model
- [ ] Runner MVP + logs
- [ ] Artifacts store + UI
- [ ] Secrets store

---

## Phase 8 — Issues/Boards

Source: `git-hosting/docs/tickets/600_issues_boards.md`ye
- [ ] Issues CRUD + labels + comments
- [ ] Boards v1

---

## Phase 9 — Webhooks/Integrations

Source: `git-hosting/docs/tickets/700_webhooks_integrations.md`
- [ ] Webhooks data model + delivery worker
- [ ] Webhooks UI + delivery logs
- [ ] SSRF protections

---

## Phase 10 — Search/Indexing

Source: `git-hosting/docs/tickets/800_search_indexing.md`
- [ ] Choose search stack + POC
- [ ] Index on push
- [ ] Search UI

---

## Phase 11 — Billing/Quotas + Data platform

Source: `git-hosting/docs/tickets/1000_billing_quotas.md`, `git-hosting/docs/tickets/1200_data_platform.md`
- [ ] Define meters (storage/bandwidth/CI minutes)
- [ ] Quota enforcement hooks
- [ ] Billing UI
- [ ] Event registry + ingestion pipeline + DQ + dashboards

---

## Next task (הבא בתור, הכי קריטי)
1) **Run Smart HTTP conformance (public/domain)**
  - `bash git-hosting/scripts/run-smart-http-conformance-public.sh`

2) **Phase 3: Storage hardening**
  - Failure-mode tests + `git fsck` checks
  - Quarantine wiring (`GIT_QUARANTINE_PATH` per request)
  - Git-friendly rejection messages

3) **Optional**
  - Lightweight Releases UI.

4) **Security hygiene (recommended)**
  - Revoke/rotate any Cloudflare API tokens that were pasted into terminal/chat during debugging.
