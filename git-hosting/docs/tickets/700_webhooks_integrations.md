# Epic — Webhooks / Integrations (CZGIT-700)

## CZGIT-701 — Webhooks v1

### CZGIT-701-S1 (FS) — Data model
- `WebhookSubscription` (repoId/orgId, url, secret, events[], active)
- `WebhookDelivery` (subId, eventId, attempt, status, responseCode, nextRetryAt)

### CZGIT-701-S2 (FS) — Delivery worker
- **Algorithm**:
  - at-least-once
  - exponential backoff
  - idempotency key header
  - signature header (HMAC)

### CZGIT-701-S3 (FS+UX) — UI
- Route: `/git-hosting/repos/[id]/settings/webhooks`
- Create form + deliveries table + "Redeliver".

## CZGIT-702 — SSRF protections

### CZGIT-702-S1 (SEC/OPS) — Network policy
- block private ranges, metadata IPs
- DNS pinning

