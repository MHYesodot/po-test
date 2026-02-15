# Kernel Specification v1 — Draft

Status: DRAFT (review-ready target)

Spec Version: v1.0-draft
Last updated: 2026-02-08
Owners: Kernel WG

This is the platform kernel specification. The kernel must remain minimal and governed.
Layers attach as drivers via kernel contracts; they must not bypass kernel invariants.

## Review / Signoff

- Reviewers: Platform (Sprint 0)
- Decision: Approved for use as `v1.0-draft` (2026-02-08)
- Notes: Review is for governance readiness (contracts/invariants), not implementation completeness.

---

## 1) Purpose
- Define the minimal, stable system kernel that enables synchronization across layers.
- Provide contracts and invariants that layers must obey.

## 1.1 Versioning

- Kernel spec versions are semantic: `vMAJOR.MINOR`.
- Backward-incompatible kernel changes require:
  - an ADR
  - a migration plan
  - a conformance checklist update

## 2) Non-goals (explicit exclusions)
- No domain-specific entities in kernel (repo, PR, issue, task, deployment, meeting, etc.).
- No product UX requirements.
- No layer implementation details.

## 2.1 Kernel boundary rule (binding)

If something is not required for cross-layer synchronization, authorization, auditability, or deterministic truth, it is not kernel.

## 2.2 Kernel excludes list + boundary matrix (binding)

This section is the enforcement tool against kernel creep. If a concept is excluded here, it MUST NOT become a kernel entity or kernel contract without:
- a new ADR
- versioning + migration rules
- conformance checklist updates

### 2.2.1 Excludes list (non-negotiable)

The following concepts are layer-owned domains and are excluded from kernel ontology:

- Git hosting: repository, branch, commit, tag, pull request/merge request, review, pipeline
- PM/Work: issue, task, project, sprint, backlog item
- Deploy: environment, release, deployment, rollout
- Comms: meeting, transcript, message, comment thread
- IDE: editor state, workspace UI state, cursor/selection
- Social: reaction, follow graph, feed ranking

Kernel MAY reference these only indirectly via `Artifact` (`artifact_type` + `artifact_id`) and via events for audit/integration.

### 2.2.2 Boundary matrix (where does it live?)

| Concern / responsibility | Kernel | Layer (domain) |
|---|---:|---:|
| Identity primitives (Principal/Org/Workspace) | ✅ | ❌ |
| Generic resource pointer (`Artifact`) | ✅ | ❌ |
| Domain entities (repo/PR/issue/deploy/meeting/etc) | ❌ | ✅ |
| Authorization *shape* (permission function inputs/outputs) | ✅ | ❌ |
| Authorization *policy semantics* (RBAC/ABAC specifics, roles, rules) | ❌ (governed interface only) | ✅ (policy authoring + mapping) |
| Event envelope contract (v1 fields + compatibility rules) | ✅ | ❌ |
| Domain event semantics (what payload means) | ❌ | ✅ |
| Durable auditability requirements (what must be reconstructable) | ✅ | ❌ |
| UI/UX requirements | ❌ | ✅ |

### 2.2.3 Allowed kernel interactions with excluded domains

Kernel is allowed to:
- authorize access to domain artifacts using the `Artifact` abstraction
- require auditable events for kernel-relevant mutations
- define envelope and scope requirements for events

Kernel is NOT allowed to:
- define domain-specific invariants (e.g., “PR must have approvals”, “deploy has stages”)
- interpret `artifact_type` semantics

## 3) Kernel Ontology (Entity Set)

Kernel entity set is intentionally small:

- Principal
- Organization
- Workspace
- Artifact
- Policy
- Event (envelope)

### Entity conventions

- Identifiers are immutable, globally unique, and never reused.
- Soft deletion is represented as state + events; hard deletion requires a redaction policy.
- All kernel-relevant mutations must be auditable.
- Every entity MUST document:
  - lifecycle states and allowed transitions
  - forbidden mutations (fields that must never change)

### 3.1 Principal
- Represents: human, service, machine.

Required fields:

- `principal_id` (immutable)
- `principal_kind`: `human | service | machine`
- `status`: `active | suspended | deleted`

Optional fields:

- `display_name`
- `default_org_id`

Invariants:

- Global unique immutable identifier.
- External identity links are append-only with revocation semantics.
- Every authZ decision must reference an authenticated principal (or an explicit `system` principal).

Lifecycle:

