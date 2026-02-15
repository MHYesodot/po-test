# Git-hosting Layer Docs

This folder is the git-hosting layer’s documentation area.

## Internal trust headers

Some git-hosting endpoints support an "internal actor" mode via `x-internal-user-id`.

For safety, `x-internal-user-id` must be treated as untrusted unless the *same request* includes `x-internal-api-key` matching the receiving service's `INTERNAL_API_KEY`.

## Internal-only control plane endpoints

`gh-metadata` is treated as an internal control plane service.

- All non-health endpoints (e.g. `/repos`, `/repos/:id`, `/events`) require `x-internal-api-key`.
- Any service calling `gh-metadata` must include `x-internal-api-key` and must have `INTERNAL_API_KEY` configured.

Further reading:

- Authorization model: [docs/architecture/adrs/ADR-0003-authorization-pdp-pep.md](../../architecture/adrs/ADR-0003-authorization-pdp-pep.md)
- Storage service notes: [git-hosting/services/storage/README.md](../../../git-hosting/services/storage/README.md)

During migration, the authoritative legacy plans remain indexed here:

- Legacy plans index: [docs/layers/git-hosting/legacy_plans_index.md](legacy_plans_index.md)

Related platform docs:

- Root docs entry: [docs/README.md](../../README.md)
- Docs topology migration plan: [docs/architecture/docs_topology_migration_plan.md](../../architecture/docs_topology_migration_plan.md)
