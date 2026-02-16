# Backlog (Jira-style) — GitHub/GitLab‑class בתוך Codeza

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

מוסכמה:
- Key: `CZGIT-###`
- Type: Epic/Story/Task/Bug
- Priority: P0/P1/P2
- Est: S/M/L (אופציונלי)
- Owner: `FS` (full‑stack) / `DATA` / `OPS` / `SEC`

המסמך הזה הוא רשימת טיקטים “מוכנה מראש” לכל הפרויקט. פירוט ארכיטקטוני: `03_prd_full.md`. מפת־על: `00_spec_map.md`.

---

## Epic CZGIT-000 — Program Setup (Foundations)

### CZGIT-001 (P0, Task, OPS) — Repo-wide conventions + environments
- **Deps**: —
- **AC**: יש `dev/stage/prod` env matrix מוסכם (URLs, secrets, DB schemas).

### CZGIT-002 (P0, Task, OPS) — Observability baseline (logs/metrics/traces)
- **Deps**: CZGIT-001
- **AC**: traceId עובר דרך web→gateway→auth→storage; dashboard בסיסי ל־401/403/5xx.

### CZGIT-003 (P0, Task, SEC) — Secret handling + redaction policy
- **Deps**: CZGIT-001
- **AC**: PAT/Authorization headers לא מופיעים בלוגים; CI checks לזה.

---

## Epic CZGIT-100 — Git Transport (HTTPS) GA

### CZGIT-101 (P0, Bug, FS) — Push 403: E2E validation + playbook
- **Deps**: —
- **AC**: VS Code “Publish Branch” מצליח עם PAT WRITE; נכשל אחרי revoke; runbook מסביר cache/credentials.

### CZGIT-102 (P0, Story, FS) — Repo members/grants management UI
- **Deps**: CZGIT-101
- **AC**: Owner מנהל collaborators (add/remove) + role read/write/maintain; audit event לכל שינוי.

### CZGIT-103 (P0, Task, FS) — Repo visibility enforcement (public/private/internal)
- **Deps**: CZGIT-101
- **AC**: private repo לא נחשף ב־info/refs ללא auth; public נגיש ללא creds.

### CZGIT-104 (P0, Task, OPS) — Rate limiting for `/git/*`
- **Deps**: CZGIT-101
- **AC**: 429 עם headers סטנדרטיים; limits שונים ל־read vs write; per token/IP.

### CZGIT-105 (P0, Task, FS) — HTTP auth UX parity (WWW-Authenticate + errors)
- **Deps**: CZGIT-101
- **AC**: 401 תמיד מחזיר `WWW-Authenticate: Basic realm="Codeza Git"`; שגיאות 403/401 תואמות Git clients.

### CZGIT-106 (P1, Task, FS) — Git protocol conformance tests (Smart HTTP)
- **Deps**: CZGIT-101
- **AC**: test suite שמריץ clone/fetch/push against local stack; CI gate.

---

## Epic CZGIT-120 — Identity, Tokens, Authorization

### CZGIT-121 (P0, Story, FS) — PAT governance v1 (scopes/expiry/revoke)
- **Deps**: CZGIT-101
- **AC**: scopes ברורים (READ/WRITE/ADMIN); expiry optional; revoke; lastUsedAt; show-once.

### CZGIT-122 (P0, Task, SEC) — PAT security hardening
- **Deps**: CZGIT-121
- **AC**: hash algorithm + pepper policy מתועד; brute-force protections; token prefix validation.

### CZGIT-123 (P0, Story, FS) — Org/Team RBAC v1
- **Deps**: CZGIT-102
- **AC**: roles יורשים דרך org/team; membership changes משפיעים מיידית על authz.

### CZGIT-124 (P0, Story, FS) — Audit log service v1
- **Deps**: CZGIT-003
- **AC**: immutable audit table + API query מוגבל; אירועים: repo create/delete, token create/revoke, grants.

### CZGIT-125 (P1, Task, FS) — Fine-grained permissions (branch/path) scaffolding
- **Deps**: CZGIT-123
- **AC**: מודל נתונים שמאפשר בעתיד path-based rules; no enforcement yet.

---

## Epic CZGIT-140 — Repository Management (Control Plane)

### CZGIT-141 (P0, Story, FS) — Repo lifecycle v1 (rename/transfer/archive/delete)
- **Deps**: CZGIT-102
- **AC**: rename/transfer שומר clone URLs via redirects/aliases; archive read-only; delete soft-delete.

### CZGIT-142 (P0, Task, FS) — Default branch management
- **Deps**: CZGIT-141
- **AC**: set default branch; protects against deletion; UI+API.

### CZGIT-143 (P1, Story, FS) — Forks model v1
- **Deps**: CZGIT-141
- **AC**: fork creates new repo linked to parent; visibility rules; network graph query.

### CZGIT-144 (P1, Task, DATA) — Repo analytics dataset (activity, sizes)
- **Deps**: CZGIT-124
- **AC**: daily aggregate: pushes, bytes, clones; accessible to admins.

---

