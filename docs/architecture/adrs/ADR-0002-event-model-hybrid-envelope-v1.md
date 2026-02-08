# ADR-0002: Event Model — Hybrid + Envelope v1

Status: DRAFT (review-ready)
Date: 2026-02-08
Owners: Kernel WG
Reviewers: TBD
Deciders/Signoff: TBD

## Context
The platform requires durable audit/history guarantees and a reliable integration surface between layers.

We must choose a baseline event posture that:
- Preserves an immutable fact log suitable for audit and backfills.
- Avoids forcing full event-sourcing for every product read path.
- Supports operationally safe replay, idempotency, and controlled evolution.

## Decision
### Hybrid model (binding)
Adopt a Hybrid model:
- Events are immutable and append-only for audit + integration.
- State/projections exist for product reads.
- Snapshots/checkpoints are permitted under explicit rules.

### Event envelope v1 (binding)
Define Event Envelope v1 as a required contract for platform events.

#### Required fields (v1)
- `event_id`: immutable unique id
- `type`: namespaced event type (examples: `kernel.policy.updated`, `git.repo.created`)
- `version`: envelope version (integer)
- `occurred_at`, `recorded_at`
- `principal_id`
- `org_id`, `workspace_id`
- `artifact_ref`: `{ type, id }` where `type` is layer-defined and `id` is globally unique
- `correlation_id`, `causation_id`
- `payload`: schema-versioned `{ schema, data }`
- `metadata`: strict allowlist (producer, source, tracing, etc)

#### Versioning & compatibility rules
- Envelope changes MUST be additive within a major version.
- Any breaking change requires bumping `version` and publishing migration/compat rules.
- Consumers MUST ignore unknown fields.
- Producers MUST NOT repurpose existing fields.

#### Kernel vs layer ownership
- Kernel-owned event types are the minimal set needed for audit/authorization/governance.
- Layers own their domain events; kernel enforces envelope + scope/audit requirements.

## Consequences
- Requires idempotency/dedup rules.
- Requires an outbox standard for reliable publish.
- Requires replay/backfill runbook and explicit limits (retention, rebuild windows).

## Alternatives considered
- Full event sourcing everywhere (rejected for initial operational complexity and current repo posture).

## Related
- Kernel spec (binding section): [docs/kernel/kernel_spec_v1_outline.md](../../kernel/kernel_spec_v1_outline.md#4-event-model-decision-binding)
- Platform plan: [docs/roadmap/master_work_plan_v5.md (EVT-010)](../../roadmap/master_work_plan_v5.md#evt-010--event-model-hybrid)

## Notes
Envelope v1 fields must include correlation/causation and principal/workspace scope.
