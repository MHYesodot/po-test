# Unified Development Platform — Master Work Plan (Jira-style) (v5)

Status: DRAFT (planning + tracking; not implementation)

This document is platform-owned and intentionally lives under repo-root `docs/`.
It is a living execution system: backlog + roadmap + sprint planner + governance artifact + progress tracker.

### How to use this document

- Update task **Status** as work progresses. Do not “complete” tasks without verifying their DoD.
- Keep the kernel minimal: any kernel expansion requires an ADR and explicit review.
- Add links instead of duplicating truth: each epic has an **Existing Documentation** section.

---

## Table of Contents

- [A) Platform Map](#a-platform-map-1-page)
- [B) Epic Index](#b-epic-index-jira-style)
- [Sprint 0 — System Stabilization](#sprint-0--system-stabilization)
- [Platform Critical Path (Binding)](#platform-critical-path-binding)
- [Open Architectural Decisions](#open-architectural-decisions)
- [Progress Tracking Rules](#progress-tracking-rules)
- [C) Epic Decomposition](#c-epic-decomposition-high-resolution)
  - [KRN-001](#krn-001--kernel-spec-v1--governance)
  - [EVT-010](#evt-010--event-model-hybrid)
  - [AUTH-020](#auth-020--authorization-pdppep)
  - [DOC-040](#doc-040--docs-topology-migration)
  - [CI-050](#ci-050--ci-baseline-gates)
  - [OBS-060](#obs-060--observability--auditability)
  - [SEC-065](#sec-065--securitycompliance-baseline)
  - [INT-070](#int-070--external-integrations-strategy)
  - [GIT-080](#git-080--git-hosting-ga-slice-v0)
  - [WEB-090](#web-090--web-layer-productization)
  - [RT-100](#rt-100--realtime-maturity)
  - [Future layer epics](#future-layers-ide-110-dep-120-pkg-130-tsk-140-com-150-dgn-160-anl-170)
- [D) Critical Path & Sequencing](#d-critical-path--sequencing)
- [E) Governance Artifacts](#e-governance-artifacts)
- [F) README & DX Track](#f-readme--dx-track)
- [G) Risk Register](#g-risk-register)

---

## A) Platform Map (1 page)

### Architecture overview (text diagram)

External Systems / Developers
- GitHub / GitLab / Bitbucket
- Jira / Linear / Trello
- Slack / Teams / Email
- OAuth / SSO IdPs
- CI systems (GitHub Actions, GitLab CI, Jenkins)
- IDEs (VS Code, PyCharm) and local CLIs

Attach via Integrations + Layer Drivers
            │
            ▼
+-------------------------------------------------------------------+
|                         PLATFORM KERNEL (governed)                |
|  Identity • Authorization (PDP) • Events (Hybrid) • Audit/History  |
|  Truth Graph (deterministic) • Policy • Ontology • Contracts       |
+-------------------------------------------------------------------+
            │                         │
            │ kernel interfaces       │ centralized decisions
            ▼                         ▼
+-------------------------------------------------------------------+
|                           LAYERS (drivers)                        |
|  Existing:                                                        |
|   - Web (apps/web)                                                |
|   - Realtime (apps/realtime)                                      |
|   - Git-hosting (git-hosting/services/* + UI in web)              |
|  Future:                                                         |
|   - IDE layer (server-side engines + UI + extensions)             |
|   - Deploy/Environments layer                                     |
|   - Package/Registry layer                                        |
|   - Tasks/PM layer                                                |
|   - Meetings/Comms layer                                          |
|   - Documentation layer                                           |
|   - Design tools layer                                            |
|   - Analytics/Derived Knowledge layer                             |
+-------------------------------------------------------------------+
            │
            ▼
Infra/Storage (implementation details; not kernel)
- Postgres/Prisma (dominant state store; snapshots/projections)
- NATS JetStream (transport/fanout; not the only durable log by default)
- Neo4j (phased: derived-first; truth subset only under governance)
- Object storage (S3/MinIO)
- Observability stack (logs/metrics/traces)

### Layer list

Existing (in-repo)
- WEB: Next.js app + API routes + Git-hosting UI routes
- REALTIME: Websocket service
- GIT: Git-hosting control/data plane services

Future layers (planned)
- IDE, DEPLOY, PACKAGES, TASKS/PM, MEETINGS/COMMS, DOCS, DESIGN, ANALYTICS

### Cross-cutting tracks

- Kernel governance + ontology control
- Identity + principals
- Events (Hybrid) + envelope + outbox + replay
- Authorization (central PDP + distributed PEP)
- Truth Graph vs Derived Knowledge boundaries
- Docs topology + governance
- CI/CD gates + release discipline
- Observability + audit reconstruction
- External integrations strategy

### First principles summary (non-negotiables)

- Kernel stays minimal; layers attach via contracts.
- Events are immutable; state is derived via projections/snapshots under explicit rules.
- Truth graph is deterministic; derived knowledge must never drive authorization or identity.
- Authorization is centralized (PDP) and non-bypassable (PEPs everywhere).
- Platform docs are root-owned; master plans must not live under a single layer subtree.

---

## B) Epic Index (Jira-style)

Columns: Epic ID | Epic Name | Objective | Dependencies | Risk | First Shippable Output

| Epic ID | Epic Name | Objective | Dependencies | Risk | First Shippable Output |
|---|---|---|---|---|---|
| KRN-001 | Kernel Spec v1 + Governance | Signed laws: ontology, invariants, interfaces, governance | — | High | Kernel Spec v1 (docs) + conformance checklist |
| EVT-010 | Event Model (Hybrid) | Envelope v1 + outbox + idempotency + replay limits | KRN-001 | High | Event spec + fixtures + runbook outline |
| AUTH-020 | Authorization (PDP/PEP) | Formal permission model + PDP contract + PEP rules | KRN-001 | High | Auth spec + golden case suite definition |
| GPH-030 | Truth vs Derived Graph | Deterministic truth vs derived boundaries + pipelines | KRN-001, EVT-010 | High | Truth/derived spec + phased Neo4j posture |
| DOC-040 | Docs Topology Migration | Move platform docs to `/docs/*`; index legacy plans | KRN-001 | Med | `/docs` tree + migration plan + governance |
| CI-050 | CI Baseline Gates | Required build/test gates per layer + contract validation | KRN-001, DOC-040 | Med | CI plan (commands + required checks) |
| OBS-060 | Observability + Auditability | Correlation IDs + structured logs + audit constraints | EVT-010, AUTH-020 | Med | Observability spec + minimal runbooks |
| SEC-065 | Security/Compliance Baseline | Threat model v0 + retention + secrets + abuse controls | KRN-001, AUTH-020, EVT-010 | High | Security checklist + threat model v0 |
| INT-070 | External Integrations Strategy | Mapping external tools into kernel contracts safely | KRN-001, AUTH-020, EVT-010 | High | Integration taxonomy + first connector selection |
| GIT-080 | Git-hosting “GA slice v0” | Standalone git hosting slice hardened | AUTH-020, EVT-010, CI-050 | High | HTTPS clone/push + browse + RBAC smoke |
| WEB-090 | Web Layer Productization | Standalone + kernel-integrated boundaries + DX | AUTH-020, CI-050 | Med | Web contract + quickstart reliability spec |
| RT-100 | Realtime Maturity | Authenticated channels + failure semantics | AUTH-020, OBS-060 | Med | Realtime contract + SLO baseline |
| IDE-110 | IDE Layer (future) | Attachment model + security posture + first slice plan | KRN-001, AUTH-020, EVT-010 | High | IDE contract v0 + open decisions list |
| DEP-120 | Deploy/Environments (future) | Environments/releases/provenance as layer over kernel | KRN-001, EVT-010, AUTH-020 | High | Deploy plan + provenance rules |
| PKG-130 | Packages/Registries (future) | Packages as artifacts + provenance + policy | KRN-001, EVT-010, AUTH-020 | High | Package plan + registry integration strategy |
| TSK-140 | Tasks/PM (future) | Task artifact mapping + sync with Jira | KRN-001, INT-070 | Med | Task model plan + sync plan |
| COM-150 | Meetings/Comms (future) | Meetings/transcripts as artifacts; derived summaries | KRN-001, EVT-010, AUTH-020 | Med | Comms plan + privacy/consent baseline |
| DGN-160 | Design tools (future) | Design assets as artifacts; integrations strategy | KRN-001, INT-070 | Med | Design plan + provenance linking |
| ANL-170 | Analytics/Derived Knowledge (future) | Derived pipelines, versioning, invalidation | EVT-010, GPH-030 | Med | Derived knowledge governance + pipelines plan |

---

## Sprint 0 — System Stabilization

Objective: unblock kernel governance, fix docs topology, establish CI discipline, and sign initial invariants.

Sprint 0 selection (execute immediately):

- **KRN-001-T01** (P0, In Progress, Owner: Kernel WG) — Define kernel entities v1 (fields + invariants)
- **KRN-001-T01** (P0, Ready, Owner: Kernel WG) — Define kernel entities v1 (fields + invariants)
- **KRN-001-T03** (P0, Ready, Owner: Kernel WG) — Write Kernel Invariants (non-negotiable)
- **KRN-001-T05** (P0, Done, Owner: Kernel) — Kernel excludes list + boundary matrix
- **KRN-001-T06** (P0, In Progress, Owner: Platform Foundations) — “Conformance checklist” for layer PRs
- **EVT-010-T01** (P0, Done, Owner: Kernel WG) — Binding decision: Hybrid model
- **EVT-010-T02** (P0, Done, Owner: Kernel) — Event envelope v1 schema
- **AUTH-020-T01** (P0, Done, Owner: Kernel WG) — Permission function definition + glossary
- **AUTH-020-T05** (P0, Done, Owner: Kernel) — PDP API contract
- **DOC-040-T03** (P0, Done, Owner: Platform Foundations) — Governance rules (“docs are architecture”)
- **DOC-040-T05** (P0, Done, Owner: Platform Foundations) — Reference update checklist
- **CI-050-T01** (P0, Done, Owner: Platform Foundations) — Define required commands per package (build/typecheck/lint/test)
- **DOC-040-T04** (P0, Done, Owner: Platform) — Create indexes and navigation
- **CI-050-T10** (P0, Done, Owner: Platform) — Definition of Done enforcement via CI

Exit criteria:
- Kernel invariants and boundaries are written and reviewed.
- ADRs exist for ontology/event/auth models (draft is acceptable; must be review-ready).
- Docs governance rules are published at root-level.
- CI baseline commands are defined for every package.

---

## Platform Critical Path (Binding)

This section is governance: feature expansion must not proceed until these gates are satisfied.

### Epics that must complete before feature expansion

1) **KRN-001** — Kernel Spec v1 + Governance
2) **EVT-010** — Event Model (Hybrid)
3) **AUTH-020** — Authorization (PDP/PEP)
4) **DOC-040** — Docs Topology Migration (governance + indices; execution plan)
5) **CI-050** — CI Baseline Gates (defined and adopted)

### Gating tasks (must be done first)

- Kernel laws drafted and reviewed: **KRN-001-T01**, **KRN-001-T03**, **KRN-001-T05**
- Binding ADRs review-ready: **ADR-0001**, **ADR-0002**, **ADR-0003**
- Event envelope v1 defined: **EVT-010-T02**
- PDP contract defined: **AUTH-020-T05**
- Docs topology governance in place: **DOC-040-T03**, **DOC-040-T04**
- CI commands and required checks defined: **CI-050-T01**, **CI-050-T10**

### What must never be parallelized

- Kernel ontology changes must not be executed in parallel with layer feature work.
- Authorization model changes must not be implemented piecemeal across layers.
- Event envelope changes must not be made without versioning and migration rules.

---

## Open Architectural Decisions

Open decisions do not block planning. Each decision has a safe default and explicit blocking tasks.

Fields:
- **Decision ID**
- **Description**
- **Options**
- **Default (if unresolved)**
- **Owner**
- **Deadline**
- **Blocking Tasks**

### Decisions register

- **OAD-001** — Event log system of record
  - Description: Where is the durable authoritative event log stored?
  - Options: (A) Postgres append-only events, (B) NATS JetStream, (C) Dedicated log (Kafka/Redpanda)
  - Default: Postgres append-only events + outbox; JetStream as transport
  - Owner: Kernel
  - Deadline: 30 days
  - Blocking Tasks: EVT-010-T10, EVT-010-T06

- **OAD-002** — Policy storage model (RBAC/ABAC)
  - Description: What policy language/storage will the PDP evaluate?
  - Options: RBAC, ABAC, RBAC+ABAC hybrid
  - Default: Hybrid with deny precedence and explicit scopes
  - Owner: Kernel
  - Deadline: 30 days
  - Blocking Tasks: AUTH-020-T09, AUTH-020-T05

- **OAD-003** — Truth graph storage system
  - Description: Where does deterministic truth live long-term?
  - Options: Neo4j truth subset, relational truth, dual-write with strict reconciliation
  - Default: Relational truth first; Neo4j derived-first until promotion criteria met
  - Owner: Kernel
  - Deadline: 45 days
  - Blocking Tasks: GPH-030-T08 (future), WEB-090-T04

- **OAD-004** — First external integration connector
  - Description: Which connector is first to prove the integration model?
  - Options: Jira sync, GitHub mirror, Slack notifications
  - Default: Jira sync (task artifact mapping) OR GitHub mirror (repo mirror)
  - Owner: Platform
  - Deadline: 45 days
  - Blocking Tasks: INT-070-T05

- **OAD-005** — Monorepo tooling strategy
  - Description: Do we adopt workspaces/turbo/nx for orchestration?
  - Options: keep current npm scripts, npm workspaces, turborepo, nx
  - Default: Keep current until CI baseline is stable
  - Owner: Platform
  - Deadline: 60 days
  - Blocking Tasks: CI-050-T09

- **OAD-006** — Docs versioning strategy
  - Description: How are docs versioned across releases?
  - Options: main-only, release tags, docs site versioning
  - Default: main-only initially; tag major kernel spec versions
  - Owner: Kernel
  - Deadline: 60 days
  - Blocking Tasks: DOC-040-T07

---

## Progress Tracking Rules

This section defines how this document is operated.

### Status definitions

- **Backlog**: not ready to start; missing dependencies or unclear spec
- **Ready**: clear scope; dependencies met; can be started in a sprint
- **In Progress**: actively being executed
- **Blocked**: cannot proceed; blocker explicitly named and escalated
- **Done**: DoD satisfied and validation evidence recorded (links or notes)

### Who updates what

- Task owners update Status and add evidence links.
- Kernel owners update binding ADRs and invariants.

### Owner groups (initial)

- **Kernel WG**: owns kernel ontology/invariants/contracts/ADRs
- **Platform Foundations**: owns docs governance, CI gates, observability, security baselines
- **Layer teams**: own layer-first-shippable slices and conformance to kernel contracts

### DoD verification

- A task cannot move to Done without completing its DoD and listed Validation.
- Validation evidence must be added as a link (docs, CI run, smoke test output).

### Blocked escalation

- Blocked tasks must name a blocker and reference the decision/task causing it.
- If blocked for >7 days, escalate to an Open Decision entry (or create a new one).

### ADR linkage

- Any cross-cutting decision must link to an ADR in `docs/architecture/adrs/`.
- ADR IDs should be referenced in the relevant epic’s “Existing Documentation” section.

---

## C) Epic Decomposition (high resolution)

---

## C) Epic Decomposition (high resolution)

Conventions:
- **AC** = Acceptance Criteria
- **DoD** = Definition of Done
- **Validation** = tests/build/manual verification required
- **Owner** = Kernel | Platform | Layer

Task tracking fields (required for every task):
- Status: Backlog | Ready | In Progress | Blocked | Done
- Priority: P0 | P1 | P2
- Effort: S | M | L
- Owner: Kernel | Platform | Layer
- Dependencies: explicit task IDs

### KRN-001 — Kernel Spec v1 + Governance

#### Epic Status Dashboard
- % Complete: 0%
- Active Tasks: —
- Blocked Tasks: —
- Next Critical Task: KRN-001-T01
- Risk Level: High

#### Existing Documentation
- Kernel outline: [docs/kernel/kernel_spec_v1_outline.md](../kernel/kernel_spec_v1_outline.md)
- ADRs: [docs/architecture/adrs/](../architecture/adrs/)
- Root docs index: [docs/README.md](../README.md)

#### 1) Scope & boundaries
- Defines the kernel as a governed contract: entities, invariants, interfaces, change control.
- Produces signed documents and checklists.

#### 2) Assumptions
- Kernel entity set stays minimal: Principal, Organization, Workspace, Artifact, Policy, Event.

#### 3) Non-goals
- Implement kernel service code.
- Add new domain entities into kernel.

#### 4) Deliverables
- Kernel Spec v1 docs (versioned)
- Kernel invariants
- Kernel/layer boundary matrix
- PR conformance checklist
- Open decisions register

#### 5) Stories/Tasks

- **KRN-001-T01** — Define kernel entities v1 (fields + invariants)
  - Status: Done
  - Priority: P0
  - Effort: M
  - Owner: Kernel WG
  - AC: Each entity has immutable identifiers, lifecycle, forbidden mutations
  - DoD: Reviewed + approved; version tag `v1.0-draft`
  - Validation: Doc review checklist
  - Dependencies: None
  - Evidence: [docs/kernel/kernel_spec_v1_outline.md (Kernel Ontology)](../kernel/kernel_spec_v1_outline.md#3-kernel-ontology-entity-set)
  - Notes: Prevent repo/doc/task creep into kernel

- **KRN-001-T02** — Define kernel interfaces (contract list)
  - Status: Backlog
  - Priority: P0
  - Effort: M
  - Owner: Kernel
  - AC: Interfaces include PDP, Event Append, Audit Query, Artifact Registry
  - DoD: Interface list frozen for v1
  - Validation: Contract examples
  - Dependencies: KRN-001-T01

- **KRN-001-T03** — Write Kernel Invariants (non-negotiable)
  - Status: Done
  - Priority: P0
  - Effort: M
  - Owner: Kernel WG
  - AC: Includes non-bypass authZ, truth/derived separation, event immutability
  - DoD: Signed-off section
  - Validation: Review
  - Dependencies: KRN-001-T01
  - Evidence: [docs/kernel/kernel_spec_v1_outline.md (Kernel Invariants)](../kernel/kernel_spec_v1_outline.md#8-kernel-invariants-non-negotiable)

- **KRN-001-T04** — Governance rules (ADR + versioning + review gates)
  - Status: Backlog
  - Priority: P0
  - Effort: M
  - Owner: Platform
  - AC: Defines change control and versioning requirements
  - DoD: Governance doc approved
  - Validation: Review
  - Dependencies: KRN-001-T03

- **KRN-001-T05** — Kernel excludes list + boundary matrix
  - Status: Done
  - Priority: P0
  - Effort: M
  - Owner: Kernel
  - AC: Explicitly excludes repos/PRs/issues/deploys/tasks/etc.
  - DoD: Boundary matrix published
  - Validation: Review
  - Dependencies: KRN-001-T01
  - Evidence: [docs/kernel/kernel_spec_v1_outline.md (Boundary matrix)](../kernel/kernel_spec_v1_outline.md#22-kernel-excludes-list--boundary-matrix-binding)

- **KRN-001-T06** — “Conformance checklist” for layer PRs
  - Status: In Progress
  - Priority: P0
  - Effort: S
  - Owner: Platform Foundations
  - AC: Checklist includes authZ, events, docs topology compliance
  - DoD: Adopted as required review step
  - Validation: Review checklist applied to 3 sample changes
  - Dependencies: KRN-001-T02, KRN-001-T03
  - Evidence: [docs/kernel/kernel_spec_v1_outline.md (Conformance checklist)](../kernel/kernel_spec_v1_outline.md#92-conformance-checklist-for-layer-prs)

- **KRN-001-T07** — Open Decisions register
  - Status: Backlog
  - Priority: P1
  - Effort: S
  - Owner: Kernel
  - AC: Tracks kernel-impacting decisions with owners + due dates
  - DoD: At least 10 items recorded
  - Validation: Review
  - Dependencies: None

- **KRN-001-T08** — Define “First shippable kernel artifact” (spec-only vs service)
  - Status: Backlog
  - Priority: P1
  - Effort: S
  - Owner: Kernel
  - AC: Decision recorded with rationale + risks
  - DoD: ADR created and approved
  - Validation: Review
  - Dependencies: KRN-001-T07

- **KRN-001-T09** — Threat model framing for kernel boundaries
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Platform
  - AC: Trust boundaries enumerated (PEPs, integrations, event ingestion)
  - DoD: Included in Spec v1 appendix
  - Validation: Review
  - Dependencies: KRN-001-T03

- **KRN-001-T10** — Map current repo components to kernel/layers (as-is)
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Platform
  - AC: References current layers and services; identifies coupling hotspots
  - DoD: Published architecture map
  - Validation: Review
  - Dependencies: KRN-001-T05


### EVT-010 — Event Model (Hybrid)

#### Epic Status Dashboard
- % Complete: 0%
- Active Tasks: —
- Blocked Tasks: —
- Next Critical Task: EVT-010-T01
- Risk Level: High

#### Existing Documentation
- ADR-0002: [docs/architecture/adrs/ADR-0002-event-model-hybrid-envelope-v1.md](../architecture/adrs/ADR-0002-event-model-hybrid-envelope-v1.md)
- Kernel outline: [docs/kernel/kernel_spec_v1_outline.md](../kernel/kernel_spec_v1_outline.md)

#### 1) Scope & boundaries
- Choose Hybrid event model; define envelope v1; outbox standard; replay/retention limits.

#### 2) Assumptions
- Postgres remains dominant for state; NATS is transport/fanout by default.

#### 3) Non-goals
- Full event-sourcing everywhere.

#### 4) Deliverables
- ADR for Hybrid model
- Event envelope v1
- Outbox contract
- Replay/retention policy

#### 5) Stories/Tasks

- **EVT-010-T01** — Binding decision: Hybrid model
  - Status: Done
  - Priority: P0
  - Effort: S
  - Owner: Kernel WG
  - AC: Justifies hybrid vs full ES; states guarantees and limits
  - DoD: ADR approved
  - Validation: Review
  - Dependencies: KRN-001-T03
  - Evidence: [ADR-0002 (Decision)](../architecture/adrs/ADR-0002-event-model-hybrid-envelope-v1.md#decision)

- **EVT-010-T02** — Event envelope v1 schema
  - Status: Done
  - Priority: P0
  - Effort: M
  - Owner: Kernel
  - AC: Includes id, type, version, principal, workspace, timestamps, correlation/causation
  - DoD: Schema + examples published
  - Validation: JSON examples validated in CI (`kernel:event_envelope_examples`)
  - Dependencies: KRN-001-T01
  - Evidence: [docs/kernel/kernel_spec_v1_outline.md (Event envelope v1)](../kernel/kernel_spec_v1_outline.md#41-event-envelope-v1-required-fields)
  - Evidence: [ADR-0002 (Envelope v1)](../architecture/adrs/ADR-0002-event-model-hybrid-envelope-v1.md#event-envelope-v1-binding)
  - Evidence: [docs/kernel/event_envelope_v1_examples.json](../kernel/event_envelope_v1_examples.json)
  - Evidence: [scripts/event_envelope_validate.py](../../scripts/event_envelope_validate.py)

- **EVT-010-T03** — Idempotency + dedup strategy
  - Status: Backlog
  - Priority: P0
  - Effort: M
  - Owner: Kernel
  - AC: Defines idempotency_key, dedup windows, ordering constraints
  - DoD: Rules published
  - Validation: Scenario table
  - Dependencies: EVT-010-T02

- **EVT-010-T04** — Outbox pattern standard
  - Status: Backlog
  - Priority: P0
  - Effort: M
  - Owner: Platform
  - AC: DB transaction writes state+outbox; publisher retries with backoff
  - DoD: Standard documented
  - Validation: Failure mode checklist
  - Dependencies: EVT-010-T03

- **EVT-010-T05** — Snapshot/state derivation rules
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Kernel
  - AC: Defines what must be reconstructable and limits of replay
  - DoD: Included in spec
  - Validation: Review
  - Dependencies: EVT-010-T02

- **EVT-010-T06** — Retention & compliance expectations
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Platform
  - AC: Retention tiers; deletion/redaction policy; audit expectations
  - DoD: Baseline published
  - Validation: Review
  - Dependencies: SEC-065-T03

- **EVT-010-T07** — Consistency model across layers
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Kernel
  - AC: Strong consistency requirements called out (authZ), otherwise eventual
  - DoD: Matrix published
  - Validation: Review
  - Dependencies: AUTH-020-T01

- **EVT-010-T08** — Event taxonomy rules (kernel vs layer)
  - Status: Backlog
  - Priority: P1
  - Effort: S
  - Owner: Kernel
  - AC: Kernel event types are minimal; layers own domain events
  - DoD: Rules documented
  - Validation: Review
  - Dependencies: KRN-001-T05

- **EVT-010-T09** — Replay/backfill operational runbook requirements
  - Status: Backlog
  - Priority: P2
  - Effort: M
  - Owner: Platform
  - AC: Defines what must be stored/logged to replay and rebuild projections
  - DoD: Runbook outline in docs
  - Validation: Tabletop drill checklist
  - Dependencies: EVT-010-T02

- **EVT-010-T10** — Open Decision: event log system of record
  - Status: Backlog
  - Priority: P0
  - Effort: S
  - Owner: Kernel
  - AC: Choose Postgres vs JetStream vs other; include migration path
  - DoD: ADR created
  - Validation: Review
  - Dependencies: EVT-010-T01


### AUTH-020 — Authorization (PDP/PEP)

#### Epic Status Dashboard
- % Complete: 0%
- Active Tasks: —
- Blocked Tasks: —
- Next Critical Task: AUTH-020-T01
- Risk Level: High

#### Existing Documentation
- ADR-0003: [docs/architecture/adrs/ADR-0003-authorization-pdp-pep.md](../architecture/adrs/ADR-0003-authorization-pdp-pep.md)
- Git-hosting legacy plans index (working location during migration): [docs/layers/git-hosting/legacy_plans_index.md](../layers/git-hosting/legacy_plans_index.md)

#### 1) Scope & boundaries
- Formalize permissions. Central PDP contract. Distributed PEP enforcement points.

#### 2) Assumptions
- Deny precedence. No bypass. Decisions must be testable.

#### 3) Non-goals
- Full UI policy editor.

#### 4) Deliverables
- ADR for authZ model
- Permission function spec
- PDP API contract
- Golden-case test suite definition

#### 5) Stories/Tasks

- **AUTH-020-T01** — Permission function definition + glossary
  - Status: Done
  - Priority: P0
  - Effort: M
  - Owner: Kernel WG
  - AC: Permission = Principal × Action × Resource × Context × Scope
  - DoD: Spec section approved
  - Validation: Example cases
  - Dependencies: KRN-001-T01
  - Evidence: [docs/kernel/kernel_spec_v1_outline.md (Permission function)](../kernel/kernel_spec_v1_outline.md#51-permission-function)
  - Evidence: [docs/kernel/kernel_spec_v1_outline.md (Glossary)](../kernel/kernel_spec_v1_outline.md#101-glossary)

- **AUTH-020-T02** — Action taxonomy v1 (kernel-level)
  - Status: Backlog
  - Priority: P0
  - Effort: S
  - Owner: Kernel
  - AC: Small canonical set + mapping rules for layers
  - DoD: Approved list
  - Validation: Mapping examples
  - Dependencies: AUTH-020-T01

- **AUTH-020-T03** — Scope hierarchy and inheritance rules
  - Status: Backlog
  - Priority: P0
  - Effort: M
  - Owner: Kernel
  - AC: org → workspace → artifact; override semantics defined
  - DoD: Approved rules
  - Validation: Truth table
  - Dependencies: AUTH-020-T01

- **AUTH-020-T04** — Conflict resolution and deny precedence
  - Status: Backlog
  - Priority: P0
  - Effort: M
  - Owner: Kernel
  - AC: Deterministic evaluation order; explicit deny wins
  - DoD: Included in invariants
  - Validation: Case suite
  - Dependencies: AUTH-020-T03

- **AUTH-020-T05** — PDP API contract
  - Status: Done
  - Priority: P0
  - Effort: M
  - Owner: Kernel
  - AC: Inputs include principal, action, resource, context, correlation_id
  - DoD: Contract + examples published
  - Validation: Contract test plan
  - Dependencies: EVT-010-T02
  - Evidence: [docs/kernel/kernel_spec_v1_outline.md (PDP API contract)](../kernel/kernel_spec_v1_outline.md#57-pdp-api-contract-v1)
  - Evidence: [ADR-0003 (Decision)](../architecture/adrs/ADR-0003-authorization-pdp-pep.md#decision)

- **AUTH-020-T06** — PEP standard (HTTP + jobs)
  - Status: Done
  - Priority: P1
  - Effort: M
  - Owner: Platform
  - AC: Standard middleware/enforcement points; no bypass guidelines
  - DoD: Checklist published
  - Validation: Review
  - Dependencies: AUTH-020-T05
  - Evidence: [docs/kernel/pep_standard_v0.md](../kernel/pep_standard_v0.md)
  - Evidence: [kernel PEP helper](../../kernel/src/authz/pepV1.ts)
  - Evidence: [Browse PEP usage](../../git-hosting/services/browse/src/routes/browse.ts)
  - Evidence: [Storage PEP usage](../../git-hosting/services/storage/src/routes/git-http.ts)

- **AUTH-020-T07** — Golden-case authorization test suite definition
  - Status: Done
  - Priority: P1
  - Effort: M
  - Owner: Platform
  - AC: Must-pass cases for common actions across layers
  - DoD: Fixtures defined; CI integration step exists
  - Validation: CI job runs the suite
  - Dependencies: AUTH-020-T01, AUTH-020-T05, CI-050-T01
  - Evidence: [docs/kernel/auth_golden_cases_v0.md](../kernel/auth_golden_cases_v0.md)
  - Evidence: [git-hosting/scripts/auth-golden-cases.mjs](../../git-hosting/scripts/auth-golden-cases.mjs)
  - Evidence: [GitLab CI baseline pipeline](../../.gitlab-ci.yml)

- **AUTH-020-T08** — Auditability for auth decisions
  - Status: Backlog
  - Priority: P1
  - Effort: S
  - Owner: Platform
  - AC: Log schema includes principal, action, resource, policy ids, outcome
  - DoD: Standard published
  - Validation: Review
  - Dependencies: OBS-060-T01

- **AUTH-020-T09** — Open Decision: RBAC/ABAC/hybrid policy model
  - Status: Backlog
  - Priority: P0
  - Effort: S
  - Owner: Kernel
  - AC: Decide and document migration path
  - DoD: ADR created
  - Validation: Review
  - Dependencies: AUTH-020-T01

- **AUTH-020-T10** — “No bypass” PR review gate definition
  - Status: Done
  - Priority: P1
  - Effort: S
  - Owner: Platform
  - AC: Enforced by checklist and CI where possible
  - DoD: Included in conformance checklist
  - Validation: Review
  - Dependencies: KRN-001-T06
  - Evidence: [Conformance checklist](../kernel/kernel_spec_v1_outline.md#92-conformance-checklist-for-layer-prs)
  - Evidence: [No-bypass CI check script](../../scripts/no_bypass_check.mjs)
  - Evidence: [GitLab CI repo hygiene job](../../.gitlab-ci.yml)


### DOC-040 — Docs Topology Migration

#### Epic Status Dashboard
- % Complete: 0%
- Active Tasks: —
- Blocked Tasks: —
- Next Critical Task: DOC-040-T03
- Risk Level: Medium

#### Existing Documentation
- Root docs home: [docs/README.md](../README.md)
- Migration plan: [docs/architecture/docs_topology_migration_plan.md](../architecture/docs_topology_migration_plan.md)
- Legacy plans index: [docs/layers/git-hosting/legacy_plans_index.md](../layers/git-hosting/legacy_plans_index.md)

#### 1) Scope & boundaries
- Ensure platform docs live at repo root `/docs/*`.
- Preserve legacy docs in current locations until explicit migration execution.

#### 2) Assumptions
- Current layer execution plans exist in the git-hosting legacy docs; do not lose them.

#### 3) Non-goals
- Mass rewrite of all documents.

#### 4) Deliverables
- Final `/docs` tree
- Migration plan + reference update checklist
- Governance rules for future docs

#### 5) Stories/Tasks

- **DOC-040-T01** — Approve final docs tree
  - Status: Backlog
  - Priority: P0
  - Effort: S
  - Owner: Platform
  - AC: Includes `/docs/kernel`, `/docs/architecture`, `/docs/layers/*`, `/docs/runbooks`
  - DoD: Tree approved
  - Validation: Review
  - Dependencies: KRN-001-T04

- **DOC-040-T02** — Inventory legacy docs (git-hosting)
  - Status: In Progress
  - Priority: P1
  - Effort: M
  - Owner: Platform
  - AC: Each legacy doc mapped to new location
  - DoD: Inventory table completed
  - Validation: Review
  - Dependencies: DOC-040-T01
  - Evidence: [docs/architecture/docs_topology_migration_plan.md (Seed inventory mapping table)](../architecture/docs_topology_migration_plan.md#seed-inventory-git-hosting-legacy--mapping-table-doc-040-t02)

- **DOC-040-T03** — Governance rules (“docs are architecture”)
  - Status: Done
  - Priority: P0
  - Effort: S
  - Owner: Platform Foundations
  - AC: Master plans never under a layer subtree; doc classes defined
  - DoD: Governance doc approved
  - Validation: Review
  - Dependencies: DOC-040-T01
  - Evidence: [docs/architecture/docs_governance.md](../architecture/docs_governance.md)

- **DOC-040-T04** — Create indexes and navigation
  - Status: Done
  - Priority: P0
  - Effort: S
  - Owner: Platform
  - AC: Root docs README links to master plan, kernel outline, ADRs
  - DoD: Navigation passes “find it fast” check
  - Validation: Manual navigation test
  - Dependencies: DOC-040-T01
  - Evidence: [docs/README.md](../README.md)
  - Evidence: [docs/kernel/README.md](../kernel/README.md)
  - Evidence: [docs/architecture/README.md](../architecture/README.md)
  - Evidence: [docs/roadmap/README.md](../roadmap/README.md)
  - Evidence: [docs/layers/README.md](../layers/README.md)
  - Evidence: [docs/runbooks/README.md](../runbooks/README.md)

- **DOC-040-T05** — Reference update checklist
  - Status: Done
  - Priority: P0
  - Effort: M
  - Owner: Platform Foundations
  - AC: Lists all inbound links to legacy docs and the update approach
  - DoD: Checklist ready
  - Validation: Link check plan
  - Dependencies: DOC-040-T02
  - Evidence: [docs/architecture/docs_topology_migration_plan.md (Reference update checklist)](../architecture/docs_topology_migration_plan.md#step-4a--reference-update-checklist-doc-040-t05)

- **DOC-040-T06** — Migration execution plan (no moves yet)
  - Status: Ready
  - Priority: P1
  - Effort: M
  - Owner: Platform
  - AC: Steps, order, rollback strategy defined
  - DoD: Plan approved
  - Validation: Review
  - Dependencies: DOC-040-T05
  - Evidence: [docs/architecture/docs_topology_migration_plan.md (Migration PR Checklist)](../architecture/docs_topology_migration_plan.md#migration-pr-checklist-doc-040-t06)

- **DOC-040-T07** — Open Decision: docs versioning strategy
  - Status: Backlog
  - Priority: P1
  - Effort: S
  - Owner: Kernel
  - AC: Decide docs-as-code versioning policy
  - DoD: ADR created
  - Validation: Review
  - Dependencies: KRN-001-T04

- **DOC-040-T08** — Legacy preservation policy
  - Status: Backlog
  - Priority: P1
  - Effort: S
  - Owner: Platform
  - AC: Legacy docs remain intact until migration PR explicitly executed
  - DoD: Policy documented
  - Validation: Review
  - Dependencies: DOC-040-T06


### CI-050 — CI Baseline Gates

#### Epic Status Dashboard
- % Complete: 0%
- Active Tasks: —
- Blocked Tasks: —
- Next Critical Task: CI-050-T01
- Risk Level: Medium

#### Existing Documentation
- Git-hosting legacy plans index (layer CI details): [docs/layers/git-hosting/legacy_plans_index.md](../layers/git-hosting/legacy_plans_index.md)
- Root README dev flow: [README.md](../../README.md)

Scope: Define required CI gates and conformance checks for each layer.

Tasks (10)

- **CI-050-T01** — Define required commands per package (build/typecheck/lint/test)
  - Status: Done
  - Priority: P0
  - Effort: M
  - Owner: Platform Foundations
  - Dependencies: DOC-040-T03
  - Evidence: [docs/roadmap/ci_baseline_gates.md](ci_baseline_gates.md)
  - Evidence: [GitLab CI baseline pipeline](../../.gitlab-ci.yml)

- **CI-050-T02** — Define “smoke” checks (health endpoints + minimal flows)
  - Status: Done
  - Priority: P0
  - Effort: M
  - Owner: Platform
  - Dependencies: CI-050-T01
  - Evidence: [scripts/ci-smoke-web-prod.sh](../../scripts/ci-smoke-web-prod.sh)
  - Evidence: [scripts/ci-smoke-dev-stack.sh](../../scripts/ci-smoke-dev-stack.sh)
  - Evidence: [docker-compose.ci-smoke.yml](../../docker-compose.ci-smoke.yml)
  - Evidence: [scripts/ci-smoke-git-hosting.sh](../../scripts/ci-smoke-git-hosting.sh)
  - Evidence: [docker-compose.git-hosting.ci-smoke.yml](../../docker-compose.git-hosting.ci-smoke.yml)
  - Evidence: [GitLab CI baseline pipeline](../../.gitlab-ci.yml)

- **CI-050-T03** — Define event envelope validation step in CI
  - Status: Done
  - Priority: P1
  - Effort: S
  - Owner: Platform
  - Dependencies: EVT-010-T02
  - Evidence: [scripts/event_envelope_validate.py](../../scripts/event_envelope_validate.py)
  - Evidence: [GitLab CI baseline pipeline](../../.gitlab-ci.yml)

- **CI-050-T04** — Define auth golden-case suite integration step
  - Status: Done
  - Priority: P1
  - Effort: S
  - Owner: Platform
  - Dependencies: AUTH-020-T07
  - Evidence: [docs/kernel/auth_golden_cases_v0.md](../kernel/auth_golden_cases_v0.md)
  - Evidence: [git-hosting/scripts/auth-golden-cases.mjs](../../git-hosting/scripts/auth-golden-cases.mjs)
  - Evidence: [GitLab CI baseline pipeline](../../.gitlab-ci.yml)

- **CI-050-T05** — Define docs/link check step (ensures docs reliability)
  - Status: Done
  - Priority: P1
  - Effort: S
  - Owner: Platform
  - Dependencies: DOC-040-T04
  - Evidence: [scripts/docs_link_scan.sh](../../scripts/docs_link_scan.sh)
  - Evidence: [GitLab CI baseline pipeline](../../.gitlab-ci.yml)

- **CI-050-T06** — Define release discipline gates (migrations, rollback notes)
  - Status: Backlog
  - Priority: P2
  - Effort: M
  - Owner: Platform
  - Dependencies: CI-050-T01

- **CI-050-T07** — Define secrets handling in CI (no plaintext)
  - Status: In Progress
  - Priority: P1
  - Effort: M
  - Owner: Platform
  - Dependencies: SEC-065-T02
  - Evidence: [Root .gitignore (.env ignored)](../../.gitignore)
  - Evidence: [GitLab CI secrets gate](../../.gitlab-ci.yml)

- **CI-050-T08** — Define dependency hygiene checks (no hidden coupling)
  - Status: In Progress
  - Priority: P2
  - Effort: M
  - Owner: Platform
  - Dependencies: KRN-001-T06
  - Evidence: [Root .gitignore](../../.gitignore)
  - Evidence: [GitLab CI hygiene gate](../../.gitlab-ci.yml)

- **CI-050-T09** — Open Decision: monorepo tooling (npm workspaces/turbo/nx)
  - Status: Backlog
  - Priority: P2
  - Effort: S
  - Owner: Platform
  - Dependencies: CI-050-T01

- **CI-050-T10** — Document “Definition of Done” enforcement via CI
  - Status: Done
  - Priority: P0
  - Effort: S
  - Owner: Platform
  - Dependencies: KRN-001-T06, CI-050-T01
  - Evidence: [docs/roadmap/ci_baseline_gates.md (DoD enforcement)](ci_baseline_gates.md#6-definition-of-done-dod-enforcement-via-ci)
  - Evidence: [docs/runbooks/gitlab_branch_protection_required_checks.md](../runbooks/gitlab_branch_protection_required_checks.md)
  - Evidence: GitLab branch protection + pipeline-required merge enabled (manual setting, 2026-02-08)

For each CI task:
- AC: Gate is explicitly defined and reproducible
- DoD: Gate documented + adopted as required check
- Validation: Run locally + in CI
- Dependencies: KRN-001 conformance checklist + DOC-040 topology


### OBS-060 — Observability + Auditability

#### Epic Status Dashboard
- % Complete: 0%
- Active Tasks: —
- Blocked Tasks: —
- Next Critical Task: OBS-060-T01
- Risk Level: Medium

#### Existing Documentation
- Git-hosting legacy plans index (audit/logging items): [docs/layers/git-hosting/legacy_plans_index.md](../layers/git-hosting/legacy_plans_index.md)

Tasks (10)

- **OBS-060-T01** — Structured log schema standard
  - Status: Done
  - Priority: P0
  - Effort: M
  - Owner: Platform
  - Dependencies: None
  - Evidence: [docs/architecture/observability_structured_logging_standard_v0.md](../architecture/observability_structured_logging_standard_v0.md)

- **OBS-060-T02** — Correlation id propagation standard (HTTP + jobs + WS)
  - Status: Done
  - Priority: P0
  - Effort: M
  - Owner: Platform
  - Dependencies: OBS-060-T01
  - Evidence: [docs/architecture/observability_correlation_id_standard_v0.md](../architecture/observability_correlation_id_standard_v0.md)
  - Evidence: Edge header propagation: [apps/web/src/middleware.ts](../../apps/web/src/middleware.ts)

- **OBS-060-T03** — Minimal metrics set (requests/errors/latency)
  - Status: Done
  - Priority: P1
  - Effort: M
  - Owner: Platform
  - Dependencies: OBS-060-T01
  - Evidence: [docs/architecture/observability_metrics_baseline_v0.md](../architecture/observability_metrics_baseline_v0.md)
  - Evidence: Realtime emits duration + status in JSON logs: [apps/realtime/src/server.ts](../../apps/realtime/src/server.ts)

- **OBS-060-T04** — Trace posture decision (Open Decision)
  - Status: Backlog
  - Priority: P2
  - Effort: S
  - Owner: Platform
  - Dependencies: OBS-060-T02

- **OBS-060-T05** — Audit reconstruction limits policy
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Kernel
  - Dependencies: EVT-010-T06

- **OBS-060-T06** — Replay/backfill runbook requirements
  - Status: Backlog
  - Priority: P2
  - Effort: M
  - Owner: Platform
  - Dependencies: EVT-010-T09

- **OBS-060-T07** — Incident runbook template
  - Status: Backlog
  - Priority: P1
  - Effort: S
  - Owner: Platform
  - Dependencies: DOC-040-T01

- **OBS-060-T08** — Tabletop drill plan (auth outage, event backlog, graph corruption)
  - Status: Backlog
  - Priority: P2
  - Effort: S
  - Owner: Platform
  - Dependencies: OBS-060-T07

- **OBS-060-T09** — SLO baseline per service
  - Status: Backlog
  - Priority: P1
  - Effort: S
  - Owner: Platform
  - Dependencies: OBS-060-T03

- **OBS-060-T10** — Log retention + privacy baseline
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Platform
  - Dependencies: SEC-065-T03


### SEC-065 — Security/Compliance Baseline

#### Epic Status Dashboard
- % Complete: 0%
- Active Tasks: —
- Blocked Tasks: —
- Next Critical Task: SEC-065-T01
- Risk Level: High

#### Existing Documentation
- Deployment notes: [DEPLOY.md](../../DEPLOY.md)
- Git-hosting legacy plans index (compliance/admin ticket pack): [docs/layers/git-hosting/legacy_plans_index.md](../layers/git-hosting/legacy_plans_index.md)

Tasks (10)

- **SEC-065-T01** — Threat model v0 (kernel + layers)
  - Status: Backlog
  - Priority: P0
  - Effort: L
  - Owner: Platform
  - Dependencies: KRN-001-T03

- **SEC-065-T02** — Secrets policy (rotation, storage, CI handling)
  - Status: Backlog
  - Priority: P0
  - Effort: M
  - Owner: Platform
  - Dependencies: SEC-065-T01

- **SEC-065-T03** — Retention policy baseline (events, logs, derived)
  - Status: Backlog
  - Priority: P0
  - Effort: M
  - Owner: Platform
  - Dependencies: SEC-065-T01, EVT-010-T02

- **SEC-065-T04** — Integration principal model (least privilege)
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Kernel
  - Dependencies: AUTH-020-T01

- **SEC-065-T05** — Abuse controls baseline (rate limits, quotas)
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Platform
  - Dependencies: SEC-065-T01

- **SEC-065-T06** — Audit log integrity requirements
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Kernel
  - Dependencies: OBS-060-T01

- **SEC-065-T07** — Dependency vulnerability management plan
  - Status: Backlog
  - Priority: P2
  - Effort: M
  - Owner: Platform
  - Dependencies: CI-050-T01

- **SEC-065-T08** — Data classification policy (PII boundaries)
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Platform
  - Dependencies: SEC-065-T01

- **SEC-065-T09** — Open Decision: compliance targets (SOC2, ISO) scope
  - Status: Backlog
  - Priority: P2
  - Effort: S
  - Owner: Platform
  - Dependencies: SEC-065-T01

- **SEC-065-T10** — Security DoD checklist per epic
  - Status: Backlog
  - Priority: P0
  - Effort: S
  - Owner: Platform
  - Dependencies: KRN-001-T06, SEC-065-T01


### INT-070 — External Integrations Strategy

#### Epic Status Dashboard
- % Complete: 0%
- Active Tasks: —
- Blocked Tasks: —
- Next Critical Task: INT-070-T01
- Risk Level: High

#### Existing Documentation
- Git-hosting legacy plans index (integrations ticket pack): [docs/layers/git-hosting/legacy_plans_index.md](../layers/git-hosting/legacy_plans_index.md)

Tasks (10)

- **INT-070-T01** — Integration taxonomy (import/sync/mirror/bridge)
  - Status: Backlog
  - Priority: P0
  - Effort: M
  - Owner: Platform
  - Dependencies: KRN-001-T02

- **INT-070-T02** — Identity linking rules (external → kernel principal)
  - Status: Backlog
  - Priority: P0
  - Effort: M
  - Owner: Kernel
  - Dependencies: KRN-001-T01

- **INT-070-T03** — Webhook/event ingestion rules (dedup/idempotency)
  - Status: Backlog
  - Priority: P0
  - Effort: M
  - Owner: Platform
  - Dependencies: EVT-010-T03

- **INT-070-T04** — Permissions boundary for connectors (no escalation)
  - Status: Backlog
  - Priority: P0
  - Effort: M
  - Owner: Kernel
  - Dependencies: AUTH-020-T01

- **INT-070-T05** — Choose first connector (Open Decision)
  - Status: Backlog
  - Priority: P1
  - Effort: S
  - Owner: Platform
  - Dependencies: INT-070-T01

- **INT-070-T06** — Connector lifecycle (install/revoke/rotate)
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Platform
  - Dependencies: SEC-065-T02

- **INT-070-T07** — Conflict resolution policy (two-way sync) (Open Decision)
  - Status: Backlog
  - Priority: P2
  - Effort: M
  - Owner: Kernel
  - Dependencies: EVT-010-T07

- **INT-070-T08** — Audit events for integration actions
  - Status: Backlog
  - Priority: P1
  - Effort: S
  - Owner: Platform
  - Dependencies: EVT-010-T02

- **INT-070-T09** — Failure modes for integrations (retries/outages)
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Platform
  - Dependencies: OBS-060-T07

- **INT-070-T10** — Backfill/reconciliation strategy
  - Status: Backlog
  - Priority: P2
  - Effort: M
  - Owner: Platform
  - Dependencies: EVT-010-T09


### GIT-080 — Git-hosting “GA slice v0”

#### Epic Status Dashboard
- % Complete: 0%
- Active Tasks: —
- Blocked Tasks: —
- Next Critical Task: GIT-080-T01
- Risk Level: High

#### Existing Documentation
- Git-hosting overview: [git-hosting/README.md](../../git-hosting/README.md)
- Git-hosting legacy plans index (execution tracker + ticket pack): [docs/layers/git-hosting/legacy_plans_index.md](../layers/git-hosting/legacy_plans_index.md)

Tasks (10)

- **GIT-080-T01** — Define GA slice v0: HTTPS clone/push + browse + RBAC smoke
  - Status: Backlog
  - Priority: P0
  - Effort: S
  - Owner: Layer
  - Dependencies: AUTH-020-T05, EVT-010-T02

- **GIT-080-T02** — Map git-hosting resources to kernel Artifact model (contract)
  - Status: Backlog
  - Priority: P0
  - Effort: M
  - Owner: Layer
  - Dependencies: KRN-001-T01

- **GIT-080-T03** — Enforce PDP checks at all service boundaries (PEP checklist)
  - Status: Backlog
  - Priority: P0
  - Effort: M
  - Owner: Layer
  - Dependencies: AUTH-020-T06

- **GIT-080-T04** — Define git-hosting event catalog (repo lifecycle)
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Layer
  - Dependencies: EVT-010-T02

- **GIT-080-T05** — Outbox/retry semantics for repo provisioning
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Layer
  - Dependencies: EVT-010-T04

- **GIT-080-T06** — Failure modes matrix (ordering, duplication, partial outage)
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Layer
  - Dependencies: OBS-060-T07

- **GIT-080-T07** — Operational runbooks (Cloudflare rules, smoke tests)
  - Status: Backlog
  - Priority: P2
  - Effort: S
  - Owner: Layer
  - Dependencies: DOC-040-T01

- **GIT-080-T08** — CI gates for git-hosting slice
  - Status: Backlog
  - Priority: P0
  - Effort: M
  - Owner: Layer
  - Dependencies: CI-050-T01, CI-050-T02

- **GIT-080-T09** — Open Decision: SSH timeline vs HTTPS-first
  - Status: Backlog
  - Priority: P2
  - Effort: S
  - Owner: Layer
  - Dependencies: GIT-080-T01

- **GIT-080-T10** — “First shippable” acceptance checklist
  - Status: Backlog
  - Priority: P0
  - Effort: S
  - Owner: Layer
  - Dependencies: GIT-080-T01, CI-050-T02


### WEB-090 — Web Layer Productization

#### Epic Status Dashboard
- % Complete: 0%
- Active Tasks: —
- Blocked Tasks: —
- Next Critical Task: WEB-090-T01
- Risk Level: Medium

#### Existing Documentation
- Root gateway README: [README.md](../../README.md)
- Web README: [apps/web/README.md](../../apps/web/README.md)

Tasks (10)

- **WEB-090-T01** — Define web standalone contract (kernel dependencies)
  - Status: Backlog
  - Priority: P0
  - Effort: M
  - Owner: Layer
  - Dependencies: KRN-001-T02

- **WEB-090-T02** — Auth boundary plan (NextAuth today vs kernel identity future)
  - Status: Backlog
  - Priority: P0
  - Effort: M
  - Owner: Layer
  - Dependencies: AUTH-020-T01

- **WEB-090-T03** — Event emission plan for web domain events
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Layer
  - Dependencies: EVT-010-T02

- **WEB-090-T04** — Neo4j classification (derived-first) and promotion criteria
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Platform
  - Dependencies: KRN-001-T03

- **WEB-090-T05** — README/DX alignment plan (root vs layer)
  - Status: Backlog
  - Priority: P1
  - Effort: S
  - Owner: Platform
  - Dependencies: DOC-040-T05

- **WEB-090-T06** — Dev vs prod env matrix
  - Status: Backlog
  - Priority: P0
  - Effort: S
  - Owner: Platform
  - Dependencies: SEC-065-T02

- **WEB-090-T07** — Release discipline plan (migrations/rollback)
  - Status: Backlog
  - Priority: P2
  - Effort: M
  - Owner: Platform
  - Dependencies: CI-050-T06

- **WEB-090-T08** — CI gates for web
  - Status: Backlog
  - Priority: P0
  - Effort: M
  - Owner: Layer
  - Dependencies: CI-050-T01, CI-050-T02

- **WEB-090-T09** — Open Decision: multi-tenant org/workspace UX
  - Status: Backlog
  - Priority: P2
  - Effort: M
  - Owner: Kernel
  - Dependencies: KRN-001-T01

- **WEB-090-T10** — “First shippable” acceptance checklist
  - Status: Backlog
  - Priority: P0
  - Effort: S
  - Owner: Layer
  - Dependencies: WEB-090-T01, CI-050-T02


### RT-100 — Realtime Maturity

#### Epic Status Dashboard
- % Complete: 0%
- Active Tasks: —
- Blocked Tasks: —
- Next Critical Task: RT-100-T01
- Risk Level: Medium

#### Existing Documentation
- Root gateway README: [README.md](../../README.md)
- Realtime source: [apps/realtime/src/server.ts](../../apps/realtime/src/server.ts)

Tasks (10)

- **RT-100-T01** — Realtime contract (envelope + auth handshake)
  - Status: Backlog
  - Priority: P0
  - Effort: M
  - Owner: Layer
  - Dependencies: EVT-010-T02, AUTH-020-T05

- **RT-100-T02** — Backpressure/rate limiting behavior
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Layer
  - Dependencies: RT-100-T01

- **RT-100-T03** — Ordering/dup semantics definition
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Layer
  - Dependencies: EVT-010-T03

- **RT-100-T04** — Correlation id propagation for WS messages
  - Status: Backlog
  - Priority: P0
  - Effort: S
  - Owner: Platform
  - Dependencies: OBS-060-T02

- **RT-100-T05** — Abuse controls (flood/connection limits)
  - Status: Backlog
  - Priority: P1
  - Effort: M
  - Owner: Layer
  - Dependencies: SEC-065-T05

- **RT-100-T06** — SLO baseline definition
  - Status: Backlog
  - Priority: P1
  - Effort: S
  - Owner: Platform
  - Dependencies: OBS-060-T09

- **RT-100-T07** — CI gates + smoke checks
  - Status: Backlog
  - Priority: P0
  - Effort: M
  - Owner: Layer
  - Dependencies: CI-050-T01, CI-050-T02

- **RT-100-T08** — Deployment topology options
  - Status: Backlog
  - Priority: P2
  - Effort: M
  - Owner: Platform
  - Dependencies: None
  - Notes: Informed by future DEP-120 decisions.

- **RT-100-T09** — Open Decision: persistence of realtime messages
  - Status: Backlog
  - Priority: P2
  - Effort: S
  - Owner: Kernel
  - Dependencies: EVT-010-T05

- **RT-100-T10** — “First shippable” acceptance checklist
  - Status: Backlog
  - Priority: P0
  - Effort: S
  - Owner: Layer
  - Dependencies: RT-100-T01, CI-050-T02


### Future layers (IDE-110, DEP-120, PKG-130, TSK-140, COM-150, DGN-160, ANL-170)

#### Epic Status Dashboard
- % Complete: 0%
- Active Tasks: —
- Blocked Tasks: —
- Next Critical Task: Define each future epic’s GA slice v0
- Risk Level: Medium

#### Existing Documentation
- Docs topology migration plan (how future layers are documented): [docs/architecture/docs_topology_migration_plan.md](../architecture/docs_topology_migration_plan.md)

For each future layer epic:
- Scope: attachment model as driver over kernel contracts
- Minimum first shippable output: contract v0 + open decisions + security posture
- Task set: 8–12 items covering artifact mapping, event taxonomy, auth scopes, integration points, and failure modes.

---

## D) Critical Path & Sequencing

This is operational sequencing guidance. It complements (and does not override) the binding gates in [Platform Critical Path (Binding)](#platform-critical-path-binding).

### Dependency graph (text)

KRN-001
-→ (binding ADRs) EVT-010
-→ (binding ADRs) AUTH-020
-→ DOC-040

EVT-010 + AUTH-020
-→ OBS-060
-→ SEC-065
-→ INT-070

DOC-040 + KRN-001
-→ CI-050

CI-050 + (EVT-010/AUTH-020)
-→ GIT-080, WEB-090, RT-100 hardening tracks

### Critical path (must be done first)

1) KRN-001 (kernel laws + boundaries)
2) ADRs: ontology + events + authorization
3) EVT-010 envelope/outbox/idempotency
4) AUTH-020 PDP/PEP + golden tests plan
5) DOC-040 docs topology governance
6) CI-050 baseline gates

### Suggested 90-day plan (kernel-spec-first)

Days 1–14
- KRN-001 drafted and reviewed; Open Decisions register reviewed

Days 15–30
- ADRs review-ready: Kernel Ontology v1; Hybrid Event Model; PDP/PEP Authorization

Days 31–50
- EVT-010 and AUTH-020 specs completed; golden-case suites defined

Days 51–70
- DOC-040 migration plan finalized; CI-050 gates defined

Days 71–90
- First shippable outputs defined per existing layer (GIT/Web/Realtime) aligned to kernel laws


---

## E) Governance Artifacts

- Kernel Spec v1 outline: [docs/kernel/kernel_spec_v1_outline.md](../kernel/kernel_spec_v1_outline.md)
- Binding ADRs index: [docs/architecture/adrs/README.md](../architecture/adrs/README.md)
  - ADR-0001 Kernel ontology v1
  - ADR-0002 Event model (Hybrid) + envelope v1
  - ADR-0003 Authorization model (PDP/PEP)
- Docs topology migration plan: [docs/architecture/docs_topology_migration_plan.md](../architecture/docs_topology_migration_plan.md)

---

## F) README & DX Track

See `docs/roadmap/readme_reliability_audit.md` for the score table and “Guaranteed Working Quickstart” spec.

Recently completed (DX quickstart reliability):

- Align web dev Postgres defaults on `localhost:5433`.
  - Evidence: [apps/web/.env.example](../../apps/web/.env.example)
- Stabilize realtime startup in `docker compose` by avoiding container-side `npm install` and ensuring deps are installed host-side in `scripts/dev.sh`.
  - Evidence: [docker-compose.yml](../../docker-compose.yml), [scripts/dev.sh](../../scripts/dev.sh)

- Fix Next.js dev runtime instability caused by missing `vendor-chunks/*` server modules (observed with Neo4j driver).
  - Evidence: [apps/web/next.config.ts](../../apps/web/next.config.ts)

- Make web TypeScript config production-only by excluding `.next/*` generated artifacts.
  - Evidence: [apps/web/tsconfig.json](../../apps/web/tsconfig.json)

---

## G) Risk Register

See `docs/roadmap/readme_reliability_audit.md` (DX risks) and `docs/kernel/kernel_spec_v1_outline.md` (kernel invariants and drift risks).

Platform-level risk themes:
- Ontology drift, kernel expansion, auth bypass, truth/derived contamination, replay gaps, hidden coupling, docs drift.
