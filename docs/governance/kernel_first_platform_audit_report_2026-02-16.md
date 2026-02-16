# Kernel-First Governance Audit Report (Web + Scripts + Docs)

Date: 2026-02-16

Scope:
- Web layer: `/apps/web`
- Repo scripts: `/scripts`, `/apps/web/package.json`, `/git-hosting/scripts`
- Governance baseline: `/docs/**` (kernel, architecture, roadmap, ADRs)

This is an audit and a refactor/extraction plan. It is **not** feature development.

---

## 1) Baseline Lock Summary (≤ 1 page)

**Docs-as-law and topology**
- Platform-wide standards and binding decisions must live under `/docs/**` and must not be duplicated elsewhere. See:
  - /docs/architecture/docs_governance.md
  - /docs/architecture/docs_topology_migration_plan.md

**Kernel-first constraints**
- Kernel defines the shared ontology and cross-layer invariants (what exists, what is excluded, and how boundaries behave).
- Authorization model is “central PDP + distributed PEP” (policy decision central; enforcement at boundaries), and internal actor headers are **not trusted** unless internal authentication is proven.

**Observability baseline**
- Correlation ID must be propagated across internal calls and must be included in structured logs.

**Stop condition (Phase 0)**
- The contract sources below are enumerated (Section 2), and this summary exists as an artifact.

---

## 2) Existing Contracts List (authoritative sources)

### Kernel
- Kernel ontology + exclusions + boundary expectations:
  - /docs/kernel/kernel_spec_v1_outline.md
- PEP standard (deny precedence, no bypass, internal actor trust model):
  - /docs/kernel/pep_standard_v0.md
- Auth golden cases (must-pass policy cases):
  - /docs/kernel/auth_golden_cases_v0.md
- Event envelope examples (envelope v1 examples):
  - /docs/kernel/event_envelope_v1_examples.json

### Observability
- Correlation ID propagation standard:
  - /docs/architecture/observability_correlation_id_standard_v0.md
- Structured logging standard:
  - /docs/architecture/observability_structured_logging_standard_v0.md
- Minimal metrics baseline:
  - /docs/architecture/observability_metrics_baseline_v0.md

### Governance / Topology
- Docs governance rules:
  - /docs/architecture/docs_governance.md
- Docs topology migration plan:
  - /docs/architecture/docs_topology_migration_plan.md

### ADRs (binding decisions)
- ADR-0001 Kernel Ontology v1:
  - /docs/architecture/adrs/ADR-0001-kernel-ontology-v1.md
- ADR-0002 Event model + envelope v1:
  - /docs/architecture/adrs/ADR-0002-event-model-hybrid-envelope-v1.md
- ADR-0003 Authorization PDP/PEP:
  - /docs/architecture/adrs/ADR-0003-authorization-pdp-pep.md

### Roadmap / CI governance
- Master work plan:
  - /docs/roadmap/master_work_plan_v5.md
- CI baseline gates:
  - /docs/roadmap/ci_baseline_gates.md

---

## 3) Web Reality Inventory (domains, boundaries, dependencies)

### Web runtime + architecture
- Framework: Next.js (node runtime for route handlers/pages)
- Auth: NextAuth (JWT session strategy)
- Primary DB: Postgres via Prisma
- Secondary systems used by web:
  - Realtime websocket service (token issuance + publish secret)
  - MinIO (uploads / attachments)
  - Neo4j (graph recommendations + interaction logging)
  - Git-hosting service mesh (auth/router/storage/browse/metadata)

### Key boundary enforcement points (web)
- Edge middleware for auth gating + correlation ID injection:
  - /apps/web/src/middleware.ts
- API responder wrapper (adds structured logs + x-correlation-id response header):
  - /apps/web/src/lib/observability/http.ts
  - /apps/web/src/lib/observability/logger.ts
  - /apps/web/src/lib/observability/correlation.ts

### Domain inventory (high-signal table)

