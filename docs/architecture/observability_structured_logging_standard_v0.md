# Observability — Structured Logging Standard (v0)

Status: DRAFT
Last updated: 2026-02-08
Owner: Platform

Purpose: define a minimal, consistent structured log schema so incidents, audits, and cross-layer debugging are possible.

Non-goals:
- Picking a log backend/vendor.
- Defining a full tracing system.

---

## 1) Principles

- Logs are for humans and machines.
- Prefer JSON logs in services; avoid free-form strings except for local dev.
- Never log secrets (tokens, passwords, raw auth headers).
- Every log entry should be attributable to a request/flow via `correlation_id`.

## 2) Required fields (all logs)

Emit these fields on every log line (or as close as possible):

- `ts` — ISO-8601 timestamp (`YYYY-MM-DDTHH:mm:ss.sssZ`)
- `level` — `debug | info | warn | error`
- `service` — stable service name (e.g., `web`, `realtime`, `git-browse`)
- `env` — `dev | staging | prod | ci`
- `msg` — human-readable message
- `correlation_id` — string (see correlation standard)

## 3) Recommended fields

Add when available:

- `event` — stable event key (e.g., `auth.denied`, `git.pat.created`)
- `request_id` — idempotency/client request id, if present
- `principal_id` — authenticated principal (kernel id), when known
- `org_id`, `workspace_id` — scope, when known
- `artifact_ref` — `{ type, id }`, when applicable
- `http` — `{ method, path, status, duration_ms }` for HTTP services
- `error` — `{ name, message, stack?, code? }` for errors

## 4) Error logging rules

- Log errors once at the boundary where they’re handled.
- Include enough context to reproduce (`http`, `principal_id`, `artifact_ref`).
- Avoid dumping raw payloads; log stable ids + hashes.

## 5) Example log entries

### HTTP request completed

```json
{
  "ts": "2026-02-08T00:00:00.000Z",
  "level": "info",
  "service": "web",
  "env": "prod",
  "msg": "request complete",
  "correlation_id": "cor_01H...",
  "http": { "method": "GET", "path": "/git-hosting", "status": 200, "duration_ms": 42 }
}
```

### Authorization denied

```json
{
  "ts": "2026-02-08T00:00:00.000Z",
  "level": "warn",
  "service": "web",
  "env": "prod",
  "msg": "authorization denied",
  "event": "auth.denied",
  "correlation_id": "cor_01H...",
  "principal_id": "prn_...",
  "artifact_ref": { "type": "git.repo", "id": "art_..." },
  "error": { "name": "Forbidden", "message": "missing scope" }
}
```

## 6) Adoption checklist

- New services must emit JSON logs.
- Existing services should adopt incrementally:
  - start with `ts`, `level`, `service`, `env`, `msg`, `correlation_id`
  - then add `http` and `principal_id` as available

## References

- Correlation id standard: [docs/architecture/observability_correlation_id_standard_v0.md](observability_correlation_id_standard_v0.md)
