# Roadmap + חלוקה לספרינטים — Git Hosting בתוך Codeza

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

הנחה: ספרינט = שבועיים. אפשר לכווץ/להרחיב לפי צוות.

## Sprint 0 — Hardening בסיס (1 שבוע)
- קיבוע סביבת deploy/dev (envs, healthchecks, dashboards מינימליים)
- Policy: deny-by-default לכתיבה אם authz down
- ניקוי credential UX (הדרכה + error messages)

**יציאה**: אפשר לעשות clone/push בצורה עקבית בסביבה פרודקשן.

---

## Sprint 1 — Git HTTPS GA (MVP)
- PATs: scopes נכונים ל־read/write/admin, expiry/revoke, audit event
- Grants: מודל הרשאות יציב + ניהול חברים בסיסי לריפו
- Rate limiting בסיסי ל־git endpoints
- Metrics/tracing end-to-end ל־git authz + storage

**Acceptance**: `git clone`/`git push` דרך `https://app.getcodeza.com/git/...` עובד למשתמש בעל הרשאה, ונחסם לאחר revoke.

---

## Sprint 2 — SSH Transport v1
- CRUD SSH keys + fingerprints
- `git-ssh-gateway` (forced command) + authz check per repo
- Docs: איך להשתמש ב־SSH, rotate keys

**Acceptance**: `git clone ssh://git@app.getcodeza.com/<owner>/<repo>.git` ו־push עובדים.

---

## Sprint 3 — Branch Protection + Policy Hooks
- Branch rules: protected branches, force-push deny, required linear history (optional)
- Receive-pack hooks: reject unsigned commits (optional), size limits, file patterns
- Status checks interface (placeholder עד CI)

**Acceptance**: cannot push directly to protected branch; must PR.

---

## Sprint 4 — Pull Requests v1
- PR service: open/update/close
- Review model: approvals + comments
- Diff worker v0 (compute + cache)
- Merge simulation (conflict check) + merge execution

**Acceptance**: PR merge requires N approvals and no conflicts.

---

## Sprint 5 — CI MVP
- Orchestrator skeleton + job queue
- Runner MVP (container) + logs
- Artifacts store (MinIO) + permissions

**Acceptance**: push triggers pipeline; status visible on PR.

---

## Sprint 6 — Webhooks + Notifications + Search v0
- Webhooks subscriptions + delivery retries + signatures
- Notifications fanout (basic)
- Indexer skeleton: update index on push

**Acceptance**: webhook fires on push/merge; search returns only authorized results.

