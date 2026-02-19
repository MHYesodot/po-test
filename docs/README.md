# Platform Documentation (Root)

This `docs/` tree is **platform-owned** documentation. It is intentionally **not** tied to any single layer.

## Start here

- Master plan (Jira-style): [docs/roadmap/master_work_plan_v5.md](roadmap/master_work_plan_v5.md)
- Kernel Spec v1 (outline): [docs/kernel/kernel_spec_v1_outline.md](kernel/kernel_spec_v1_outline.md)
- ADRs (binding decisions): [docs/architecture/adrs/](architecture/adrs/)
- Docs topology migration plan: [docs/architecture/docs_topology_migration_plan.md](architecture/docs_topology_migration_plan.md)
- Docs governance (binding rules): [docs/architecture/docs_governance.md](architecture/docs_governance.md)
- README reliability audit: [docs/roadmap/readme_reliability_audit.md](roadmap/readme_reliability_audit.md)
- CI baseline gates: [docs/roadmap/ci_baseline_gates.md](roadmap/ci_baseline_gates.md)
- Web ↔ systems boundary: [docs/architecture/web_system_boundary_standard_v0.md](architecture/web_system_boundary_standard_v0.md)

## Structure

- `docs/kernel/` — kernel laws (ontology, invariants, interfaces) ([index](kernel/README.md))
- `docs/architecture/` — cross-cutting architecture and ADRs ([index](architecture/README.md))
- `docs/roadmap/` — execution plans, milestones, sequencing ([index](roadmap/README.md))
- `docs/runbooks/` — operational runbooks (platform-owned) ([index](runbooks/README.md))
- `docs/layers/*/` — layer-specific docs (owned by the layer team) ([index](layers/README.md))

## Legacy / existing plans (not lost)

The repo already contains substantial planning and execution docs under the git-hosting layer.
These are **kept intact** for now and indexed here:

- Git-hosting legacy index: [docs/layers/git-hosting/legacy_plans_index.md](layers/git-hosting/legacy_plans_index.md)

Migration of those docs into this root-level topology is planned but deliberately handled as a separate, explicit step (to avoid breaking links and to preserve history).
