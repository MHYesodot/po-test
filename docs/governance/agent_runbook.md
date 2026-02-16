# Agent Runbook (Governance / Kernel-First)

This document is binding for any automated or human agent making changes in this repository.

## Purpose

- Prevent silent contract drift across layers (web, realtime, git-hosting, kernel).
- Keep “docs-as-law” enforceable (not aspirational).
- Ensure work is phase-gated: inventory → drift → extraction plan → refactor plan → implementation.

## Non-Negotiables (Hard Rules)

1. **No silent contract changes.**
   - If a change modifies a contract (auth, envelopes, headers, observability fields, routing semantics), it requires an ADR and a docs update in the same PR.
2. **Docs are authoritative.**
   - Platform-wide standards live under `/docs/**` and must not be re-authored elsewhere.
3. **Stop conditions are real.**
   - Do not proceed to later phases until earlier phase outputs exist as committed artifacts.
4. **Prefer enforceability over convenience.**
   - If a policy can be checked automatically, add/extend a gate script.
5. **Boundary security model is explicit.**
   - Internal headers are not trusted unless the internal API key is proven.
6. **Progress must be explicit and continuously updated.**
   - For any non-trivial task (multi-step changes, migrations, new gates), maintain a short step list and update statuses as work proceeds.
   - Do not batch work silently; record when a step is started and when it is completed.

## Canonical Sources (Docs-as-Law)

- Kernel
  - `/docs/kernel/kernel_spec_v1_outline.md`
  - `/docs/kernel/pep_standard_v0.md`
  - `/docs/kernel/auth_golden_cases_v0.md`
  - `/docs/kernel/event_envelope_v1_examples.json`
- Observability
  - `/docs/architecture/observability_correlation_id_standard_v0.md`
  - `/docs/architecture/observability_structured_logging_standard_v0.md`
  - `/docs/architecture/observability_metrics_baseline_v0.md`
- Governance / Topology
  - `/docs/architecture/docs_governance.md`
  - `/docs/architecture/docs_topology_migration_plan.md`
- ADRs (binding decisions)
  - `/docs/architecture/adrs/ADR-0001-kernel-ontology-v1.md`
  - `/docs/architecture/adrs/ADR-0002-event-model-hybrid-envelope-v1.md`
  - `/docs/architecture/adrs/ADR-0003-authorization-pdp-pep.md`

## Standard Workflow (Phase-Gated)

### Phase 0 — Baseline Lock

**Goal:** Identify the current authoritative contracts and invariants.

**Outputs (must be written):**
- A “Baseline Lock Summary” (≤1 page) in the audit report.
- An “Existing Contracts List” with file paths to the authoritative docs.

**Stop condition:** Both outputs exist and are reviewed for completeness.

### Phase 1 — Reality Inventory (Per Layer)

**Goal:** Describe what the code actually does, with file-path evidence.

**Outputs (must be written):**
- Domain inventory table (responsibilities, entrypoints, data stores, external deps).
- Policy duplication index (where code re-implements kernel policy).

**Stop condition:** Inventory + duplication index exist and cite exact code locations.

### Phase 2 — Script Rationalization

**Goal:** Inventory all scripts and define a single canonical control plane.

**Outputs (must be written):**
- Script inventory table.
- A rationalization plan (which scripts remain canonical, which become shims).

**Stop condition:** Plan names a single canonical entrypoint per capability (dev, status, stop, CI smokes).

### Phase 3 — Drift Vectors

**Goal:** Enumerate concrete ways contracts can drift.

**Outputs (must be written):**
- Drift vector list with: “contract”, “observed behavior”, “risk”, “evidence”.

**Stop condition:** Drift list is specific enough to drive extraction targets.

### Phase 4 — Extraction Targets

**Goal:** Identify what to extract into kernel/shared libraries and what remains layer-local.

**Outputs (must be written):**
- A target list with: owner, new module/package, API sketch, and required gates.

**Stop condition:** Each target has an enforcement strategy (tests or scripts).

### Phase 5 — Refactor Plan

**Goal:** Define minimal, staged refactor steps.

**Outputs (must be written):**
- A step-by-step plan with rollback points and explicit “no contract change” constraints.

**Stop condition:** Plan is executable and avoids big-bang changes.

### Phase 6 — Docs Hardening Plan

**Goal:** Ensure docs topology and authority remain consistent.

**Outputs (must be written):**
- A docs update plan that removes/avoids duplicated “truth” and creates clear references.

**Stop condition:** Plan aligns with `/docs/architecture/docs_topology_migration_plan.md`.

### Phase 7 — Governance Artifacts

**Goal:** Produce or update the governance constitution.

**Outputs (must be written):**
- This file (`/docs/governance/agent_runbook.md`) updated as needed.

**Stop condition:** Governance rules cover any new class of drift introduced by the work.

## Contract Evolution (How to Change Rules)

If you believe an existing contract is wrong or incomplete:

1. Write an ADR describing:
   - Current contract
   - Proposed contract
   - Compatibility and migration plan
   - Enforcement updates (tests/gates)
2. Update the authoritative docs under `/docs/**`.
3. Update gates (CI scripts) so violations fail fast.

## CI / Gate Expectations

Minimum expectations when touching boundaries (auth, headers, routing, events, logs):

- Update or extend existing scripts under `/scripts/**` (preferred) or add a new one.
- Avoid “best effort” security checks; make bypass attempts explicit and failing.

Existing examples of enforceable gates:

- `/scripts/no_bypass_check.mjs`
- `/scripts/metadata_internal_key_check.mjs`

## Definition of Done (for governance work)

- Inventory and drift are written artifacts, not tribal knowledge.
- Any contract change is paired with an ADR + doc update + gate.
- No duplicated source-of-truth is introduced.