- Allowed status transitions: `active → suspended → deleted` (no re-activation after `deleted`).

Forbidden mutations:

- `principal_id` is immutable.
- `principal_kind` is immutable.

### 3.2 Organization

Required fields:

- `org_id` (immutable)
- `status`: `active | suspended | deleted`

Invariants:

- Immutable `org_id`.
- Membership changes must be auditable events.

Lifecycle:

- Allowed status transitions: `active → suspended → deleted`.

Forbidden mutations:

- `org_id` is immutable.

### 3.3 Workspace
- Bounded context / project scope.

Required fields:

- `workspace_id` (immutable)
- `org_id`
- `status`: `active | archived | deleted`

Invariants:

- Workspace belongs to an Organization.
- Workspace identity is immutable.

Lifecycle:

- Allowed status transitions: `active → archived → deleted`.

Forbidden mutations:

- `workspace_id` is immutable.
- `org_id` is immutable (workspace transfer requires creating a new workspace + migrating layer state).

### 3.4 Artifact
- Generic kernel resource reference; typed, addressed.

Required fields:

- `artifact_id` (immutable)
- `artifact_type` (string; layer-owned namespace)
- `org_id`
- `workspace_id`
- `status`: `active | deleted`

Optional fields:

- `external_ref` (stable pointer to an external system)
- `labels` (for indexing only; not authorization-driving)

Invariants:

- Kernel does not interpret `artifact_type` semantics.
- Layers may define types; kernel enforces only: identity, scope, policy evaluation inputs, and auditability.

Lifecycle:

- Allowed status transitions: `active → deleted`.

Forbidden mutations:

- `artifact_id` is immutable.
- `artifact_type` is immutable.
- `org_id` and `workspace_id` are immutable (artifact moves are modeled as new artifact refs + events).

### 3.5 Policy
- Central authorization source.

Required fields:

- `policy_id` (immutable)
- `policy_version` (monotonic)
- `effective_at`
- `status`: `active | superseded | revoked`

Invariants:

- Policies are versioned and auditable.
- Evaluation semantics are deterministic; deny precedence.

Lifecycle:

- Allowed status transitions: `active → superseded → revoked`.

Forbidden mutations:

- `policy_id` is immutable.
- The contents of a policy version must never be mutated in place (new policy version required).

### 3.6 Event
- Immutable fact.

Invariants:

- Events are append-only; never mutated in place.
- Every kernel-relevant mutation corresponds to one or more events.

Lifecycle:

- Events are immutable facts; there is no update lifecycle.

Forbidden mutations:

- Any in-place mutation of an event record is forbidden; redaction must be represented as a new event with explicit policy.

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

Semantics:

- `event_id` is immutable and globally unique.
- `type` is namespaced; kernel-owned events use `kernel.*` and must remain minimal.
- `version` is the envelope major version (integer). Breaking changes require a new version.
- `occurred_at` is when the fact happened; `recorded_at` is when it was committed.
- `principal_id`, `org_id`, `workspace_id` define the authorization/audit scope.
- `correlation_id` groups a request/flow; `causation_id` points to the triggering command/event.
- `payload.schema` is a producer-owned schema id; consumers MUST treat it as opaque unless they opt in.
- `metadata` keys are allowlisted; unknown keys are rejected by strict producers and ignored by strict consumers.

Compatibility rules:

- Envelope v1 changes must be additive.
- Consumers MUST ignore unknown fields.
- Producers MUST NOT repurpose existing fields.
- Envelope changes must be versioned and include migration rules.

Minimal JSON example (illustrative):

```json
{
  "event_id": "evt_...",
  "type": "kernel.policy.updated",
  "version": 1,
  "occurred_at": "2026-02-08T00:00:00Z",
  "recorded_at": "2026-02-08T00:00:01Z",
  "principal_id": "prn_...",
  "org_id": "org_...",
  "workspace_id": "wsp_...",
  "artifact_ref": { "type": "git.repo", "id": "art_..." },
  "correlation_id": "cor_...",
  "causation_id": "cmd_...",
  "payload": { "schema": "v1", "data": {} },
  "metadata": { "source": "apps/web" }
}
```

Canonical examples (validated in CI):

- [docs/kernel/event_envelope_v1_examples.json](event_envelope_v1_examples.json)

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

Notes:

- Kernel defines the *shape* of authorization.
- Layers define resource types and map actions into the kernel taxonomy.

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

