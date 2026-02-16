# Git-hosting Layer Docs

This folder is the git-hosting layer’s documentation area.

## Internal trust headers

Some git-hosting endpoints support an "internal actor" mode via `x-internal-user-id`.

The trust model and enforcement rules for internal actor headers are defined by the kernel PEP standard:

- PEP standard: [docs/kernel/pep_standard_v0.md](../../kernel/pep_standard_v0.md)

## Internal-only control plane endpoints

`gh-metadata` is treated as an internal control plane service.

Details (including required headers) are enforced by platform gates and should not be duplicated here:

- Static gate: `scripts/metadata_internal_key_check.mjs`
- Boundary rule (no-bypass + internal header trust): [docs/kernel/pep_standard_v0.md](../../kernel/pep_standard_v0.md)

Further reading:

- Authorization model: [docs/architecture/adrs/ADR-0003-authorization-pdp-pep.md](../../architecture/adrs/ADR-0003-authorization-pdp-pep.md)
- Storage service notes: [git-hosting/services/storage/README.md](../../../git-hosting/services/storage/README.md)

During migration, the authoritative legacy plans remain indexed here:

- Legacy plans index: [docs/layers/git-hosting/legacy_plans_index.md](legacy_plans_index.md)

Related platform docs:

- Root docs entry: [docs/README.md](../../README.md)
- Docs topology migration plan: [docs/architecture/docs_topology_migration_plan.md](../../architecture/docs_topology_migration_plan.md)