## Epic CZGIT-160 — Storage Node Hardening

### CZGIT-161 (P0, Task, FS) — Atomic refs updates + failure modes
- **Deps**: CZGIT-101
- **AC**: refs update atomic; interrupted push doesn’t corrupt repo; documented.

### CZGIT-162 (P0, Task, OPS) — Disk layout + backup/restore playbook
- **Deps**: CZGIT-161
- **AC**: how to snapshot repos; restore into new node; tested on sample.

### CZGIT-163 (P1, Task, FS) — Repository quarantine + policy hook framework
- **Deps**: CZGIT-161
- **AC**: receive-pack into quarantine dir; policy decides accept/reject before refs update.

---

## Epic CZGIT-200 — SSH Transport

### CZGIT-201 (P0, Story, FS) — SSH key CRUD + fingerprint + dedupe
- **Deps**: CZGIT-123
- **AC**: add/remove key; duplicate rejected; disable key.

### CZGIT-202 (P0, Story, FS/OPS) — SSH gateway with per-repo authz
- **Deps**: CZGIT-201
- **AC**: clone/push via SSH; forced-command maps repo; authz check enforced.

### CZGIT-203 (P1, Task, SEC) — SSH security hardening
- **Deps**: CZGIT-202
- **AC**: restrict env/port forwarding; audit log for auth attempts.

---

## Epic CZGIT-220 — Git LFS

### CZGIT-221 (P0, Story, FS) — LFS batch API + storage (MinIO) v1
- **Deps**: CZGIT-121
- **AC**: git-lfs push/pull works; presigned URLs; authz enforced.

### CZGIT-222 (P1, Task, DATA) — LFS usage metrics
- **Deps**: CZGIT-221
- **AC**: per repo/org: stored bytes + bandwidth.

---

## Epic CZGIT-240 — Replication + GC

### CZGIT-241 (P1, Story, FS/OPS) — Replication v1 (single replica)
- **Deps**: CZGIT-161
- **AC**: replica catches up within SLA; lag metrics; safe promotion procedure.

### CZGIT-242 (P1, Task, FS) — GC pipeline v1
- **Deps**: CZGIT-241
- **AC**: scheduled gc with retention; never delete before replication safe point.

### CZGIT-243 (P2, Task, DATA) — Storage cost model + forecasting
- **Deps**: CZGIT-241
- **AC**: forecast storage growth per org; dashboard.

---

## Epic CZGIT-300 — Branch Protections + Policies

### CZGIT-301 (P0, Story, FS) — Protected branches (deny direct push)
- **Deps**: CZGIT-163
- **AC**: cannot push to protected branch; PR required.

### CZGIT-302 (P0, Story, FS) — Required checks/approvals scaffolding
- **Deps**: CZGIT-301
- **AC**: branch rule can require N approvals + checks; checks can be “pending” before CI exists.

### CZGIT-303 (P1, Story, FS) — Code Owners v1
- **Deps**: CZGIT-302
- **AC**: CODEOWNERS parsing; auto-request reviews; enforcement optional.

---

## Epic CZGIT-400 — Pull Requests / Code Review

### CZGIT-401 (P0, Story, FS) — PR lifecycle + reviews
- **Deps**: CZGIT-141, CZGIT-302
- **AC**: open/list/detail/close; review approvals; timeline.

### CZGIT-402 (P0, Task, FS/DATA) — Diff worker v1 (compute + cache)
- **Deps**: CZGIT-401
- **AC**: PR shows file diffs; worker idempotent; supports large diffs gracefully.

### CZGIT-403 (P0, Story, FS) — Merge simulation + merge execution
- **Deps**: CZGIT-402
- **AC**: detect conflicts; merge only if policy satisfied; audit event.

### CZGIT-404 (P1, Story, FS) — Merge queue v1
- **Deps**: CZGIT-403, CZGIT-501
- **AC**: sequential merges; rebases; required checks green.

### CZGIT-405 (P1, Story, FS) — Review comments (inline) + suggestion commits
- **Deps**: CZGIT-402
- **AC**: inline comments anchored; suggestions can be applied.

---

## Epic CZGIT-500 — CI/CD

### CZGIT-501 (P0, Story, FS) — Pipeline orchestrator skeleton
- **Deps**: CZGIT-124
- **AC**: push creates pipeline run; jobs enqueued; statuses stored.

### CZGIT-502 (P0, Story, FS/OPS) — Runner MVP (container) + logs
- **Deps**: CZGIT-501
- **AC**: job runs in container; logs streamed/stored; cancellation supported.

### CZGIT-503 (P0, Story, FS) — Artifacts store v1
- **Deps**: CZGIT-502
- **AC**: upload/download artifacts with auth; retention policy.

### CZGIT-504 (P1, Story, FS) — Cache service v1
- **Deps**: CZGIT-502
- **AC**: restore/save cache keyed; size quotas.

### CZGIT-505 (P0, Story, SEC) — Secrets management v1
- **Deps**: CZGIT-501
- **AC**: encrypted secrets at rest; masking in logs; RBAC.

