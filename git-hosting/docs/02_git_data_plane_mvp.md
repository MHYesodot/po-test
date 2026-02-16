# Git data-plane MVP (how it fits together)

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

## Goal

Turn the project from a control-plane CRUD into an actual remote Git system by adding a first working data-plane:

- Git repositories exist as **bare repos** on disk.
- Git clients can `clone/fetch` (and optionally `push`) via **Smart HTTP**.
- Repos are provisioned automatically from control-plane events.

## Components

- `gh-metadata` (control plane)
  - Creates repo records
  - Emits `repo.created` into the outbox
- `gh-metadata` outbox worker
  - Publishes event envelopes to NATS (`repo.created`)
- `gh-provisioner`
  - Subscribes to NATS `repo.created`
  - Calls storage: `POST /repos/:repoId/init`
- `gh-storage` (data plane)
  - Stores bare repos under `GIT_PROJECT_ROOT`
  - Serves Smart HTTP under `/git/<owner>/<name>.git/*` (legacy `/git/:repoId/*` supported)
- `gh-router`
  - Returns endpoints including `gitHttp` pointing to storage

## Event envelope (current)

Published to NATS subject `repo.created`.

- `id` (outbox id)
- `type` (topic)
- `version`
- `occurredAt`
- `aggregate` (type/id)
- `data` (payload)

## How to test end-to-end

1) Start stack:
- `bash scripts/dev.sh --git-hosting-only`

2) Create repo in UI:
- Visit `/git-hosting/repos` and create a repo

3) Verify router endpoint:
- In repo details page, copy `git clone ...`

4) Clone:
- `git clone http://localhost:7104/git/<owner>/<name>.git`

## Next hardening steps

- Repo URLs like GitHub: `/<owner>/<name>.git` (mapping layer)
- Auth on data plane (read/write): bearer token from `auth-service`
- Storage sharding: shardKey -> node selection, replication
- Audit/logging + rate limiting
