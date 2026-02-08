# ADR-0002: Event Model — Hybrid + Envelope v1

Status: DRAFT

## Context
The system requires real audit/history guarantees. The platform must decide between full event sourcing and hybrid approaches.

## Decision
Adopt a Hybrid model:
- Events are immutable and append-only for audit + integration.
- State/projections exist for product reads.
- Snapshots/checkpoints are permitted under explicit rules.

Define Event Envelope v1 as a required contract for all platform events.

## Consequences
- Requires idempotency and dedup rules.
- Requires outbox standard for reliable publish.
- Requires replay/backfill runbook and limits.

## Alternatives considered
- Full event sourcing everywhere (rejected for initial operational complexity and current repo posture).

## Notes
Envelope v1 fields must include correlation/causation and principal/workspace scope.
