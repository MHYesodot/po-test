# Unified Development Platform — Master Work Plan (Jira-style) (v5)

Status: DRAFT (planning artifact; not implementation)

This document is platform-owned and intentionally lives at repo root under `docs/`.
It defines the master navigation plan: Epics → Capabilities → Stories/Tasks, with dependencies, acceptance criteria, DoD, validation, and governance.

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

## C) Epic Decomposition (high resolution)

Conventions:
- **AC** = Acceptance Criteria
- **DoD** = Definition of Done
- **Validation** = tests/build/manual verification required
- **Owner** = kernel | platform | layer

### KRN-001 — Kernel Spec v1 + Governance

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
  - AC: Each entity has immutable identifiers, lifecycle, forbidden mutations
  - DoD: Reviewed + approved; version tag `v1.0-draft`
  - Validation: Doc review checklist
  - Dependencies: —
  - Owner: kernel
  - Notes: Prevent repo/doc/task creep into kernel

- **KRN-001-T02** — Define kernel interfaces (contract list)
  - AC: Interfaces include PDP, Event Append, Audit Query, Artifact Registry
  - DoD: Interface list frozen for v1
  - Validation: Contract examples
  - Dependencies: T01
  - Owner: kernel

- **KRN-001-T03** — Write Kernel Invariants (non-negotiable)
  - AC: Includes non-bypass authZ, truth/derived separation, event immutability
  - DoD: Signed-off section
  - Validation: Review
  - Dependencies: T01
  - Owner: kernel

- **KRN-001-T04** — Governance rules (ADR + versioning + review gates)
  - AC: Defines change control and versioning requirements
  - DoD: Governance doc approved
  - Validation: Review
  - Dependencies: T03
  - Owner: platform

- **KRN-001-T05** — Kernel excludes list + boundary matrix
  - AC: Explicitly excludes repos/PRs/issues/deploys/tasks/etc.
  - DoD: Boundary matrix published
  - Validation: Review
  - Dependencies: T01
  - Owner: kernel

- **KRN-001-T06** — “Conformance checklist” for layer PRs
  - AC: Checklist includes authZ, events, docs topology compliance
  - DoD: Adopted as required review step
  - Validation: Review checklist applied to 3 sample changes
  - Dependencies: T02, T03
  - Owner: platform

- **KRN-001-T07** — Open Decisions register
  - AC: Tracks kernel-impacting decisions with owners + due dates
  - DoD: At least 10 items recorded
  - Validation: Review
  - Dependencies: —
  - Owner: kernel

- **KRN-001-T08** — Define “First shippable kernel artifact” (spec-only vs service)
  - AC: Decision recorded with rationale + risks
  - DoD: ADR created and approved
  - Validation: Review
  - Dependencies: T07
  - Owner: kernel

- **KRN-001-T09** — Threat model framing for kernel boundaries
  - AC: Trust boundaries enumerated (PEPs, integrations, event ingestion)
  - DoD: Included in Spec v1 appendix
  - Validation: Review
  - Dependencies: T03
  - Owner: platform

- **KRN-001-T10** — Map current repo components to kernel/layers (as-is)
  - AC: References current layers and services; identifies coupling hotspots
  - DoD: Published architecture map
  - Validation: Review
  - Dependencies: T05
  - Owner: platform


### EVT-010 — Event Model (Hybrid)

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
  - AC: Justifies hybrid vs full ES; states guarantees and limits
  - DoD: ADR approved
  - Validation: Review
  - Dependencies: KRN-001-T03
  - Owner: kernel

- **EVT-010-T02** — Event envelope v1 schema
  - AC: Includes id, type, version, principal, workspace, timestamps, correlation/causation
  - DoD: Schema + examples published
  - Validation: JSON examples validated
  - Dependencies: KRN-001-T01
  - Owner: kernel

- **EVT-010-T03** — Idempotency + dedup strategy
  - AC: Defines idempotency_key, dedup windows, ordering constraints
  - DoD: Rules published
  - Validation: Scenario table
  - Dependencies: T02
  - Owner: kernel

- **EVT-010-T04** — Outbox pattern standard
  - AC: DB transaction writes state+outbox; publisher retries with backoff
  - DoD: Standard documented
  - Validation: Failure mode checklist
  - Dependencies: T03
  - Owner: platform

- **EVT-010-T05** — Snapshot/state derivation rules
  - AC: Defines what must be reconstructable and limits of replay
  - DoD: Included in spec
  - Validation: Review
  - Dependencies: T02
  - Owner: kernel

- **EVT-010-T06** — Retention & compliance expectations
  - AC: Retention tiers; deletion/redaction policy; audit expectations
  - DoD: Baseline published
  - Validation: Review
  - Dependencies: SEC-065-T03
  - Owner: platform

