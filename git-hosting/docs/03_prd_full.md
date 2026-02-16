# PRD / אפיון מלא — GitHub/GitLab‑class Git Hosting בתוך Codeza

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

## 0) תקציר מנהלים

**מטרה**: להרחיב את Codeza לפלטפורמת פיתוח בסגנון GitHub/GitLab: אירוח Git מלא (HTTPS+SSH), ניהול ריפואים והרשאות, Pull Requests/Code Review, Issues, CI/CD, Webhooks/Integrations, Search, Audit/Compliance — תוך אינטגרציה מלאה לדומיין ולזהויות של Codeza.

**עיקרון**: הפרדה חדה בין:
- **Control Plane**: זהויות, הרשאות, מטא־דאטה, PR/Issues/CI, מדיניות, אירועים.
- **Data Plane**: פרוטוקולי Git, אחסון אובייקטים/pack, שכפול, GC, LFS.

**סטטוס נוכחי (במונורפו הזה)**: יש בסיס עובד ל־repo metadata + router + storage (Smart HTTP) + provisioner + PATs + proxy תחת `/git/*`.

---

## 1) יעדים / Non‑Goals

### 1.1 יעדים (Goals)
- **Git remote אמין**: clone/fetch/push תחת `https://app.getcodeza.com/git/<owner>/<repo>.git`.
- **Auth כמו GitHub/GitLab**: PAT כ־password ב־HTTP Basic, scopes, expiry, revoke, lastUsedAt.
- **הרשאות מודל GitHub/GitLab**: Owner/Admin/Maintain/Write/Read; inherit דרך Org/Teams.
- **Pull Requests v1**: פתיחה/סקירה/אישורים/מיזוג עם כללי מדיניות (required checks/approvals).
- **CI v1**: pipeline orchestrator + runners + artifacts/logs.
- **Integrations**: webhooks, notifications, audit.
- **Ops/Observability**: metrics/traces/logs, rate limits, DR בסיסי.

### 1.2 לא במיידי (Explicit Non‑Goals לספרינטים הראשונים)
- Multi‑region active/active write (נשמור primary per repo).
- Git partial clone/commit graph optimizations מתקדמים (אחרי stability).
- Enterprise SSO מלא (SAML) לפני שיש RBAC/Org יציב.

---

## 2) פרסונות ותרחישי שימוש

### 2.1 פרסונות
- **Developer**: פותח ריפו, דוחף קוד, פותח PR, מריץ CI.
- **Maintainer**: מנהל הרשאות/branches, מגדיר required checks.
- **Org Admin**: צוותים, roles, audit, billing/quotas.
- **Security/Compliance**: audit logs, token governance, retention.

### 2.2 Use cases מרכזיים (MVP+)
1) Create repo → init storage → clone URL זמין.
2) Local dev: clone → commit → push → CI runs → open PR → review → merge.
3) Token lifecycle: create PAT (scopes+expiry) → use in Git → rotate/revoke.
4) Webhooks: on push/merge → deliver with signature + retries.

---

## 3) חוויית משתמש (UX) — ברמה גבוהה

### 3.1 ניווט
- `/git-hosting` (Control plane UI): repos, tokens, settings.
- `/git-hosting/repos/:id`: details + clone URLs + visibility + members.
- `/git-hosting/pulls`: PRs list + PR detail.
- `/git-hosting/issues`: issues list/detail.

### 3.2 Flows
- **Create repo**: name/visibility → create record → event → provision → show clone.
- **Generate PAT**: choose scopes + optional expiry + copy token once → list/revoke.
- **Publish branch (VS Code)**: prompts creds → username=any (או handle), password=PAT → push.

---

## 4) ארכיטקטורה — High level

### 4.1 שירותים (במודל יעד)
**Control Plane**
- `metadata-service`: repos, ownership, visibility, outbox.
- `identity-service`: users/orgs/teams (בשלב ראשון: bridge ל־Codeza userId).
- `authorization-service`: policy decisions (RBAC/ABAC), grants.
- `audit-log-service`: immutable audit trail.
- `pr-service`: PR state machine, review approvals, merge rules.
- `ci-orchestrator`: workflow ingestion, scheduling.
- `webhooks-service`: subscriptions, delivery, retries.
- `search-indexer`: indexing events, query with auth.

**Data Plane**
- `git-http-gateway`: Smart HTTP edge, authz enforcement, rate limits.
- `git-ssh-gateway`: SSH transport (keys + forced commands).
- `repo-storage-node`: bare repos + receive/upload pack, hooks.
- `lfs-service`: LFS batch API + presigned URLs.
- `replication-service`: refs/packs replication.
- `gc-service`: GC scheduling + safety windows.

