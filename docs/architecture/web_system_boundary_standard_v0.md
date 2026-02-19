# Web ↔ Systems Boundary Standard (v0)

Status: DRAFT
Last updated: 2026-02-19
Owner: Platform

Purpose: make the separation between the **web layer** and **system services** explicit and enforceable so feature work can continue without kernel drift or hidden coupling.

This document is kernel-first: the goal is not microservices for their own sake; it is to keep the kernel minimal, keep boundaries auditable, and prevent “web becomes the system-of-record by accident”.

---

## 1) Definitions

- **Kernel**: governed contracts/invariants for cross-layer synchronization, authorization shape, auditability, and the event envelope. See [docs/kernel/kernel_spec_v1_outline.md](../kernel/kernel_spec_v1_outline.md).
- **System service**: a separately deployable component that owns domain state and domain invariants (DBs, caches, workers).
- **Web**: Next.js UI + BFF boundary. It may host authentication/session UX and compose data for pages, but it should not become the long-term owner of domain state.
- **BFF** (backend-for-frontend): web-owned HTTP endpoints that exist only to support UI needs and must not embed long-lived domain invariants.

## 2) Binding rules (non-negotiable)

1. **Web must not be a system-of-record.**
   - Web must not be the only place where a domain rule lives.
   - Web must not be the only writer/reader of a domain database as the architecture matures.

2. **Domain state lives in systems; web composes.**
   - Domain data stores (Postgres, Neo4j, etc.) should be accessed by the owning system service.
   - Web should call system APIs (internal or external) for domain reads/writes.

3. **Kernel invariants must be enforceable at the boundary.**
   - Correlation propagation, structured logs schema, and metrics baseline must be applied uniformly at ingress/egress.
   - For Next.js API routes, use `createApiResponder()` (enforced by CI guard).

4. **No hidden coupling.**
   - If web calls internal systems, the call path must be explicit and centrally owned (shared client wrapper, consistent headers, correlation propagation).

## 3) Current state (reality snapshot)

As of 2026-02-19, `apps/web` still directly imports and uses:

- Postgres via `@/lib/prisma`
- Neo4j via `@/lib/graph`

This is workable for MVP velocity, but it blocks the “separate systems from web” objective and makes it easy for domain invariants to leak into UI code.

## 4) Migration phases (recommended)

### Phase 0 — Measure (non-gating)

- Add a CI-visible report that counts direct DB/graph coupling in `apps/web`.
- Use it to drive incremental extraction without breaking current functionality.

### Phase 1 — Extract a vertical slice

- Pick one domain slice (e.g., profile, notifications, messages).
- Implement a system API for it.
- Move DB/graph access behind that system boundary.
- Update web to call the system API (web becomes composition-only for that slice).

### Phase 2 — Enforce (gating)

- After the coupling count reaches an agreed threshold (ideally 0 for new code), add a guard that prevents new imports of DB/graph access from web.

## 5) Enforcement

- Measurement/report: `scripts/web_separation_report.mjs` (non-gating)
- Existing boundary enforcement (web API responder wrapper): `scripts/web_api_responder_wrapper_guard.mjs`

---

## References

- Kernel boundary rule: [docs/kernel/kernel_spec_v1_outline.md](../kernel/kernel_spec_v1_outline.md#21-kernel-boundary-rule-binding)
- Docs governance: [docs/architecture/docs_governance.md](docs_governance.md)
- CI baseline gates: [docs/roadmap/ci_baseline_gates.md](../roadmap/ci_baseline_gates.md)
