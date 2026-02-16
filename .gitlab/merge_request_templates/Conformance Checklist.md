# Conformance Checklist (Kernel + Platform)

Use this template for any PR/MR that changes a layer, touches kernel-adjacent code, or modifies platform docs.

## Summary

- What changed:
- Why:
- Risk:
- Rollback:

## Checklist

### Contracts

- [ ] Does this change introduce/modify a kernel contract? If yes: link an ADR under `docs/architecture/adrs/`.
- [ ] Are contract versions handled explicitly (no silent breaking changes)?

### Authorization

- [ ] Is there a PDP decision for privileged actions?
- [ ] Is bypass impossible (PEP exists at the boundary; no direct DB writes past the boundary)?

### Events

- [ ] Are kernel-relevant mutations emitting events using envelope v1?
- [ ] Is idempotency considered (retries, dedup keys, at-least-once delivery)?

### Truth vs Derived

- [ ] Does derived knowledge influence authorization or identity? (must be **no**)

### Docs

- [ ] Are docs links stable and correct (especially `docs/README.md` indexes)?
- [ ] Is the change documented in the right doc class (kernel vs layer vs runbook)?

### Evidence

- [ ] Link evidence: CI pipeline run and/or local command output.
- [ ] Link the spec/ADR section(s) this implements or updates.