| Domain | Entry points (examples) | Data stores | External deps / env | Boundary posture | Notes |
|---|---|---|---|---|---|
| Identity / Sessions | /apps/web/src/lib/auth.ts, /apps/web/src/app/api/auth/[...nextauth]/route.ts | Prisma `User` | `NEXTAUTH_SECRET`, OAuth vars | Session→email→Prisma User lookup repeated across app | Identity is “web-local” (Prisma User) and used as principal for downstream calls |
| Admin | /apps/web/src/lib/admin.ts, /apps/web/src/app/[owner]/[name]/layout.tsx | none | `CODEZA_ADMIN_EMAILS` | Email allowlist | Admin decision is not kernel-governed |
| Observability | /apps/web/src/lib/observability/*, /apps/web/src/middleware.ts | none | none | Correlation injected + logged | Log field uses `correlationId` key (camelCase) — may drift vs logging standard |
| Social feed / posts / projects / spaces | /apps/web/src/app/actions.ts, /apps/web/src/app/page.tsx, many `/app/**/page.tsx` | Prisma (posts, friendships, follows, spaces, etc.) | — | Local authz in server actions | Kernel authz/PDP not present here |
| Messaging (DM) | /apps/web/src/app/api/messages/send/route.ts, /apps/web/src/app/messages/** | Prisma `DirectMessage` | realtime + push + uploads | Local authz based on session user | Sends realtime events and push notifications |
| Realtime | /apps/web/src/app/api/realtime/token/route.ts, /apps/web/src/lib/realtimeToken.ts | none | `REALTIME_SECRET`, `REALTIME_PUBLISH_URL`, `REALTIME_PUBLISH_SECRET` | Token minted by web for ws | Token semantics are web-defined |
| Push notifications | /apps/web/src/lib/push.ts, /apps/web/src/app/api/push/** | Prisma `PushSubscription` | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Local ownership checks | Coupled to web user ids |
| Uploads / Media | /apps/web/src/lib/uploads.ts, /apps/web/src/app/api/media/[...key]/route.ts | MinIO | `MINIO_*` | Per-user key prefixing | Used by DM attachments |
| Graph (Neo4j) | /apps/web/src/lib/graph.ts | Neo4j | `NEO4J_URI`, `NEO4J_USER`, `NEO4J_PASSWORD` | Best-effort writes/reads | Writes its own “Event” nodes (separate concept from kernel event envelope) |
| Git hosting portal (UI) | /apps/web/src/app/git-hosting/**, /apps/web/src/lib/ghBrowse.ts | Prisma User (for mapping only) | `GH_*` base URLs + internal keys | Web acts as internal caller | Web uses internal API keys directly |
| Git Smart HTTP proxy | /apps/web/src/app/git/[...path]/route.ts | none | `GH_STORAGE_INTERNAL_BASE_URL` | Strips `x-internal-*` headers before proxying | Defense-in-depth to prevent client-supplied internal headers |

### Git-hosting integration specifics

**Browse client**
- /apps/web/src/lib/ghBrowse.ts
  - Uses `x-internal-user-id` + `x-internal-api-key` when an internal user id exists.
  - Pulls internal API key from `GH_AUTH_INTERNAL_API_KEY`.

**Grant management (web → gh-auth)**
- /apps/web/src/app/api/git-hosting/grants/route.ts
  - Uses `GIT_HOSTING_INTERNAL_API_KEY` and sends `x-internal-api-key` and `x-internal-actor-user-id`.

**Token minting (web-issued JWT for git-hosting)**
- /apps/web/src/app/api/git-hosting/token/route.ts
  - Signs a JWT with `GH_AUTH_JWT_SECRET`; subject is the web Prisma user id.

---

## 4) Script Inventory (what exists, what overlaps)

### Repo-root scripts (`/scripts`)

| Script | Purpose (observed) | Notes |
|---|---|---|
| /scripts/dev.sh | Starts local dev stack (git-hosting infra + services; optionally web) | Also creates `.env` files from `.env.example` and runs preflight |
| /scripts/preflight.sh | Env validation + optional connectivity checks | Validates `GH_*` and internal key consistency across services |
| /scripts/status.sh | Stack status | (Inventory only; not audited in detail here) |
| /scripts/stop.sh | Stop stack | (Inventory only; not audited in detail here) |
| /scripts/ci-smoke-web-prod.sh | `next start` smoke + HTTP probes | Runs against built output |
| /scripts/ci-smoke-dev-stack.sh | Compose smoke for db/minio/neo4j/realtime | Requires secrets from caller |
| /scripts/ci-smoke-git-hosting.sh | Git-hosting compose/service smoke | Existing gate |
| /scripts/ci-smoke-git-hosting-flow.sh | End-to-end git hosting flow smoke | Creates repo + PAT + push + clone |
| /scripts/no_bypass_check.mjs | Static gate: internal header usage must use kernel trust helper | Currently targets only `git-hosting/services/**` |
| /scripts/metadata_internal_key_check.mjs | Static gate: gh-metadata callers must include `x-internal-api-key` | Targets `git-hosting/services/**` and `git-hosting/scripts/**` |

### Web-local orchestration in npm scripts
- /apps/web/package.json
  - `infra:*` and `db:*` run docker compose at repo root.
  - `setup` composes infra + Prisma migrate.

**Finding:** `/apps/web/package.json` duplicates control-plane behaviors already present in `/scripts/dev.sh` and `/scripts/preflight.sh`.

### Phase 2 rationalization decision: single canonical control plane

Canonical entrypoints (authoritative):
- Dev stack start: `/scripts/dev.sh`
- Env validation: `/scripts/preflight.sh`
- Stack stop: `/scripts/stop.sh`
- Stack status: `/scripts/status.sh`
- CI smokes: `/scripts/ci-smoke-*.sh` and `/git-hosting/scripts/*` (service-owned conformance)

Shim rule (non-authoritative wrappers):
- Any npm script that controls infra (compose up/down/logs) should become a thin wrapper that calls the canonical repo-root script.
  - Example: `apps/web` `infra:up` becomes `bash ../../scripts/dev.sh --git-hosting-only --detach` (or another explicitly chosen canonical mode).
  - Example: `apps/web` `db:*` becomes `bash ../../scripts/dev.sh --detach` plus documented flags, or is removed if redundant.

Stop condition (Phase 2): every capability has exactly one canonical entrypoint, and all other entrypoints are either removed or shims that delegate.

### Git-hosting scripts (`/git-hosting/scripts`)
- Auth golden cases and RBAC smoke scripts are present and are intended as enforceable contracts:
  - /git-hosting/scripts/auth-golden-cases.mjs
  - /git-hosting/scripts/ci-smoke-auth-golden.sh
  - /git-hosting/scripts/smoke-rbac-public.sh
  - /git-hosting/scripts/smart-http-conformance.sh

---

## 5) Policy Duplication Index (web vs kernel standards)

This section lists **places where web re-implements cross-layer policy** (or implements a similar concept) without going through a kernel-owned enforcement surface.

| Policy / Contract area | Kernel expectation | Web observed implementation | Evidence (files) | Risk |
|---|---|---|---|---|
| Correlation ID propagation | Must propagate `x-correlation-id` and include it in structured logs | Middleware injects `x-correlation-id`; API responder sets response header and logs with `correlationId` field | /apps/web/src/middleware.ts, /apps/web/src/lib/observability/http.ts | Field naming drift (`correlationId` vs `correlation_id`) can break log correlation standards |
| Internal header trust | Internal headers not trusted unless internal auth proven (internal API key) | Web **creates** internal headers using internal key configured in web env | /apps/web/src/lib/ghBrowse.ts, /apps/web/src/app/api/git-hosting/grants/route.ts | Web becomes a privileged internal actor; compromise of web env or SSRF bugs become policy bypass |
| “No bypass” enforcement gate | Static checks should catch dangerous patterns across repo | no-bypass gate only scans `git-hosting/services/**` | /scripts/no_bypass_check.mjs | Web code can use internal headers without being flagged |
| Admin authorization | Authorization should not be ad-hoc per UI | Admin derived from email allowlist env var | /apps/web/src/lib/admin.ts, /apps/web/src/app/[owner]/[name]/layout.tsx | Hidden contract; not governed by PDP/PEP, easy to drift |
| Principal identity model | Kernel should define stable principal identifiers | Web uses Prisma `User.id` and signs tokens with that as JWT subject | /apps/web/src/app/api/git-hosting/token/route.ts, /apps/web/src/lib/internalUser.ts | Cross-service coupling to a web-local id; hard migration later |
| Events / event envelope | Kernel event envelope v1 defines required fields | Web writes Neo4j “Event” nodes unrelated to envelope | /apps/web/src/lib/graph.ts | Two competing “event” concepts; observability + audit drift |
| Social/DM access control | PEP decisions should be consistent and auditable | Local checks implemented per handler (session user + Prisma) | /apps/web/src/app/actions.ts, /apps/web/src/app/api/messages/send/route.ts | Policy is scattered, hard to audit and enforce uniformly |

---

## 6) Drift Vectors (how the system can drift off-contract)

1. **Observability schema drift**
   - Web logs `correlationId` (camelCase) while structured logging standards often require a specific field name.
   - Evidence: /apps/web/src/lib/observability/http.ts

2. **Internal API key sprawl and inconsistent env naming**
   - Web uses `GH_AUTH_INTERNAL_API_KEY` for browse client; grants route uses `GIT_HOSTING_INTERNAL_API_KEY`.
   - Evidence: /apps/web/src/lib/ghBrowse.ts, /apps/web/src/app/api/git-hosting/grants/route.ts, /apps/web/src/middleware.ts (env usage)

3. **Privilege concentration in web (“BFF becomes PEP+internal actor”)**
   - Web holds internal keys and manufactures internal headers.
   - This can be valid as a deliberate architecture choice, but it must be documented as a contract and defended by gates.

4. **Principal identifier coupling**
   - Web Prisma `User.id` becomes a cross-system principal id (JWT subject for git-hosting).
   - Evidence: /apps/web/src/app/api/git-hosting/token/route.ts

5. **Competing “event” definitions**
   - Neo4j writes “Event” nodes while kernel defines event envelope v1.
   - Evidence: /apps/web/src/lib/graph.ts

6. **Policy distribution without enforcement tooling**
   - Social/messaging access control and membership checks are spread across pages, server actions, and route handlers.
   - Evidence: /apps/web/src/app/actions.ts plus multiple `/apps/web/src/app/api/**/route.ts`

---

## 7) Extraction Targets (kernel/shared primitives to reduce drift)

These are proposed extractions; they are not implemented in this audit.

1. **Internal actor header helper (web + git-hosting shared)**
   - Provide a single helper that:
     - validates `x-internal-api-key`
     - derives internal actor identity fields
     - prevents trusting client-provided internal identity without proof
   - Enforcement: extend `/scripts/no_bypass_check.mjs` to scan `/apps/web/src/**` as well.

2. **Observability: correlation + structured logging adapter**
   - Align field naming to the structured logging standard and enforce it.
   - Extraction option: kernel-owned logger wrapper used by all route handlers.

3. **Principal identity mapping contract**
   - Define a stable “principal id” and a mapping strategy from web-user to platform principal.
   - Add a kernel doc + ADR if changing semantics.

4. **Service client wrappers**
   - For browse/auth/router/storage calls, define a shared client that always sets:
     - correlation id
     - internal auth headers (when appropriate)
     - consistent error mapping

---

## 8) Refactor Plan (staged, no big bang)

1. **Inventory hardening (no behavior change)**
   - Extend `/scripts/no_bypass_check.mjs` coverage to include `/apps/web/src/**`.
   - Add a web-specific gate ensuring any use of `x-internal-*` headers is paired with an internal-key proof.

2. **Canonicalize env naming (no runtime routing change)**
   - Choose one naming set for internal keys and base URLs.
   - Add compatibility shims (read old var, prefer new var) with a deadline.

3. **Centralize web identity mapping**
   - Replace repeated `getServerSession → email → prisma.user` logic with a single helper.
   - Existing helper candidate: /apps/web/src/lib/internalUser.ts (expand as needed).

4. **Make privileged internal-caller posture explicit**
   - Document: when web is allowed to call internal services using internal keys, and why.
   - Add SSRF defense checks where URL composition could be influenced.

5. **Align logging schema**
   - Make structured logging fields match the standard; add a gate script to detect drift.

---

## 9) Docs Update Plan (make governance enforceable)

1. **Adopt governance artifacts under `/docs/governance/**`**
   - Add this report and the agent runbook as permanent references.

2. **Update docs governance to reference agent runbook**
   - Add a short section to `/docs/architecture/docs_governance.md` pointing to:
     - `/docs/governance/agent_runbook.md`

3. **Create a “Source of Truth Matrix” doc**
   - A small table mapping each platform contract to:
     - authoritative doc
     - enforcement gate(s)
     - owning team/module

4. **Document the privileged internal key posture**
   - If web must carry internal keys, document it explicitly as a contract.

---

## 10) Appendix

### A) High-signal files (web)
- /apps/web/src/middleware.ts
- /apps/web/src/lib/auth.ts
- /apps/web/src/lib/internalUser.ts
- /apps/web/src/lib/admin.ts
- /apps/web/src/lib/observability/http.ts
- /apps/web/src/lib/ghBrowse.ts
- /apps/web/src/app/api/git-hosting/token/route.ts
- /apps/web/src/app/api/git-hosting/grants/route.ts
- /apps/web/src/app/api/realtime/token/route.ts
- /apps/web/src/app/api/messages/send/route.ts

### B) High-signal scripts
- /scripts/dev.sh
- /scripts/preflight.sh
- /scripts/ci-smoke-web-prod.sh
- /scripts/ci-smoke-dev-stack.sh
- /scripts/no_bypass_check.mjs
- /scripts/metadata_internal_key_check.mjs

### C) Notes on enforcement gaps
- Current “no-bypass” static check does not cover `/apps/web/src/**`.
- Web creates internal headers for downstream internal services; this needs explicit governance + gates.