- **EVT-010-T07** — Consistency model across layers
  - AC: Strong consistency requirements called out (authZ), otherwise eventual
  - DoD: Matrix published
  - Validation: Review
  - Dependencies: AUTH-020-T01
  - Owner: kernel

- **EVT-010-T08** — Event taxonomy rules (kernel vs layer)
  - AC: Kernel event types are minimal; layers own domain events
  - DoD: Rules documented
  - Validation: Review
  - Dependencies: KRN-001-T05
  - Owner: kernel

- **EVT-010-T09** — Replay/backfill operational runbook requirements
  - AC: Defines what must be stored/logged to replay and rebuild projections
  - DoD: Runbook outline in docs
  - Validation: Tabletop drill checklist
  - Dependencies: OBS-060-T06
  - Owner: platform

- **EVT-010-T10** — Open Decision: event log system of record
  - AC: Choose Postgres vs JetStream vs other; include migration path
  - DoD: ADR created
  - Validation: Review
  - Dependencies: T01
  - Owner: kernel


### AUTH-020 — Authorization (PDP/PEP)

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
  - AC: Permission = Principal × Action × Resource × Context × Scope
  - DoD: Spec section approved
  - Validation: Example cases
  - Dependencies: KRN-001-T01
  - Owner: kernel

- **AUTH-020-T02** — Action taxonomy v1 (kernel-level)
  - AC: Small canonical set + mapping rules for layers
  - DoD: Approved list
  - Validation: Mapping examples
  - Dependencies: T01
  - Owner: kernel

- **AUTH-020-T03** — Scope hierarchy and inheritance rules
  - AC: org → workspace → artifact; override semantics defined
  - DoD: Approved rules
  - Validation: Truth table
  - Dependencies: T01
  - Owner: kernel

- **AUTH-020-T04** — Conflict resolution and deny precedence
  - AC: Deterministic evaluation order; explicit deny wins
  - DoD: Included in invariants
  - Validation: Case suite
  - Dependencies: T03
  - Owner: kernel

- **AUTH-020-T05** — PDP API contract
  - AC: Inputs include principal, action, resource, context, correlation_id
  - DoD: Contract + examples published
  - Validation: Contract test plan
  - Dependencies: EVT-010-T02
  - Owner: kernel

- **AUTH-020-T06** — PEP standard (HTTP + jobs)
  - AC: Standard middleware/enforcement points; no bypass guidelines
  - DoD: Checklist published
  - Validation: Review
  - Dependencies: T05
  - Owner: platform

- **AUTH-020-T07** — Golden-case authorization test suite definition
  - AC: Must-pass cases for common actions across layers
  - DoD: Fixtures defined; CI integration plan
  - Validation: Review
  - Dependencies: CI-050-T04
  - Owner: platform

- **AUTH-020-T08** — Auditability for auth decisions
  - AC: Log schema includes principal, action, resource, policy ids, outcome
  - DoD: Standard published
  - Validation: Review
  - Dependencies: OBS-060-T01
  - Owner: platform

- **AUTH-020-T09** — Open Decision: RBAC/ABAC/hybrid policy model
  - AC: Decide and document migration path
  - DoD: ADR created
  - Validation: Review
  - Dependencies: T01
  - Owner: kernel

- **AUTH-020-T10** — “No bypass” PR review gate definition
  - AC: Enforced by checklist and CI where possible
  - DoD: Included in conformance checklist
  - Validation: Review
  - Dependencies: KRN-001-T06
  - Owner: platform


### DOC-040 — Docs Topology Migration

#### 1) Scope & boundaries
- Ensure platform docs live at repo root `/docs/*`.
- Preserve legacy docs in current locations until explicit migration execution.

#### 2) Assumptions
- Current plans exist under `git-hosting/docs/*` and must not be lost.

#### 3) Non-goals
- Mass rewrite of all documents.

#### 4) Deliverables
- Final `/docs` tree
- Migration plan + reference update checklist
- Governance rules for future docs

#### 5) Stories/Tasks

- **DOC-040-T01** — Approve final docs tree
  - AC: Includes `/docs/kernel`, `/docs/architecture`, `/docs/layers/*`, `/docs/runbooks`
  - DoD: Tree approved
  - Validation: Review
  - Dependencies: KRN-001-T04
  - Owner: platform

- **DOC-040-T02** — Inventory legacy docs (git-hosting)
  - AC: Each legacy doc mapped to new location
  - DoD: Inventory table completed
  - Validation: Review
  - Dependencies: T01
  - Owner: platform

