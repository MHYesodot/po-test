# Docs Governance (Platform-Owned)

Status: DRAFT

This document defines the binding governance rules for documentation in this repository.
Docs are treated as architecture: they are versioned, reviewable, and must remain navigable.

Binding enforcement workflow for agents (human or automated):
- Governance runbook: [docs/governance/agent_runbook.md](../governance/agent_runbook.md)

---

## 1) Goals

- Keep platform-wide architecture and execution plans at repo root `docs/`.
- Prevent “truth fragmentation” (multiple conflicting plans/specs).
- Ensure docs are discoverable, link-stable, and reviewable.

## 2) Doc classes (what goes where)

- `docs/kernel/`
  - Kernel ontology, invariants, and contracts.
  - Must remain minimal. Any expansion requires an ADR.

- `docs/architecture/`
  - Cross-cutting design docs.
  - `docs/architecture/adrs/` contains binding decisions.

- `docs/roadmap/`
  - Master execution plans (Jira-style), sequencing, progress rules.

- `docs/runbooks/`
  - Operational runbooks and “how to operate the system”.

- `docs/layers/<layer>/`
  - Layer-owned docs (implementation details, layer-specific runbooks).

## 3) Binding rules

- Platform master plans MUST live under `docs/roadmap/`.
- Kernel specs and kernel-impacting requirements MUST live under `docs/kernel/`.
- ADRs are the only place to record binding decisions; other docs link to ADRs.
- Do not duplicate “authoritative truth”. Prefer links to the current source.
- Legacy layer docs may remain in place until an explicit migration PR is executed.

- Agents (human or automated) must follow the phase-gated workflow and non-negotiables in:
  - [docs/governance/agent_runbook.md](../governance/agent_runbook.md)

## 4) Review gates

- Any change to kernel ontology/invariants/contracts requires:
  - an ADR update or a new ADR
  - review by Kernel WG

- Any change to progress rules or critical path requires Platform Foundations review.

## 5) Link stability rules

- Prefer relative links.
- Do not break links in legacy docs; create indices and forward links during migration.
- When migrating docs: keep an index/redirect note at the old location.

## 6) Required indexes

- Root entrypoint: `docs/README.md`
- ADR index: `docs/architecture/adrs/README.md`
- Legacy index per layer: `docs/layers/<layer>/legacy_plans_index.md`

## 7) Change log discipline

- Large docs changes should include a short “What changed / Why” section in the PR description.
- If a decision changes, update the ADR and reference the diff from dependent docs.

---

## References

- Master plan: [docs/roadmap/master_work_plan_v5.md](../roadmap/master_work_plan_v5.md)
- Docs topology migration plan: [docs/architecture/docs_topology_migration_plan.md](docs_topology_migration_plan.md)
- Governance runbook: [docs/governance/agent_runbook.md](../governance/agent_runbook.md)
