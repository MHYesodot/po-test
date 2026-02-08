# ADR-0001: Kernel Ontology v1

Status: DRAFT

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