- **DOC-040-T03** — Governance rules (“docs are architecture”)
  - AC: Master plans never under a layer subtree; doc classes defined
  - DoD: Governance doc approved
  - Validation: Review
  - Dependencies: T01
  - Owner: platform

- **DOC-040-T04** — Create indexes and navigation
  - AC: Root docs README links to master plan, kernel outline, ADRs
  - DoD: Navigation passes “find it fast” check
  - Validation: Manual navigation test
  - Dependencies: T01
  - Owner: platform

- **DOC-040-T05** — Reference update checklist
  - AC: Lists all inbound links to legacy docs and the update approach
  - DoD: Checklist ready
  - Validation: Link check plan
  - Dependencies: T02
  - Owner: platform

- **DOC-040-T06** — Migration execution plan (no moves yet)
  - AC: Steps, order, rollback strategy defined
  - DoD: Plan approved
  - Validation: Review
  - Dependencies: T05
  - Owner: platform

- **DOC-040-T07** — Open Decision: docs versioning strategy
  - AC: Decide docs-as-code versioning policy
  - DoD: ADR created
  - Validation: Review
  - Dependencies: KRN-001-T04
  - Owner: kernel

- **DOC-040-T08** — Legacy preservation policy
  - AC: Legacy docs remain intact until migration PR explicitly executed
  - DoD: Policy documented
  - Validation: Review
  - Dependencies: T06
  - Owner: platform


### CI-050 — CI Baseline Gates

Scope: Define required CI gates and conformance checks for each layer.

Tasks (10)
- **CI-050-T01** Define required commands per package (build/typecheck/lint/test)
- **CI-050-T02** Define “smoke” checks (health endpoints + minimal flows)
- **CI-050-T03** Define event envelope validation step in CI
- **CI-050-T04** Define auth golden-case suite integration step
- **CI-050-T05** Define docs/link check step (ensures docs reliability)
- **CI-050-T06** Define release discipline gates (migrations, rollback notes)
- **CI-050-T07** Define secrets handling in CI (no plaintext)
- **CI-050-T08** Define dependency hygiene checks (no hidden coupling)
- **CI-050-T09** Open Decision: monorepo tooling (npm workspaces/turbo/nx)
- **CI-050-T10** Document “Definition of Done” enforcement via CI

For each CI task:
- AC: Gate is explicitly defined and reproducible
- DoD: Gate documented + adopted as required check
- Validation: Run locally + in CI
- Dependencies: KRN-001 conformance checklist + DOC-040 topology


### OBS-060 — Observability + Auditability

Tasks (10)
- **OBS-060-T01** Structured log schema standard
- **OBS-060-T02** Correlation id propagation standard (HTTP + jobs + WS)
- **OBS-060-T03** Minimal metrics set (requests/errors/latency)
- **OBS-060-T04** Trace posture decision (Open Decision)
- **OBS-060-T05** Audit reconstruction limits policy
- **OBS-060-T06** Replay/backfill runbook requirements
- **OBS-060-T07** Incident runbook template
- **OBS-060-T08** Tabletop drill plan (auth outage, event backlog, graph corruption)
- **OBS-060-T09** SLO baseline per service
- **OBS-060-T10** Log retention + privacy baseline


### SEC-065 — Security/Compliance Baseline

Tasks (10)
- **SEC-065-T01** Threat model v0 (kernel + layers)
- **SEC-065-T02** Secrets policy (rotation, storage, CI handling)
- **SEC-065-T03** Retention policy baseline (events, logs, derived)
- **SEC-065-T04** Integration principal model (least privilege)
- **SEC-065-T05** Abuse controls baseline (rate limits, quotas)
- **SEC-065-T06** Audit log integrity requirements
- **SEC-065-T07** Dependency vulnerability management plan
- **SEC-065-T08** Data classification policy (PII boundaries)
- **SEC-065-T09** Open Decision: compliance targets (SOC2, ISO) scope
- **SEC-065-T10** Security DoD checklist per epic


### INT-070 — External Integrations Strategy

Tasks (10)
- **INT-070-T01** Integration taxonomy (import/sync/mirror/bridge)
- **INT-070-T02** Identity linking rules (external → kernel principal)
- **INT-070-T03** Webhook/event ingestion rules (dedup/idempotency)
- **INT-070-T04** Permissions boundary for connectors (no escalation)
- **INT-070-T05** Choose first connector (Open Decision)
- **INT-070-T06** Connector lifecycle (install/revoke/rotate)
- **INT-070-T07** Conflict resolution policy (two-way sync) (Open Decision)
- **INT-070-T08** Audit events for integration actions
- **INT-070-T09** Failure modes for integrations (retries/outages)
- **INT-070-T10** Backfill/reconciliation strategy


