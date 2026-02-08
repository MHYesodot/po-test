# Observability — Minimal Metrics Baseline (v0)

Status: DRAFT
Last updated: 2026-02-08
Owner: Platform

Purpose: define the minimal, platform-wide metrics set so we can detect outages, measure latency, and support auditability.

This baseline is intentionally vendor-neutral: it defines *what* to measure, not *how* to store/graph it.

---

## 1) Principles

- Prefer low-cardinality labels.
- Every metric should be attributable to a `service` and `env`.
- Correlate metrics with logs via `correlation_id` (metrics don’t store it; logs do).

## 2) Required HTTP metrics

Emit for every HTTP service:

- `http_requests_total`
  - type: counter
  - labels: `service`, `env`, `method`, `route` (template), `status_class` (2xx/3xx/4xx/5xx)

- `http_request_duration_ms`
  - type: histogram (or summary)
  - labels: `service`, `env`, `method`, `route`
  - buckets (suggested ms): 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000

- `http_errors_total`
  - type: counter
  - labels: `service`, `env`, `method`, `route`, `error_class` (validation/auth/db/upstream/unknown)

## 3) Required WebSocket metrics

For services that expose WS:

- `ws_connections_active`
  - type: gauge
  - labels: `service`, `env`

- `ws_auth_failures_total`
  - type: counter
  - labels: `service`, `env`, `reason` (invalid_format/invalid_sig/expired/missing)

- `ws_messages_sent_total`
  - type: counter
  - labels: `service`, `env`, `kind` (broadcast/user)

## 4) Required background job metrics

For workers/job runners:

- `job_runs_total`
  - type: counter
  - labels: `service`, `env`, `job`, `status` (success/failure)

- `job_duration_ms`
  - type: histogram
  - labels: `service`, `env`, `job`

## 5) Label rules (avoid metric explosion)

- `route` must be a stable template (e.g., `/publish`, not `/publish?user=...`).
- Never use: `userId`, `repoId`, `org_id`, `workspace_id`, `artifact_id` as labels.
- Prefer `status_class` over raw status code for high-volume endpoints.

## 6) Minimum adoption plan

- Phase 1 (now): emit metrics as structured logs (JSON) so we can extract later.
- Phase 2: adopt a metrics backend (Open Decision) and export these metrics natively.

## References

- Structured logging standard: [docs/architecture/observability_structured_logging_standard_v0.md](observability_structured_logging_standard_v0.md)
- Correlation id standard: [docs/architecture/observability_correlation_id_standard_v0.md](observability_correlation_id_standard_v0.md)
