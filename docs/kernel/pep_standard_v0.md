# PEP Standard v0 (HTTP + jobs)

This document defines the **Policy Enforcement Point (PEP)** standard for all layers.
It is the concrete, repeatable way layers call the central **PDP** (`gh-auth`), interpret decisions, and enforce **no-bypass**.

Related:
- ADR: [docs/architecture/adrs/ADR-0003-authorization-pdp-pep.md](../architecture/adrs/ADR-0003-authorization-pdp-pep.md)
- PDP contract types: [`@po/kernel` `PdpDecideRequestV1` / `PdpDecideResponseV1`](../../kernel/src/authz/pdpV1.ts)
- Internal-actor trust helper: [`@po/kernel` `parseInternalActorHeadersV1`](../../kernel/src/authz/pepV1.ts)

---

## 1) Non-negotiables

- **Deny precedence**: if anything is unclear, the answer is **deny**.
- **No bypass**: endpoints that mutate or reveal private state must not skip PEP enforcement.
- **Internal headers are untrusted unless proven internal**:
  - `x-internal-user-id` must be ignored unless the request also proves internal with `x-internal-api-key`.
  - Standard implementation: `parseInternalActorHeadersV1(req.headers, EXPECTED_INTERNAL_API_KEY)`.
- **Correlation id required**: propagate `x-correlation-id` (or generate one) on every decision.

---

## 2) Actor sources (HTTP)

PEPs support two actor sources, evaluated in this order:

1) **Internal actor** (service-to-service)
- Inputs:
  - `x-internal-user-id`: principal id (string)
  - `x-internal-api-key`: required proof of “internal”
- Rule:
  - Only accept `x-internal-user-id` when `x-internal-api-key` matches the configured expected internal key.

2) **External actor** (end-user)
- Inputs:
  - `Authorization: Bearer <token>` OR `Authorization: Basic <b64(username:token)>`
- Rule:
  - If there is no trusted internal actor, an external token is required for protected routes.

---

## 3) Calling the PDP (HTTP)

### Request

Call `POST /pdp/decide` on the auth service.

Headers:
- `content-type: application/json`
- `accept: application/json`
- `x-internal-api-key: <EXPECTED_INTERNAL_API_KEY>` (required)
- `x-correlation-id: <correlationId>` (required)
Optional (propagate when available):
- `x-forwarded-for`
- `x-real-ip`
- `cf-connecting-ip`

Body (`PdpDecideRequestV1`):
- `principal_id`: user/service principal id
- `action`: e.g. `repo.read`, `repo.write`
- `artifact_ref`: `{ type, id }`
- `org_id`, `workspace_id`: until the platform mapping is finalized, layers may use placeholders, but must be consistent per artifact type
- `correlation_id`, `causation_id`: set both to the correlation id
- optional `context`: extra info (small, stable primitives only)

### Response

Interpret `PdpDecideResponseV1`:
- `allowed: true` => proceed
- `allowed: false` => deny (see status mapping)

---

## 4) Enforcement result mapping

This is the standard mapping for *service APIs*.
(If a route has deliberate anti-enumeration behavior, it may return 404 for forbidden. That choice must be documented in the route and consistent.)

- PDP transport errors (timeout, DNS, non-2xx): return `502`.
- PDP returns `allowed=false`:
  - default: return `403`
  - if `reason === "deleted"`: return `404`
  - other reasons like `archived`, `forbidden`, `unsupported_action`, `unsupported_artifact`, `metadata_unavailable`: return `403`

Always log:
- `correlationId`
- action + artifact id
- decision outcome + `reason` (never log secrets)

---

## 5) “No bypass” implementation rule

When a route sees `x-internal-user-id`:
- It **must not** treat it as authenticated unless it is **trusted**.
- A “trusted internal actor” must be established by `parseInternalActorHeadersV1`.

### Required redaction

Any request logging must redact:
- `req.headers["x-internal-api-key"]`

---

## 6) Jobs / workers PEP rule

Background workers that act on behalf of a principal must still perform PEP checks.

- Use a **service principal id** (stable string, not a random UUID) for the worker itself.
- When acting on behalf of a user, use that user’s `principal_id`.
- Always attach:
  - correlation id per job run / message
  - `x-internal-api-key` when calling the PDP

---

## 7) Reference implementations (in this repo)

- Trusted internal actor parsing:
  - [kernel/src/authz/pepV1.ts](../../kernel/src/authz/pepV1.ts)
- HTTP routes enforcing via PDP:
  - Browse service (read paths): [git-hosting/services/browse/src/routes/browse.ts](../../git-hosting/services/browse/src/routes/browse.ts)
  - Storage service (git smart-http): [git-hosting/services/storage/src/routes/git-http.ts](../../git-hosting/services/storage/src/routes/git-http.ts)

Service-local PDP decide client helpers (non-kernel):
- Browse: [git-hosting/services/browse/src/authz/pdpClient.ts](../../git-hosting/services/browse/src/authz/pdpClient.ts)
- Storage: [git-hosting/services/storage/src/authz/pdpClient.ts](../../git-hosting/services/storage/src/authz/pdpClient.ts)
