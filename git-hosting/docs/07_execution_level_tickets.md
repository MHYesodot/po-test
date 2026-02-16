# טיקטים ברמת מימוש (Execution‑Level) — GitHub/GitLab‑class בתוך Codeza

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

מטרה: לפרק את כל האפיקים לטיקטים “מוכנים לביצוע” כמו צוות פרודקט+UI/UX בכירים — כולל:
- **אילו נתיבים/מסכים** ב־Next.js
- **אילו APIs** בין web↔services
- **אילו מודלים/מיגרציות**
- **אילו אלגוריתמים/חוקים**
- **שכבות** (UI, API proxy, control plane services, data plane)
- **וויזואליות/מצבי UI** (empty/loading/error, responsive, a11y)

המסמך מתיישב עם:
- Spec: `03_prd_full.md`
- Roadmap: `04_roadmap_sprints.md`
- Jira backlog high-level: `05_jira_backlog.md`

לסט המלא ברמת “משימות ביצוע” מחולק לפי אפיקים: `docs/tickets/00_index.md`.

---

## 0) Design System / UI‑UX קווים מנחים (מוכנים ליישום)

### 0.1 טיפוגרפיה ומבנה עמוד
- עמודים חדשים תחת `apps/web/src/app/git-hosting/**`.
- wrapper סטנדרטי: `<main className="max-w-2xl|3xl|4xl space-y-6">`.
- כותרת: `text-2xl font-semibold`.
- כרטיסים: `rounded-lg border border-border/60 bg-card p-4`.

### 0.2 רכיבי UI קיימים לשימוש עקבי
- קישורים: `.ui-link`
- כפתורים: `.ui-btn`, `.ui-btn-primary`, `.ui-btn-secondary`, `.ui-btn-ghost`
- שדות: `.ui-input`, `.ui-textarea`, `.ui-select`, `.ui-file`

מקור classnames: `apps/web/src/app/globals.css`.

### 0.3 מצבי UX חובה לכל מסך
לכל מסך/מודאל/טבלה:
- **Loading**: skeleton/טקסט “Loading…”
- **Empty state**: משפט ברור + CTA
- **Error state**: הודעה אנושית + “Try again” + פרטים טכניים בהרחבה (אם זה admin)
- **Success**: toast/inline message
- **Accessibility**: focus visible, labels לכל input, aria‑live לטעויות

### 0.4 ניווט
- Root: `apps/web/src/app/git-hosting/page.tsx` (כבר קיים)
- Repos list/details: `apps/web/src/app/git-hosting/repos/page.tsx`, `apps/web/src/app/git-hosting/repos/[id]/page.tsx`
- Tokens settings: `apps/web/src/app/settings/access-tokens/page.tsx`

---

## 1) שכבות מערכת (לייחוס בטיקטים)

### 1.1 Web (Next.js)
- Git proxy: `apps/web/src/app/git/[...path]/route.ts`
- Public routing rules (public paths): `apps/web/src/middleware.ts`
- Internal proxies:
  - PATs: `apps/web/src/app/api/git-hosting/pats/route.ts`
  - Revoke: `apps/web/src/app/api/git-hosting/pats/[id]/revoke/route.ts`
  - Grants: `apps/web/src/app/api/git-hosting/grants/route.ts`

### 1.2 Services
- AuthZ + PAT: `git-hosting/services/auth/src/routes/authorize.ts`, `.../routes/pats.ts`, `.../routes/grants.ts`
- Storage Smart HTTP: `git-hosting/services/storage/src/routes/git-http.ts`

---

## 2) אפיק A — Git HTTPS GA (Clone/Fetch/Push אמין)

### CZGIT-101A — E2E Git HTTPS checklist + harness (FS)
- **מה עושים**: ליצור harness שרץ מקומית ומדמה Git clients (git CLI + VS Code flow)
- **איפה**:
  - להוסיף `git-hosting/scripts/git-e2e.sh`
  - להוסיף README קצר תחת `git-hosting/docs/runbooks/git_https_troubleshooting.md`
- **אלגוריתם/לוגיקה**:
  - תרחישים:
    1) ללא creds → 401 + `WWW-Authenticate`
    2) token לא תקין → 401
    3) token תקין ללא grant → 403
    4) token WRITE עם grant → push succeeds
    5) revoke token → push fails (401)
- **DoD**:
  - CI job שמריץ `git clone` + `git push` מול stack מקומי (`bash scripts/dev.sh --git-hosting-only`).

