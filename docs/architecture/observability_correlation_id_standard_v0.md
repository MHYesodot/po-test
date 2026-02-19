# Observability — Correlation ID Propagation Standard (v0)

Status: DRAFT
Last updated: 2026-02-08
Owner: Platform

Purpose: ensure every request/flow can be followed across layers (web → APIs → jobs → realtime) using a stable `correlation_id`.

---

## 1) Definitions

- `correlation_id`: ties a user-initiated flow together across services.
- `causation_id`: points to the immediate cause (prior event id, command id, job id).

## 2) Format

- Use an opaque string.
- Recommended: ULID or UUID.
- Do not embed PII.

## 3) Transport: HTTP

### Incoming

- Accept `x-correlation-id` from trusted callers.
- If missing, generate a new one at the edge/boundary.

### Outgoing

- For internal calls, forward `x-correlation-id`.
- Set `x-correlation-id` on responses so clients can report issues.

### Web (Next.js) enforcement

In the web app, API route handlers **must** use the API responder wrapper (`createApiResponder`) so:

- `x-correlation-id` is consistently set on responses.
- request completion logs and metrics-as-logs are emitted uniformly.

This is enforced in CI via a static guard to prevent `NextResponse.*`/`NextResponse.json(...)` bypasses.

## 4) Transport: background jobs

- Every job must have a `correlation_id`.
- If a job is triggered by an HTTP request, inherit the request’s `correlation_id`.
- If a job is triggered by an event, inherit the event’s `correlation_id`.

## 5) Transport: WebSocket

- On connection/auth, the client may send a `correlation_id` (optional).
- Server-generated messages should include a `correlation_id` when they originate from a request/job/event.

## 6) Logging requirements

- Every log entry must include `correlation_id` (see structured logging standard).

## References

- Structured logging standard: [docs/architecture/observability_structured_logging_standard_v0.md](observability_structured_logging_standard_v0.md)
- Kernel invariants: [docs/kernel/kernel_spec_v1_outline.md](../kernel/kernel_spec_v1_outline.md#8-kernel-invariants-non-negotiable)