Minimal PDP request/response shapes (illustrative):

```json
{
  "principal": { "id": "prn_...", "kind": "human" },
  "action": "read",
  "resource": { "kind": "artifact", "type": "git.repo", "id": "art_..." },
  "scope": { "org_id": "org_...", "workspace_id": "wsp_..." },
  "context": { "ip": "...", "ua": "..." },
  "correlation_id": "cor_..."
}
```

```json
{
  "allowed": true,
  "decision_id": "dec_...",
  "policy_ids": ["pol_..."],
  "reason": "..."
}
```

## 5.7 PDP API contract (v1)

The PDP is the authoritative decision function for privileged actions.

Contract goals:

- Deterministic authorization decisions.
- Auditable decisions (correlation + policy ids).
- Stable interface across layers.

### Request (evaluate)

Required fields:

- `principal`: `{ id, kind }`
- `action`: kernel action taxonomy value
- `resource`: `{ kind, type, id }`
- `scope`: `{ org_id, workspace_id?, artifact_id? }`
- `correlation_id`

Optional fields:

- `context`: allowlisted context values (ip, ua, device, risk flags, etc.)
- `causation_id`
- `request_id` (client-generated id for idempotent retries)

Illustrative request:

```json
{
  "principal": { "id": "prn_...", "kind": "human" },
  "action": "read",
  "resource": { "kind": "artifact", "type": "git.repo", "id": "art_..." },
  "scope": { "org_id": "org_...", "workspace_id": "wsp_..." },
  "context": { "ip": "203.0.113.10", "ua": "..." },
  "correlation_id": "cor_...",
  "causation_id": "cmd_...",
  "request_id": "req_..."
}
```

### Response

Required fields:

- `allowed`: boolean
- `decision_id`: unique id for the decision record
- `policy_ids`: array of evaluated/selected policy ids (may be empty only for explicit default-deny)
- `correlation_id`: echoed

Optional fields:

- `reason`: short human-readable string (must not leak secrets)
- `deny_reason_code`: stable code for clients/tests (`not_authenticated`, `not_member`, `missing_scope`, `policy_denied`, etc.)
- `obligations`: array of obligations for PEPs (e.g., “log”, “mask_fields”, “rate_limit_tier”)
- `ttl_ms`: recommended caching TTL for the decision (0 for no-cache)

Illustrative response:

```json
{
  "allowed": true,
  "decision_id": "dec_...",
  "policy_ids": ["pol_..."],
  "correlation_id": "cor_...",
  "reason": "workspace member"
}
```

### Error semantics

- Invalid input returns a 4xx error and MUST include `correlation_id`.
- The PDP MUST fail closed (deny) when it cannot evaluate deterministically.

### Audit requirements (binding)

Every PDP decision MUST be recorded with:

- `decision_id`, `principal_id`, `action`, `resource`, `scope`
- `allowed`
- `policy_ids`
- `correlation_id` (+ `causation_id` when present)
- `evaluated_at`

Layers MUST attach `decision_id` to privileged actions (logs/traces/events) to prevent bypass.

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

Kernel interfaces are contracts; they may be implemented by services, libraries, or layer adapters.

Required contracts (v1):

- **PDP API**: evaluate permission function deterministically; emit audit decision logs.
- **Event Append**: append event envelope; provide idempotency semantics.
- **Audit Query**: retrieve auditable history for a scope/resource.
- **Artifact Registry**: resolve artifact references (type/id) and scope.

### 7.1 PDP API contract (v1)

