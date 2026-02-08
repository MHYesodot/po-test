# ADR-0003: Authorization Model — Central PDP + Distributed PEP

Status: DRAFT (review-ready)
Date: 2026-02-08
Owners: Kernel WG
Reviewers: TBD
Deciders/Signoff: TBD

## Context
Authorization correctness must be provable and non-bypassable across many layers and services.

## Decision
Adopt:
- Central Policy Decision Point (PDP)
- Distributed Policy Enforcement Points (PEP) in every layer boundary (HTTP, jobs, workers)

Rules:
- Deny precedence
- Deterministic evaluation order
- Decisions are auditable (log policy ids + correlation ids)

## Consequences
- Layers cannot implement “local auth shortcuts”.
- Requires golden-case authorization test suite.

## Alternatives considered
- Decentralized authorization logic (rejected: bypass risk and untestable correctness).

## Related
- Kernel spec (permission function + evaluation rules): [docs/kernel/kernel_spec_v1_outline.md](../../kernel/kernel_spec_v1_outline.md#5-authorization-model-binding)
- Platform plan: [docs/roadmap/master_work_plan_v5.md (AUTH-020)](../../roadmap/master_work_plan_v5.md#auth-020--authorization-pdppep)