### CZGIT-101B — Git proxy header correctness + compatibility (FS)
- **מה עושים**: להרחיב תמיכת headers (normalize + preserve required headers; strip hop-by-hop only) לפי Git clients שונים.
- **איפה**: `apps/web/src/app/git/[...path]/route.ts`
- **דרישות**:
  - להעביר `range` אם צריך fetches גדולים.
  - לשמר `www-authenticate` מה־storage.
  - לוודא streaming POST bodies עובד (duplex already set).
- **UI/UX**: אין.

### CZGIT-103A — Visibility policy: public/private/internal (FS)
- **מה עושים**: להגדיר מדיניות חשיפה אחידה:
  - public: allow read ללא auth
  - internal: allow read רק ל־authenticated codeza users
  - private: allow read רק לבעלי הרשאה
- **איפה**:
  - `git-hosting/services/storage/src/routes/git-http.ts` (authorization required vs optional)
  - `git-hosting/services/auth/src/routes/authorize.ts` (action=repo.read/write)
  - `git-hosting/services/metadata` (repo visibility system of record)
- **API**:
  - storage צריך לדעת visibility (2 אופציות):
    1) router/auth מחזיר allow/deny based on visibility; storage תמיד דורש auth.
    2) storage שואל metadata ב־read path (לא מומלץ לזמני).
  - החלטה: **אופציה 1** → storage נשאר stateless; מאפשר public read ע"י “anonymous principal” ב־authz.
- **יישום מוצע**:
  - להוסיף ל־`POST /authorize` תמיכה ב־`principal` optional (anonymous) + `repoId`.
  - אם אין token: storage יקרא authorize עם `accessToken=""`? לא. במקום:
    - או endpoint חדש: `POST /authorize-anon`.
    - או storage config `requireAuth=false` רק ל־public (אבל storage לא יודע).
  - טיקט זה כולל design החלטה + implementation.

### CZGIT-104A — Rate limiting על `/git/*` (OPS/FS)
- **מה עושים**:
  - להוסיף rate limit בשכבת edge (Next middleware או upstream proxy) + בשכבת storage.
- **איפה**:
  - אופציה A: Next middleware (`apps/web/src/middleware.ts`) — מוגבל כי Git צריך לא להיות blocked בטעות.
  - אופציה B: storage service Fastify plugin rate-limit.
- **UI/UX**:
  - כאשר 429: response עם headers `Retry-After` + body JSON קצר (Git clients מתעלמים, אבל חשוב ל־debug).

### CZGIT-105A — Auth UX parity (FS)
- **מה עושים**:
  - לוודא ש־401 תמיד מחזיר `WWW-Authenticate: Basic realm="Codeza Git"`.
  - 403 נשאר בלי challenge.
- **איפה**: `git-hosting/services/storage/src/routes/git-http.ts`
- **DoD**:
  - test harness מאמת header זה.

---

## 3) אפיק B — Tokens/Grants/Org RBAC

### CZGIT-121A — PAT create UI: scopes + expiry + copy-once (FS + UX)
- **מסכים**:
  - `apps/web/src/app/settings/access-tokens/page.tsx`
  - component: `apps/web/src/components/PersonalAccessTokensPanel.tsx`
- **שינויים**:
  - להוסיף multi-select של scopes (checkboxes): READ/WRITE/ADMIN.
  - להוסיף picker של expiry: 7/30/90/Custom date.
  - להוסיף warning UI ברור עבור ADMIN.
- **וויזואליות**:
  - Cards קיימים.
  - “Token shown once” בתוך box עם `font-mono` + Copy button.
- **API**:
  - payload ל־`POST /api/git-hosting/pats`: `{name, scopes, expiresAt?}`.
- **DoD**:
  - validation: name non-empty; expiresAt future.

### CZGIT-121B — PAT list UX: filter/sort/last used (FS + UX)
- **מסכים**: אותו פאנל.
- **שינויים**:
  - filter: Active/Revoked/Expired.
  - sort: lastUsedAt desc default.
  - show status pill (Active/Revoked/Expired).

### CZGIT-122A — PAT security hardening (SEC/FS)
- **מה עושים**:
  - להוסיף throttle ל־`/authorize` לפי IP/tokenHash.
  - להוסיף audit על failed auth.
  - לוודא redaction בכל logs.
- **איפה**:
  - `git-hosting/services/auth/src/routes/authorize.ts`
  - logger middleware.

### CZGIT-102A — Repo collaborators UI v1 (FS + UX)
- **מסך חדש**: “Members” תחת repo details.
- **נתיב**:
  - להוסיף tab בתוך `apps/web/src/app/git-hosting/repos/[id]/page.tsx` או route חדש `.../members/page.tsx`.