### GIT-080 — Git-hosting “GA slice v0”

Tasks (10)
- **GIT-080-T01** Define GA slice v0: HTTPS clone/push + browse + RBAC smoke
- **GIT-080-T02** Map git-hosting resources to kernel Artifact model (contract)
- **GIT-080-T03** Enforce PDP checks at all service boundaries (PEP checklist)
- **GIT-080-T04** Define git-hosting event catalog (repo lifecycle)
- **GIT-080-T05** Outbox/retry semantics for repo provisioning
- **GIT-080-T06** Failure modes matrix (ordering, duplication, partial outage)
- **GIT-080-T07** Operational runbooks (Cloudflare rules, smoke tests)
- **GIT-080-T08** CI gates for git-hosting slice
- **GIT-080-T09** Open Decision: SSH timeline vs HTTPS-first
- **GIT-080-T10** “First shippable” acceptance checklist


### WEB-090 — Web Layer Productization

Tasks (10)
- **WEB-090-T01** Define web standalone contract (kernel dependencies)
- **WEB-090-T02** Auth boundary plan (NextAuth today vs kernel identity future)
- **WEB-090-T03** Event emission plan for web domain events
- **WEB-090-T04** Neo4j classification (derived-first) and promotion criteria
- **WEB-090-T05** README/DX alignment plan (root vs layer)
- **WEB-090-T06** Dev vs prod env matrix
- **WEB-090-T07** Release discipline plan (migrations/rollback)
- **WEB-090-T08** CI gates for web
- **WEB-090-T09** Open Decision: multi-tenant org/workspace UX
- **WEB-090-T10** “First shippable” acceptance checklist


### RT-100 — Realtime Maturity

Tasks (10)
- **RT-100-T01** Realtime contract (envelope + auth handshake)
- **RT-100-T02** Backpressure/rate limiting behavior
- **RT-100-T03** Ordering/dup semantics definition
- **RT-100-T04** Correlation id propagation for WS messages
- **RT-100-T05** Abuse controls (flood/connection limits)
- **RT-100-T06** SLO baseline definition
- **RT-100-T07** CI gates + smoke checks
- **RT-100-T08** Deployment topology options
- **RT-100-T09** Open Decision: persistence of realtime messages
- **RT-100-T10** “First shippable” acceptance checklist


### Future layers (IDE-110, DEP-120, PKG-130, TSK-140, COM-150, DGN-160, ANL-170)

For each future layer epic:
- Scope: attachment model as driver over kernel contracts
- Minimum first shippable output: contract v0 + open decisions + security posture
- Task set: 8–12 items covering artifact mapping, event taxonomy, auth scopes, integration points, and failure modes.

---

## D) Critical Path & Sequencing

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
CI-050 + (EVT/AUTH)
-→ GIT-080, WEB-090, RT-100 hardening tracks

### Critical path (must be done first)
1) KRN-001 (kernel laws)
2) ADRs: ontology + events + authorization
3) EVT-010 envelope/outbox/idempotency
4) AUTH-020 PDP/PEP + golden tests plan
5) DOC-040 docs topology governance
6) CI-050 baseline gates

### Suggested 90-day plan (kernel-spec-first)

Days 1–14
- KRN-001 drafted and reviewed; open decisions register created

Days 15–30
- ADRs signed: Kernel Ontology v1; Hybrid Event Model; PDP/PEP Authorization

Days 31–50
- EVT-010 and AUTH-020 specs completed; golden-case suites defined

Days 51–70
- DOC-040 migration plan finalized; CI-050 gates defined

Days 71–90
- First shippable outputs defined per existing layer (GIT/Web/Realtime) aligned to kernel laws

---

## E) Governance Artifacts

- Kernel Spec v1 outline: see `docs/kernel/kernel_spec_v1_outline.md`
- Binding ADRs: see `docs/architecture/adrs/`
  - ADR-0001 Kernel ontology v1
  - ADR-0002 Event model (Hybrid) + envelope v1
  - ADR-0003 Authorization model (PDP/PEP)
- Docs topology migration plan: see `docs/architecture/docs_topology_migration_plan.md`

---

## F) README & DX Track

See `docs/roadmap/readme_reliability_audit.md` for the score table and “Guaranteed Working Quickstart” spec.

---

## G) Risk Register

See `docs/roadmap/readme_reliability_audit.md` (DX risks) and `docs/kernel/kernel_spec_v1_outline.md` (kernel invariants and drift risks).

Platform-level risk themes:
- Ontology drift, kernel expansion, auth bypass, truth/derived contamination, replay gaps, hidden coupling, docs drift.