### 4.2 חוזים בסיסיים
- **AuthN**: מזהה principal (userId/orgId) ונותן token (PAT/short‑lived).
- **AuthZ**: `authorize(action, repo, principal, tokenScope)` → allow/deny + reason.
- **Router**: `repoId` → endpoints + primary region.
- **Events**: outbox → bus → workers (idempotent).

---

## 5) דומיינים ומודלים (Conceptual Data Model)

### 5.1 Repo
- `Repo`: id, ownerType(user/org), ownerId, name, visibility, defaultBranch.
- `RepoShard/Placement`: shardKey, primaryRegion, storageEndpoint.

### 5.2 Access control
- `Role`: OWNER | ADMIN | MAINTAIN | WRITE | READ
- `RepoGrant`: repoId, subject(userId/teamId), role
- `Token`: PAT (hashed), scopes, expiresAt, revokedAt, lastUsedAt

### 5.3 PR / Review
- `PullRequest`: repoId, sourceRef, targetRef, title, state
- `Review`: prId, reviewerId, decision(approve/request_changes/comment)
- `MergePolicy`: required approvals, required checks, branch protection

### 5.4 CI
- `Workflow`: repoId, config source
- `PipelineRun`: commitSha, status, createdBy
- `JobRun`: status, logs pointer, artifact pointers

### 5.5 Webhooks
- `WebhookSubscription`: repo/org, url, secret, events
- `WebhookDelivery`: attempt, status, nextRetryAt

---

## 6) API Contracts (ממשקי מערכת)

### 6.1 AuthZ
- `POST /authorize`
  - input: principal, repoId, action (READ_GIT/WRITE_GIT/ADMIN), token
  - output: allow:boolean, reason:string, role?:Role

### 6.2 Git HTTP
- `/git/<owner>/<repo>.git/info/refs?service=git-upload-pack|git-receive-pack`
- `/git/<owner>/<repo>.git/git-upload-pack`
- `/git/<owner>/<repo>.git/git-receive-pack`

דרישות:
- ללא creds → 401 + `WWW-Authenticate: Basic realm="Codeza Git"`.
- token valid אבל אין הרשאה → 403.
- rate limit → 429.

### 6.3 Control plane UI proxy
- `/api/git-hosting/*` כ־internal proxy לשירותי `gh-*` עם internal key.

---

## 7) אבטחה (Security)

### 7.1 עקרונות
- Fail closed: אם authz לא זמין/timeout — deny ל־write.
- Hashing: PAT נשמר hashed בלבד; show-once.
- Least privilege: scopes מינימליים.
- Internal APIs מוגנים עם internal key + network policy.

### 7.2 Threats עיקריים
- Token leakage (logs, headers) → redaction + no echo.
- Repo enumeration (private repos) → constant-time-ish responses + 404/401 policy.
- SSRF ב־webhooks → deny-by-default egress policy (only approved destinations), DNS pinning.

---

## 8) אמינות/ביצועים (NFRs)

### 8.1 SLOs ראשוניים
- Git authz decision p95 < 50ms (in-region)
- `info/refs` p95 < 200ms (cache warm)
- `receive-pack` correctness > performance (atomic refs)

### 8.2 Scalability
- Stateless gateways; horizontal scale.
- Per-repo primary; read scaling via caches/replicas.

---

## 9) Observability & Ops

- Structured logs עם requestId/traceId.
- Metrics: auth allow/deny, 401/403 rates, git operation latency, pack sizes.
- Tracing: edge → gateway → auth → storage.
- Backups: metadata DB + PAT/grants DB; storage snapshots strategy.

---

## 10) Milestones / Phases (מיפוי למה שקיים + מה חסר)

### Phase A — Stabilize Git HTTPS (Now)
- Push/clone אמין עם PAT + grants, rate limit בסיסי, audit בסיסי.

### Phase B — SSH + Branch protections
- SSH keys, branch protection rules, required checks.

### Phase C — PRs + Reviews
- PR lifecycle, diff computation worker, merge.

### Phase D — CI MVP
- Orchestrator + runner + artifacts.

### Phase E — Integrations + Search
- Webhooks, notifications, code search.

---

## 11) Open questions (להחלטה מוצרית)

1) האם `owner` ב־URL הוא handle קבוע או ID alias? (impacts rename).
2) מדיניות חשיפה ל־private repos: 404 vs 401 כאשר אין הרשאה.
3) Quotas/billing: לפי storage/bandwidth/CI minutes?
4) Default branch naming: `main` vs `master` + migration policy.

