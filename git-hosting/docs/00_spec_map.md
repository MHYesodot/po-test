# מפת אפיון (Spec Map) — Git Hosting Platform

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

מטרה: פלטפורמת Git גלובלית (בסגנון GitHub/GitLab) עם הפרדה ברורה בין:
- **Control Plane**: זהויות, הרשאות, מטא־דאטה, PR/Issues/CI, מדיניות.
- **Data Plane**: העברת Git (SSH/HTTPS), אחסון אובייקטים/pack, שכפול, GC.

המסמך הזה הוא "מפה" (מה יש, גבולות, חוזים, עקביות) — לא רשימת טיקטים. לטיקטים: `01_tickets.md`.

---

## 0) עקרונות ארכיטקטורה

### עקרונות
- *Stateless at edge*: שכבת כניסה/פרוקסי סטטלס; state רק ב־DB/ObjectStore/Queues.
- *Per-repo locality*: כתיבות Git ל־primary region (לפי repo), קריאות מהקרוב ביותר.
- *Immutable artifacts*: packfiles/indices/artifacts immutable + manifests; רפרנסים הם המצב.
- *Fail closed by default*: ללא authZ/Policy לא מאפשרים write.
- *Async everywhere*: Indexing/notifications/CI/webhooks via event bus + workers.

### חוזים בסיסיים
- **AuthN** → מוציא זהות (principal) וטוקן קצר חיים.
- **AuthZ/Policy** → מחזיר החלטה (allow/deny + scope) לכל פעולה.
- **Repo Router** → ממפה `repo_id` ל־(shard, primary_region, endpoints).
- **Metadata** → system of record למטא־דאטה, בעלויות, הרשאות, אירועים.

---

## 1) שכבת כניסה (Edge)

### אחריות
- TLS termination, WAF, DDOS, rate limiting בסיסי, request routing.
- תמיכה ב־HTTP/2 (ואופציונלית HTTP/3), WebSocket/SSE.

### פרוטוקולים
- Public: HTTPS, SSH
- Internal: mTLS gRPC/HTTP

### סקלינג
- Anycast/GeoDNS + autoscale; סטטלס.

### סיכונים
- שגיאות cache/headers שמדליפות תוכן פרטי.

---

## 2) Git Transport Layer (Data Plane)

### אחריות
- SSH + HTTPS Smart Git protocol: `upload-pack`/`receive-pack`.
- אכיפת הרשאות/מדיניות/קוואטות.
- pack negotiation אופטימלי, cache, partial clone.
- LFS handling, replication, GC.

### רכיבים
- `git-ssh-gateway`
- `git-http-gateway`
- `repo-router`
- `repo-storage-node`
- `pack-optimizer` (background)
- `lfs-service`
- `replication-service`

### מודל עקביות
- רפרנסים (refs) לינאריזביליים ב־primary per repo.
- אובייקטים: read-after-write ב־primary, eventual בין regions.

### מודל אחסון
- packfiles + indices immutable ב־object storage.
- NVMe local cache ל־hot set.
- quarantine ל־receive-pack עד שה־policy עובר.

---

## 3) Repository Management (Control Plane)

### אחריות
- מטא־דאטה של repo, בעלות, visibility.
- fork graph, org hierarchy, quotas, lifecycle events.
- החזקת `repo_id`→routing (או הפניה ל־router).

### רכיבים
- `metadata-service`
- `quota-service`
- `fork-graph-service`
- `policy-service`

---

## 4) AuthN/AuthZ

### אחריות
- Users/Orgs/Teams, SSO (SAML/OIDC), sessions.
- PAT/OAuth tokens, SSH keys.
- RBAC+ABAC, audit logs.

### רכיבים
- `identity-service`
- `token-service`
- `ssh-key-service`
- `authorization-service`
- `audit-log-service`

---

## 5) Pull Request / Merge Engine

### אחריות
- PR state machine, diff computation, code review.
- Merge simulation, conflict detection.
- Required checks/approvals, commit graph analysis.

---

## 6) CI/CD

### אחריות
- workflow DAG, scheduler, runners, artifacts/logs.
- secrets management, isolation (microVM).

---

## 7) Search & Indexing

### אחריות
- code search full-text + incremental indexing.
- הרשאות חזקות בזמן query.

---

## 8) Events/Notifications

### אחריות
- event bus, outbox pattern, webhooks, retries.
- email/push/realtime.

---

## 9) Observability & Ops

### אחריות
- logs/metrics/traces, SLOs, alerting.
- DR, backup/restore, game days.

---

## 10) גבולות MVP (מה ראשון)

Phase 0 (רץ מקומית):
- Infra: Postgres + Redis + NATS + MinIO
- `metadata-service` עם Repo CRUD בסיסי + Outbox

Phase 1:
- `auth-service` (JWT/PAT) + RBAC בסיסי
- `repo-router` (מיפוי shard/region)

Phase 2:
- `git-http-gateway` + storage-node מינימלי (קריאה בלבד) + pack cache

Phase 3:
- pushes + quarantine + policy hooks
- replication + GC בסיסיים