- **UI spec**:
  - Table list: user (avatar+handle), role dropdown, status, actions (remove).
  - Add member: input handle/email + role select + Add CTA.
  - Empty: “No collaborators yet” + CTA.
- **API**:
  - `POST /api/git-hosting/grants`: `{repoId, userHandle|userId, role}`
  - `GET /api/git-hosting/grants?repoId=...`
  - `DELETE /api/git-hosting/grants/:id` (או revoke).
- **Backend**:
  - להרחיב `git-hosting/services/auth/src/routes/grants.ts`:
    - list grants by repo
    - delete grant
    - validate actor is OWNER/ADMIN

### CZGIT-123A — Org/Teams מודל UI בסיסי (FS + UX)
- **מסכים**:
  - `/settings/organizations`
  - `/orgs/:org/members`
  - `/orgs/:org/teams`
- **וויזואליות**:
  - list cards + table, consistent buttons.
- **Backend**:
  - אם Codeza כבר מחזיק org/team: ליצור bridge API.
  - אחרת: ליצור services חדשים (Phase 2).

---

## 4) אפיק C — Repo lifecycle (rename/transfer/archive/delete)

### CZGIT-141A — Rename repo עם URL aliases (FS + UX)
- **מסך**: repo settings תחת `/git-hosting/repos/[id]/settings`.
- **UI spec**:
  - section “Rename” עם input name + confirm modal (“type repo name to confirm”).
  - show old clone URL will redirect.
- **Backend**:
  - metadata: store `RepoAlias` table: `{ownerHandle, oldName, newRepoId}`
  - storage: resolve path by alias (by-name mapping) או create symlink mapping file.
- **אלגוריתם**:
  - on rename: write alias record, update repo name, emit event `repo.renamed`.

### CZGIT-141B — Transfer repo (user→org, org→org) (FS)
- **UI spec**: select destination owner + confirm.
- **Backend**:
  - update ownerId/ownerType; update grants.
  - events `repo.transferred`.

### CZGIT-141C — Archive repo (read-only) (FS)
- **Enforcement**:
  - authz denies `repo.write` when archived.
- **UI**:
  - banner on repo pages.

### CZGIT-141D — Delete repo (soft-delete + retention) (FS/OPS)
- **Policy**:
  - soft-delete 30 days; restore option.
  - background job to purge.

---

## 5) אפיק D — Storage hardening + quarantine + policies

### CZGIT-161A — Atomic refs + receive-pack safety tests (FS)
- **איפה**: `git-hosting/services/storage/src/routes/git-http.ts`
- **מה עושים**:
  - לוודא hooks לא שוברים atomicity.
  - לכתוב tests שמסיימים תהליך באמצע push ומוודאים refs לא נשבר.

### CZGIT-163A — Quarantine directory flow (FS)
- **מה עושים**:
  - להגדיר `GIT_QUARANTINE_PATH` per request.
  - להריץ policy checks לפני `update-ref`.
- **אלגוריתם**:
  1) receive-pack writes objects to quarantine
  2) run policy engine over commits/trees
  3) if pass: migrate objects to main + update refs
  4) else: discard quarantine
- **Outputs**:
  - on reject: Git-friendly error message.

### CZGIT-163B — Policy engine plugin interface (FS)
- **API**:
  - internal `POST /policy/evaluate` with payload (repoId, commits, sizes, files)
- **Hooks**:
  - size limits, forbidden paths, secrets scanning placeholder.

---

## 6) אפיק E — SSH Transport

### CZGIT-201A — SSH keys CRUD screens (FS + UX)
- **מסך**: `/settings/ssh-keys`
- **UI spec**:
  - add key textarea, shows fingerprint, name, createdAt, lastUsedAt.
  - revoke/disable.

### CZGIT-202A — SSH gateway service skeleton (FS/OPS)
- **Service**: `git-hosting/services/ssh-gateway` (new)
- **Alg**:
  - forced command parses repo path
  - calls `auth /authorize` with action `repo.read|repo.write`
  - exec `git-upload-pack`/`git-receive-pack` against storage path.

---

## 7) אפיק F — Branch Protection

### CZGIT-301A — Branch rules data model + UI (FS + UX)
- **מסך**: `/git-hosting/repos/[id]/settings/branches`
- **UI**:
  - list rules per branch pattern
  - toggles: protect, allow force-push, require linear history
  - required approvals N
- **Enforcement**:
  - in policy engine during receive-pack.

### CZGIT-302A — Required checks plumbing (FS)
- **Model**: `RequiredCheck` per branch rule.
- **Runtime**:
  - merge blocked if checks not green.