See the binding contract section: [PDP API contract (v1)](#57-pdp-api-contract-v1).

## 8) Kernel Invariants (Non-negotiable)

### Ontology + governance

- Ontology cannot drift without governance (ADR + versioning).
- Kernel contracts are the only allowed cross-layer coupling mechanism.

### Identity

- Identity is global and immutable.
- Principal identifiers are never reused.

### Authorization

- Authorization is centralized and non-bypassable (PDP decides; PEP enforces).
- The system fails closed (deny) when a decision cannot be evaluated deterministically.

### Events + audit

- Events are immutable; state is derived under defined rules.
- All kernel-relevant mutations are auditable (event envelope + correlation).
- Audit reconstruction is possible within documented limits.

### Truth vs derived

- Truth graph is deterministic; derived knowledge cannot contaminate truth.
- Derived knowledge MUST NOT influence authorization or identity.

## 8.1 Invariant enforcement checklist

- Every request crossing a layer boundary has a correlation id.
- Every state mutation emits an event (or is explicitly exempted with rationale).
- Every privileged action has a PDP decision attached.

## 9) Governance
- ADR process
- Versioning rules
- Conformance checklist for layer changes

### 9.1 ADR governance

- Kernel-affecting changes require an ADR under `docs/architecture/adrs/`.
- ADRs must list: decision, options, invariants impacted, migration plan, validation.

### 9.2 Conformance checklist (for layer PRs)

Use this checklist in PR reviews for any layer change that can affect cross-layer sync, authZ, or auditability.

Applies when the PR touches any of:
- `apps/**`, `git-hosting/**`, `infra/**`
- `scripts/**` that change validation, envelope rules, or runtime env
- `docs/**` that define or revise kernel rules/contracts

Minimum expectation: anything you change must remain reproducible under the platform CI gates: [docs/roadmap/ci_baseline_gates.md](../roadmap/ci_baseline_gates.md).

- Contracts (kernel-facing)
  - Does this change introduce or modify a kernel contract (entities/invariants/envelope/auth contract)? If yes: ADR required.
  - Are versions explicit (no silent breaking changes)?
- Authorization (PDP/PEP)
  - For any privileged action: is a PDP decision obtained and enforced at the boundary (HTTP handler / job / worker)?
  - Is bypass impossible (no “admin mode”, no direct DB mutation path, no alternate unauthenticated handler)?
  - If the code reads `x-internal-user-id`, does it treat it as **untrusted** unless the request proves it is internal (use `parseInternalActorHeadersV1`)?
  - Does the system fail closed (deny) on evaluation errors/timeouts?
- Events + audit
  - For kernel-relevant mutations: does the code emit an immutable event using envelope v1?
  - If events/examples are changed: does `scripts/event_envelope_validate.py` still pass?
  - Are retries safe (idempotency key / dedup strategy considered where applicable)?
- Observability (minimum)
  - Is a correlation id propagated across layer boundaries (HTTP + jobs + WS where applicable)?
  - Are logs structured enough to reconstruct: principal, action, scope (org/workspace/artifact), decision id?
- Truth vs derived
  - Does derived knowledge influence authorization or identity? (must be **no**)
- Docs / topology
  - If docs are changed: does `./scripts/docs_link_scan.sh` pass?
  - Is the change documented in the correct doc class (kernel vs layer) and linked from the appropriate index?
- Evidence (DoD)
  - Does the PR link evidence for the claim of “Done” (CI run, validation output, and/or spec/ADR section link)?

## 10) Appendices
- Glossary
- Open decisions register
- Example envelopes and policy decisions

### 10.1 Glossary

- **Action**: A kernel-level verb from the action taxonomy (`read`, `create`, `update`, `delete`, `admin`, `audit`, `execute`) used as input to authorization.
- **Artifact**: A typed pointer to a layer-owned resource (`artifact_type` + `artifact_id`) that the kernel can authorize and audit without interpreting domain semantics.
- **Context**: Allowlisted request facts that may influence policy evaluation (e.g., IP, user agent, device risk). Context must be non-secret and deterministic.
- **Correlation ID**: Identifier that ties together a user-initiated flow across services/layers.
- **Causation ID**: Identifier that points to the immediate cause of an event/decision (command id, prior event id, job id).
- **Decision (PDP decision)**: The PDP output (`allowed`, `decision_id`, `policy_ids`, optional reason/obligations) used by PEPs to enforce access.
- **Derived Knowledge**: Analytics/inference/ranking/recommendations. Must never drive authorization or kernel identity/truth.
- **Envelope v1**: The required, versioned shape for all kernel-relevant events.
- **PEP (Policy Enforcement Point)**: Enforcement logic living at boundaries (HTTP handlers, background jobs, workers) that must consult the PDP for privileged actions.
- **PDP (Policy Decision Point)**: Central, deterministic authorization evaluator; source of truth for allow/deny decisions.
- **Policy**: Versioned, auditable authorization rules evaluated by the PDP.
- **Scope**: Authorization boundary (org → workspace → artifact) that constrains policy evaluation and audit.
- **Truth Graph**: Deterministic, authoritative relationships required for identity and authorization.

### 10.2 Open decisions register

See the master work plan Open Decisions register: [docs/roadmap/master_work_plan_v5.md](../roadmap/master_work_plan_v5.md)
