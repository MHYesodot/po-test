# ADR-0001: Kernel Ontology v1

Status: DRAFT (review-ready)
Date: 2026-02-08
Owners: Kernel WG
Reviewers: TBD
Deciders/Signoff: TBD

## Context
The platform requires a minimal, stable kernel ontology that layers attach to. Kernel growth is the primary long-term risk.

## Decision
Adopt Kernel Ontology v1 with a minimal entity set:
- Principal
- Organization
- Workspace
- Artifact (generic, typed)
- Policy
- Event

Kernel explicitly excludes domain entities such as repo/PR/issue/task/deploy/meeting.

## Consequences
- Layers must map their domain entities into Artifact types and layer-owned semantics.
- Any kernel entity additions require a new ADR and versioning/migration strategy.

## Alternatives considered
- Expanding kernel to include repo/task/deploy entities (rejected: kernel bloat risk).

## Notes
This ADR must be paired with:
- Kernel invariants document
- Kernel/layer boundary matrix

## Related
- Kernel spec (entity set + invariants): [docs/kernel/kernel_spec_v1_outline.md](../../kernel/kernel_spec_v1_outline.md#3-kernel-ontology-entity-set)
- Platform plan: [docs/roadmap/master_work_plan_v5.md (KRN-001)](../../roadmap/master_work_plan_v5.md#krn-001--kernel-spec-v1--governance)
