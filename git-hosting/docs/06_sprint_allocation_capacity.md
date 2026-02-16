# הקצאת ספרינטים + קיבולת — 8 Full‑Stack + 10 Data (ספרינט = שבועיים)

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

מטרה: להפוך את ה־backlog ל״בר־הרצה״ ע"י מיפוי workstreams, סדרי עדיפויות ותלויות.

## הנחות קיבולת
- ספרינט = 10 ימי עבודה נטו.
- **FS**: 8 מפתחים → ~80 person-days/sprint.
- **DATA**: 10 אנשי דאטה → ~100 person-days/sprint.
- Overhead (ceremonies/oncall/reviews) לא מחושב כאן; בפועל נצפה ל־70–85% utilization.

## Workstreams מקבילים
- **FS‑Core Git**: auth/grants, storage stability, HTTP/SSH gateways.
- **FS‑Product**: UI repo/PR/issues, settings, permissions.
- **OPS/SEC**: observability, rate limits, backups, hardening.
- **DATA‑Search**: code search stack + indexing.
- **DATA‑Analytics**: events→warehouse, dashboards, cost attribution.

## תלויות מרכזיות (Critical Path)
1) Git HTTPS GA: `CZGIT-101..106` → בסיס לכל השאר.
2) Org/Team RBAC + audit: `CZGIT-123..124` → ניהול אמיתי.
3) Quarantine + policies: `CZGIT-163` → branch protections.
4) Branch protections: `CZGIT-301..302` → PR enforce.
5) PRs: `CZGIT-401..403` → CI gates.
6) CI: `CZGIT-501..505` → required checks.
7) Search/webhooks/data pipelines יכולים לרוץ במקביל אחרי שיש event contracts.

## הקצאת ספרינטים (המלצה)

### Sprint 0
- FS/OPS: `CZGIT-001..003`, `CZGIT-101` (hardening + runbook)
- DATA: `CZGIT-1201` (event schema)

### Sprint 1
- FS: `CZGIT-102..106`, `CZGIT-121..122`
- OPS: `CZGIT-104`
- DATA: מתחילים `CZGIT-1202` + `CZGIT-801` (POC search)

### Sprint 2
- FS: `CZGIT-123..124`, `CZGIT-141..142`
- DATA: `CZGIT-1202` ממשיך; `CZGIT-802` kickoff

### Sprint 3
- FS: `CZGIT-163`, `CZGIT-301..302`
- DATA: `CZGIT-802` ממשיך; `CZGIT-1203` dashboards ראשוניים

### Sprint 4
- FS: `CZGIT-401..403` (PR v1)
- DATA: `CZGIT-803` incremental indexing

### Sprint 5
- FS/OPS: `CZGIT-501..505` (CI MVP)
- DATA: `CZGIT-506` CI analytics

### Sprint 6+
- הרחבות: SSH (`CZGIT-201..203`), LFS (`CZGIT-221`), replication/GC (`CZGIT-241..242`), webhooks (`CZGIT-701..703`), issues (`CZGIT-601..602`), quotas (`CZGIT-1001..1002`).

הערה: הרשימה המלאה של הטיקטים נמצאת ב־`05_jira_backlog.md`.