---

## 8) אפיק G — Pull Requests / Code Review

### CZGIT-401A — PR list + create screen (FS + UX)
- **Routes**:
  - `/git-hosting/repos/[id]/pulls`
  - `/git-hosting/repos/[id]/pulls/new`
- **UI**:
  - list with filters (open/closed/merged)
  - create PR form: base branch, compare branch, title, description
  - empty state: “No PRs” + CTA.

### CZGIT-402A — Diff worker v1 (FS+DATA)
- **Alg**:
  - compute diff via `git diff --name-status` + `git diff` for hunks.
  - cap huge diffs (truncate + “too large”).
- **Storage**:
  - derived diff stored in DB/object store.

### CZGIT-403A — Merge execution (FS)
- **Alg**:
  - merge commit strategy selectable (merge/squash/rebase)
  - check policy: approvals + required checks
  - perform merge on server side; update refs atomically.

---

## 9) אפיק H — CI/CD

### CZGIT-501A — Workflow config parsing (FS)
- **Spec**: define v1 YAML schema (GitHub‑Actions‑like or GitLab CI‑like)
- **Where**:
  - read from repo path `.codeza/pipeline.yml` (decision)
- **Alg**:
  - DAG build; validate; persist.

### CZGIT-502A — Runner MVP (OPS/FS)
- **Components**:
  - runner pulls job from queue
  - executes container
  - streams logs to storage

### CZGIT-503A — Artifacts UI + download permissions (FS+UX)
- **UI**:
  - pipeline run page with artifacts list
  - download button

---

## 10) אפיק I — Issues / Boards

### CZGIT-601A — Issues screens v1 (FS+UX)
- **Routes**:
  - `/git-hosting/repos/[id]/issues`
  - `/git-hosting/repos/[id]/issues/new`
  - `/git-hosting/repos/[id]/issues/[issueId]`
- **UI**:
  - list filters: open/closed, labels, assignee
  - detail with comments timeline

### CZGIT-602A — Boards v1 (FS+UX)
- **UI**:
  - columns (To do/Doing/Done)
  - drag/drop with optimistic UI

---

## 11) אפיק J — Webhooks / Integrations

### CZGIT-701A — Webhooks UI + delivery log (FS+UX)
- **Routes**:
  - `/git-hosting/repos/[id]/settings/webhooks`
- **UI**:
  - create webhook form: URL, secret, events, active toggle
  - deliveries table: status, time, response code, retry CTA

### CZGIT-702A — SSRF protections (SEC/OPS)
- **Alg**:
  - resolve DNS, block private ranges, pin IP, enforce https.

---

## 12) אפיק K — Search / Indexing

### CZGIT-801A — Search stack decision doc + POC (DATA)
- **Deliverable**:
  - benchmark doc + decision

### CZGIT-802A — Index on push (DATA)
- **Alg**:
  - consume `push` events
  - fetch repo snapshot at commit
  - index files with permissions.

### CZGIT-804A — Search UI (FS+UX)
- **Route**: `/search`
- **UI**:
  - query box + filters, results with highlighting

---

## 13) אפיק L — Compliance / Admin / Billing / Quotas

### CZGIT-124A — Audit log UI (FS+UX)
- **Route**: `/admin/audit`
- **UI**:
  - table with filters (actor, action, repo, date)

### CZGIT-1001A — Quotas screens (FS+UX)
- **Route**: `/orgs/:org/billing`
- **UI**:
  - usage cards: storage, bandwidth, CI minutes
  - alerts when near limit

---

## 14) אפיק M — Data Platform (10 Data engineers)

### CZGIT-1201A — Versioned event contracts + registry (DATA)
- **Where**:
  - create `git-hosting/contracts/events/*.json`
- **Alg**:
  - schema evolution rules; compatibility tests.

### CZGIT-1202A — Ingestion pipeline (DATA)
- **Steps**:
  - NATS consumer → raw landing table → dedupe → curated tables
- **DoD**:
  - backfill + replay procedure.

### CZGIT-1203A — Dashboards (DATA)
- **Deliverables**:
  - activation funnel
  - repo activity
  - CI usage
  - webhook success rate

---

## 15) Deliverable: איך עובדים עם המסמך

- כל ticket כאן הוא “אבא” שממנו פותחים sub-tasks לפי צוות.
- כאשר מאשרים scope, מפרקים את הטיקטים הגדולים (למשל PR/CI) ל־20–60 משימות משנה כל אחד (DB, API, UI, tests, docs).
- אם תרצה, אייצר גם export בפורמט CSV לייבוא ל־Jira.