### CZGIT-506 (P1, Task, DATA) — CI analytics (duration, flakiness)
- **Deps**: CZGIT-502
- **AC**: dashboard: p50/p95 duration, failure rate by repo/workflow.

---

## Epic CZGIT-600 — Issues / Planning (GitLab parity)

### CZGIT-601 (P1, Story, FS) — Issues v1 (CRUD + labels + assignees)
- **Deps**: CZGIT-141
- **AC**: create/triage issues; permissions enforced.

### CZGIT-602 (P2, Story, FS) — Boards v1 (kanban)
- **Deps**: CZGIT-601
- **AC**: move issues across columns; persists.

### CZGIT-603 (P2, Task, DATA) — Issue analytics (lead time, throughput)
- **Deps**: CZGIT-601
- **AC**: basic metrics per repo.

---

## Epic CZGIT-700 — Webhooks / Integrations

### CZGIT-701 (P0, Story, FS) — Webhooks v1 (subscriptions + delivery)
- **Deps**: CZGIT-124
- **AC**: events on push/PR/merge; retries with backoff; signature header.

### CZGIT-702 (P1, Task, SEC/OPS) — Webhook SSRF protections
- **Deps**: CZGIT-701
- **AC**: block private IP ranges; DNS pinning; deny-by-default egress controls (approved destinations only).

### CZGIT-703 (P1, Task, DATA) — Webhook delivery analytics
- **Deps**: CZGIT-701
- **AC**: delivery success rate, latency; per subscription.

---

## Epic CZGIT-800 — Search / Indexing

### CZGIT-801 (P0, Story, DATA) — Choose search stack + run POC
- **Deps**: CZGIT-002
- **AC**: החלטה: OpenSearch/Meilisearch/PG trigram; POC על 1M files; doc.

### CZGIT-802 (P0, Story, DATA/FS) — Code search v1 (index on push)
- **Deps**: CZGIT-801, CZGIT-701
- **AC**: push triggers indexing; query respects repo permissions.

### CZGIT-803 (P1, Story, DATA) — Incremental indexing + backfill
- **Deps**: CZGIT-802
- **AC**: reindex job; handles repo rename/transfer.

### CZGIT-804 (P1, Task, FS) — UI search experience
- **Deps**: CZGIT-802
- **AC**: search page with filters (repo/org/path) + result highlighting.

---

## Epic CZGIT-900 — Compliance / Security / Admin

### CZGIT-901 (P0, Story, SEC) — Access controls hardening (fail closed + timeouts)
- **Deps**: CZGIT-121
- **AC**: write operations denied when authz unavailable; documented timeouts.

### CZGIT-902 (P1, Story, SEC) — Token policies (rotation, max age)
- **Deps**: CZGIT-121
- **AC**: org can enforce max expiry; require rotation reminders.

### CZGIT-903 (P1, Task, OPS) — Backups/restore for DBs + object stores
- **Deps**: CZGIT-162
- **AC**: runbook + periodic restore drill.

### CZGIT-904 (P2, Task, DATA) — Audit analytics + anomaly detection v0
- **Deps**: CZGIT-124
- **AC**: detect unusual token usage / geo changes; alert hook.

---

## Epic CZGIT-1000 — Billing / Quotas

### CZGIT-1001 (P1, Story, FS/DATA) — Quota model v1 (storage/bandwidth/CI minutes)
- **Deps**: CZGIT-144, CZGIT-506
- **AC**: enforce soft limits + admin view; export for billing.

### CZGIT-1002 (P2, Task, DATA) — Cost attribution pipeline
- **Deps**: CZGIT-1001
- **AC**: per org cost report; monthly rollup.

---

## Epic CZGIT-1100 — Docs / DX / Public APIs

### CZGIT-1101 (P0, Task, FS) — Developer docs: Git auth, PAT, SSH, troubleshooting
- **Deps**: CZGIT-101, CZGIT-202
- **AC**: docs cover VS Code, CLI, credential caching, common errors.

### CZGIT-1102 (P1, Story, FS) — Public REST API v1 (repos/PR/issues)
- **Deps**: CZGIT-401, CZGIT-601
- **AC**: token auth; pagination; consistent errors.

---

## Epic CZGIT-1200 — Data Platform (for 10 Data engineers)

### CZGIT-1201 (P0, Story, DATA) — Canonical event schema + contracts
- **Deps**: CZGIT-124
- **AC**: versioned event schema for push/PR/CI; documented; backward compatible.

### CZGIT-1202 (P0, Story, DATA) — Event ingestion pipeline (NATS→warehouse)
- **Deps**: CZGIT-1201
- **AC**: events land in warehouse (choice documented); replay/backfill supported.

### CZGIT-1203 (P1, Story, DATA) — Product analytics dashboards
- **Deps**: CZGIT-1202
- **AC**: dashboards: activation, retention, repo activity, CI usage.

### CZGIT-1204 (P1, Task, DATA) — Data quality checks + SLA
- **Deps**: CZGIT-1202
- **AC**: dq rules, alerts on lag/duplication.


