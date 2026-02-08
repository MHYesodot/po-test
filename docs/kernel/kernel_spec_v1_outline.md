# Kernel Specification v1 — Outline (Draft)

Status: DRAFT

This is the platform kernel specification outline. The kernel must remain minimal and governed.

---

## 1) Purpose
- Define the minimal, stable system kernel that enables synchronization across layers.
- Provide contracts and invariants that layers must obey.

## 2) Non-goals (explicit exclusions)
- No domain-specific entities in kernel (repo, PR, issue, task, deployment, meeting, etc.).
- No product UX requirements.
- No layer implementation details.

## 3) Kernel Ontology (Entity Set)

### 3.1 Principal
- Represents: human, service, machine.
- Invariants:
  - Global unique immutable identifier.
  - Identity links (external identities) are append-only with revocation semantics.

### 3.2 Organization
- Invariants:
  - Immutable org id.
  - Membership is policy-driven; membership changes must be auditable events.

### 3.3 Workspace
- Bounded context / project scope.
- Invariants:
  - Workspace belongs to an Organization.
  - Workspace id is immutable.

### 3.4 Artifact
- Generic kernel resource reference; typed, addressed.
- Required fields:
  - `artifact_id` (immutable)
  - `artifact_type` (string enum, layer-owned namespace)
  - `workspace_id`, `org_id`
  - optional `external_ref`
- Invariants:
  - Kernel does not interpret artifact_type semantics.
  - Layers may define types; kernel only enforces identity, scope, policy, audit.

### 3.5 Policy
- Central authorization source.
- Invariants:
  - Policies are versioned and auditable.
  - Evaluation semantics are deterministic; deny precedence.

### 3.6 Event
- Immutable fact.
- Invariants:
  - Events are append-only; never mutated in place.
  - Every kernel-relevant mutation corresponds to events.

## 4) Event Model Decision (Binding)

Decision: Hybrid (Event + State + Snapshots).

### 4.1 Event envelope v1 (required fields)
- `event_id`
- `type`
- `version`
- `occurred_at`, `recorded_at`
- `principal_id`
- `org_id`, `workspace_id`
- `artifact_ref` (type/id)
- `correlation_id`, `causation_id`
- `payload` (schema-versioned)
- `metadata` (strict allowlist)

### 4.2 Immutability rules
- Events cannot be deleted or altered except via explicit redaction policy (new event).

### 4.3 Snapshots/state rules
- Snapshots are allowed and must be reproducible within defined limits.

### 4.4 Replay guarantees and limits
- Define bounded replay windows; define rebuild procedures.

### 4.5 Idempotency and dedup
- Define idempotency keys and dedup windows.

## 5) Authorization Model (Binding)

### 5.1 Permission function
Permission = Principal × Action × Resource × Context × Scope

### 5.2 Action taxonomy (kernel-level)
- Minimal canonical actions: `read`, `create`, `update`, `delete`, `admin`, `audit`, `execute`.
- Layers map their actions into this taxonomy.

### 5.3 Resource model
- Kernel-level resources: Organization, Workspace, Artifact.

### 5.4 Scope hierarchy
- org → workspace → artifact; deterministic inheritance.

### 5.5 Evaluation rules
- Deny precedence.
- Deterministic evaluation order.
- All decisions auditable with policy ids.

### 5.6 Enforcement
- Central PDP; distributed PEPs.
- No bypass permitted.

## 6) Truth Graph vs Derived Knowledge

### 6.1 Truth Graph
- Deterministic, authoritative relationships required for:
  - identity
  - permissions
  - ownership/membership
  - lineage/provenance

### 6.2 Derived Knowledge
- Analytics, recommendations, ranking, inference.
- MUST NOT influence:
  - authorization decisions
  - kernel identity
  - kernel state transitions

### 6.3 Pipelines
- Outbox/worker/reconciliation; idempotent transforms.
- Derived is versioned and invalidatable.

## 7) Kernel Interfaces (Contracts)
- PDP API contract
- Event append API contract
- Audit query contract
- Artifact registry contract (generic)

## 8) Kernel Invariants (Non-negotiable)
- Ontology cannot drift without governance (ADR + versioning).
- Identity is global and immutable.
- Events are immutable; state derived under defined rules.
- Authorization centralized and non-bypassable.
- Truth graph is deterministic; derived cannot contaminate truth.
- Layers mutate kernel truth only via kernel interfaces.
- No hidden cross-layer coupling outside kernel contracts.
- Audit reconstruction possible within documented limits.

## 9) Governance
- ADR process
- Versioning rules
- Conformance checklist for layer changes

## 10) Appendices
- Glossary
- Open decisions register
- Example envelopes and policy decisions
