# Backlog טיקטים — Git Hosting Platform

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

פורמט לכל טיקט:
- **ID**
- **תיאור**
- **תלויות**
- **Definition of Done (DoD)**

הטיקטים מסודרים לפי אפיקים (Epics) ובסדר מומלץ.

---

## EPIC A — Foundations / Infra

### A1 — Local infra compose
- **תיאור**: docker-compose ל־Postgres/Redis/NATS/MinIO + רשת פנימית.
- **תלויות**: אין
- **DoD**: `docker compose -f git-hosting/infra/docker-compose.yml up -d` מרים שירותים עם healthchecks.

### A2 — Service template (TypeScript)
- **תיאור**: תבנית שירות Fastify: env validation, logging, healthz, graceful shutdown.
- **תלויות**: A1
- **DoD**: שירות לדוגמה עולה, `GET /healthz` מחזיר ok.

### A3 — Common contracts
- **תיאור**: הגדרה של מזהים/שגיאות/אירועים (types) משותפים.
- **תלויות**: A2
- **DoD**: חבילה/תיקיה עם types + גרסה ראשונית.

---

## EPIC B — Metadata (Control Plane Core)

### B1 — Metadata DB schema v0
- **תיאור**: סכמת DB ל־User/Org/Repo/RepoShard/Permission/Outbox.
- **תלויות**: A1
- **DoD**: migrations רצות, טבלאות קיימות.

### B2 — Repo CRUD API
- **תיאור**: `POST /repos`, `GET /repos/:id`, `GET /repos?owner=...`.
- **תלויות**: B1
- **DoD**: בדיקות ידניות עם curl עובדות; ולידציה; שגיאות עקביות.

### B3 — Outbox publisher (local)
- **תיאור**: כתיבה לטבלת outbox בעת פעולות repo + worker שמפרסם ל־NATS.
- **תלויות**: B1, A1
- **DoD**: אירוע `repo.created` מתפרסם ומסומן כ־published.

### B4 — Quota model v0
- **תיאור**: שדות quota בסיסיים (storage, bandwidth) ומנגנון בדיקה ראשוני.
- **תלויות**: B1
- **DoD**: API מחזיר quota; hooks עתידיים מוגדרים.

---

## EPIC C — AuthN/AuthZ

### C1 — Auth service skeleton
- **תיאור**: שירות auth עם JWT קצר חיים + refresh, ו־PAT בסיסי.
- **תלויות**: A2, B1
- **DoD**: `POST /token` מנפיק JWT; אימות עובד.

### C2 — RBAC v0
- **תיאור**: roles: owner/admin/maintainer/write/read עם inheritance בסיסי.
- **תלויות**: C1, B1
- **DoD**: `POST /authorize` מחזיר allow/deny עבור פעולה על repo.

### C3 — SSH key management v0
- **תיאור**: CRUD SSH keys + fingerprinting.
- **תלויות**: C1, B1
- **DoD**: הוספת מפתח, מניעת כפילויות, disable/enable.

### C4 — Audit log v0
- **תיאור**: כתיבת audit events על login, token create, repo create.
- **תלויות**: C1, B2
- **DoD**: טבלת audit + API query מוגבל לאדמין.

---

## EPIC D — Repo Router / Placement

### D1 — Router service v0
- **תיאור**: שירות שמחזיר routing עבור `repo_id` (shard/primary_region/endpoints).
- **תלויות**: B1
- **DoD**: `GET /route/:repoId` עובד + cache TTL.

### D2 — Placement algorithm v0
- **תיאור**: אלגוריתם הקצאה (capacity-aware) לשירותים/regions.
- **תלויות**: D1
- **DoD**: create repo מקצה shard/region דטרמיניסטי.

---

## EPIC E — Git Data Plane (Incremental)

### E1 — Git HTTP gateway (read-only)
- **תיאור**: `git-upload-pack` ב־HTTPS בלבד עבור repos ציבוריים.
- **תלויות**: D1, C2
- **DoD**: `git clone` על repo דמו עובד.

### E2 — Storage node MVP
- **תיאור**: אחסון bare repos על דיסק מקומי + חשיפת `git-http-backend`.
- **תלויות**: E1
- **DoD**: repo נוצר ב־storage node, clone עובד.

### E3 — Push MVP + quarantine
- **תיאור**: `receive-pack` עם quarantine + policy check בסיסי.
- **תלויות**: E2, C2
- **DoD**: `git push` עובד; רפרנסים מתעדכנים אטומית.

### E4 — LFS service v0
- **תיאור**: LFS API + presigned URLs ל־MinIO.
- **תלויות**: A1, C2
- **DoD**: העלאת LFS blob ושחזור.

### E5 — Replication v0
- **תיאור**: שכפול refs+packs בין שני storage nodes.
- **תלויות**: E3
- **DoD**: replica מתעדכן תוך SLA מוגדר; מדידת lag.

### E6 — GC pipeline v0
- **תיאור**: GC מתוזמן עם retention window ו־watermarks.
- **תלויות**: E3, E5
- **DoD**: אין מחיקות לפני replication; metrics לגיבוי.

---

## EPIC F — PR/Merge

### F1 — PR service skeleton
- **תיאור**: PR open/update/close + state machine.
- **תלויות**: B2, C2
- **DoD**: יצירת PR, רשימה, שינוי מצב.

### F2 — Diff worker v0
- **תיאור**: worker שמחשב diff ומאחסן derived data.
- **תלויות**: F1, E2
- **DoD**: דף PR מחזיר תקציר diff.

### F3 — Merge simulation v0
- **תיאור**: merge test בסביבת worker ללא הרצת קוד.
- **תלויות**: F1, E3
- **DoD**: ניסיון merge מחזיר success/conflict.

---

## EPIC G — CI/CD

### G1 — Pipeline orchestrator skeleton
- **תיאור**: ingest workflow + DAG build + job enqueue.
- **תלויות**: C2, F1
- **DoD**: job נכנס לתור, סטטוס מתעדכן.

### G2 — Runner MVP (container)
- **תיאור**: runner שמקבל job ומריץ container (לשלב ראשון בלבד).
- **תלויות**: G1
- **DoD**: job hello-world רץ ומעלה לוגים.

### G3 — Artifacts store v0
- **תיאור**: העלאת artifacts ל־MinIO + metadata.
- **תלויות**: A1, G1
- **DoD**: artifact downloadable עם הרשאות.

---

## EPIC H — Search/Index

### H1 — Indexer skeleton
- **תיאור**: צריכת events ויצירת אינדקס בסיסי.
- **תלויות**: B3, E3
- **DoD**: אינדקס מתעדכן אחרי push.

---

## EPIC I — Notifications/Webhooks

### I1 — Webhooks v0
- **תיאור**: subscriptions + delivery + retries + signatures.
- **תלויות**: B3, C2
- **DoD**: webhook נשלח לפחות פעם אחת, idempotency key.

---

## EPIC J — Observability/Security

### J1 — Structured logging + tracing
- **תיאור**: request ids, trace propagation.
- **תלויות**: A2
- **DoD**: trace אחד מקצה לקצה בשירות בודד.

### J2 — Rate limiting policy
- **תיאור**: limits לפי IP/user/token/action.
- **תלויות**: C1
- **DoD**: הגנות בסיסיות ב־gateway.

---

## טיקטים שאני מתחיל לממש עכשיו
- A1, B1, B2 (תשתית מקומית + metadata repo CRUD בסיסי)
