# ADR-0003: Authorization Model — Central PDP + Distributed PEP

Status: DRAFT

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
