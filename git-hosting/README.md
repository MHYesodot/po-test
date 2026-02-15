# git-hosting (WIP)

This folder contains the backend platform work for a GitHub/GitLab-class system, built in incremental runnable slices.

## What lives where

- **Web UI**: `apps/web` under `/git-hosting/*`
   - Calls services over HTTP.
   - Does not import code from `git-hosting/services/*`.

- **Control plane services**: `git-hosting/services/*`
   - `metadata`: repo records + outbox events
   - `auth`: JWT/token + authorization decisions (v0)
   - `router`: resolves repo -> endpoints (git http, later ssh)

- **Data plane services**: `git-hosting/services/*`
   - `storage`: real bare repos + Git Smart HTTP (`git http-backend`)
   - `provisioner`: consumes `repo.created` from NATS and initializes repos in storage

## Dev

- Start everything (git-hosting-only): `bash scripts/dev.sh --git-hosting-only`
- Verify installs + typechecks: `bash scripts/gh-verify.sh`

## Internal trust headers

Some service endpoints support an "internal actor" mode via `x-internal-user-id`.

For safety, `x-internal-user-id` is only honored when the *same request* includes `x-internal-api-key` matching the receiving service's `INTERNAL_API_KEY`.

Never forward `x-internal-*` headers from untrusted clients.

E2E Git HTTPS (public domain): `bash git-hosting/scripts/run-git-e2e-public.sh`

RBAC smoke test (grant ADMIN => push OK; revoke => push denied): `bash git-hosting/scripts/run-smoke-rbac-public.sh`

## Docs

- Spec map: `docs/00_spec_map.md`
- Ticket backlog: `docs/01_tickets.md`
- Data-plane MVP notes: `docs/02_git_data_plane_mvp.md`
- Full PRD/spec: `docs/03_prd_full.md`
- Roadmap/sprints: `docs/04_roadmap_sprints.md`
- Jira-style backlog: `docs/05_jira_backlog.md`
- Capacity + sprint allocation: `docs/06_sprint_allocation_capacity.md`
- Execution-level tickets: `docs/07_execution_level_tickets.md`
- Progress tracker: `docs/08_progress_tracker.md`
- Runbook: VS Code Git credentials: `docs/runbooks/vscode_git_credentials.md`
- Runbook: RBAC smoke test: `docs/runbooks/rbac_smoke_test.md`
- Execution tickets (full pack): `docs/tickets/00_index.md`
