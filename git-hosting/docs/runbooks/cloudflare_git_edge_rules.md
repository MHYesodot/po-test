# Cloudflare edge rules for Git Smart HTTP (`/git/*`)

Goal: protect Codeza Git Hosting Smart HTTP endpoints (clone/fetch/push) exposed via the web app domain under `/git/*`.

This is intentionally **path-based** (works even when the app and Git share the same hostname).

## Prereqs

- Your public hostname (e.g. `app.getcodeza.com`) is **proxied** by Cloudflare (orange cloud).
- Git traffic goes through `https://<host>/git/...` (this repo’s design).
- You have storage-side rate limiting enabled too (defense in depth): `git-hosting/services/storage/.env.example`.

## 1) Cache rule (recommended)

Git Smart HTTP responses should not be cached by the edge.

Create a **Cache Rule**:

- Cloudflare Dashboard → your zone → **Caching** → **Cache Rules** → **Create rule**

- **If incoming requests match**:
  - Expression:
    - `http.request.uri.path starts_with "/git/"`
- **Then**:
  - Cache eligibility: **Bypass cache**

Note: the app/storage already emit `Cache-Control: no-store`, but this makes the behavior explicit.

## 2) Rate limit rule — reads (clone/fetch)

Create a **Rate limiting rule**:

- Cloudflare Dashboard → your zone → **Security** → **WAF** → **Rate limiting rules** → **Create rule**

- **Expression** (reads):
  - `http.request.uri.path starts_with "/git/" and (http.request.method eq "GET" or http.request.method eq "HEAD")`
- **Characteristics**:
  - By: **IP**
- **Threshold** (starting point; tune with real traffic):
  - 1200 requests per 60 seconds
- **Action**:
  - Block (HTTP 429)
  - Mitigation timeout: 60 seconds

Why so high? A single `git clone` can generate many GETs (refs + pack negotiation + pack download).

## 3) Rate limit rule — writes (push)

Create a second **Rate limiting rule**:

- **Expression** (writes):
  - `http.request.uri.path starts_with "/git/" and http.request.method eq "POST" and (ends_with(http.request.uri.path, "/git-receive-pack") or http.request.uri.query contains "service=git-receive-pack")`
- **Characteristics**:
  - By: **IP**
- **Threshold** (starting point):
  - 120 requests per 60 seconds
- **Action**:
  - Block (HTTP 429)
  - Mitigation timeout: 120 seconds

Rationale: pushes are heavier and easier to abuse.

## 4) Rate limit rule — missing auth (recommended)

Because this Git Hosting stack expects a PAT via `Authorization` for private repos, repeated unauthenticated hits to `/git/*` are usually either misconfiguration or abuse.

Create a third **Rate limiting rule**:

- Expression (missing/empty auth header):
  - `http.request.uri.path starts_with "/git/" and (http.request.headers["authorization"][0] eq "")`
  - If your Cloudflare UI rejects that syntax, try:
    - `http.request.uri.path starts_with "/git/" and (not http.request.headers["authorization"][0])`
- Characteristics:
  - By: **IP**
- Threshold (starting point):
  - 60 requests per 60 seconds
- Action:
  - Block (HTTP 429)
  - Mitigation timeout: 300 seconds

Tip: keep this strict; legit Git clients should send `Authorization` once credentials are configured.

## 5) Allowlist (optional)

If you have trusted egress IPs (CI runners, office IPs), add an allowlist rule so they never hit edge rate limits.

Create a **WAF custom rule** (or add an exception in the rate limiting rule UI):

- Cloudflare Dashboard → your zone → **Security** → **WAF** → **Custom rules** → **Create rule**

- Expression:
  - `(ip.src in {203.0.113.10 203.0.113.11}) and http.request.uri.path starts_with "/git/"`
- Action:
  - Skip / Bypass (depending on Cloudflare UI)

Keep the allowlist short.

## 6) Verification

- Confirm `/git/*` still works without logging into the web UI:
  - `curl -i https://<host>/git/<owner>/<repo>.git/info/refs?service=git-upload-pack`
- Confirm the Git Hosting Status page is OK:
  - `https://<host>/git-hosting/status`
- Generate a PAT and run a push via the E2E harness:
  - `bash git-hosting/scripts/git-e2e.sh`

## Copy/paste (expressions)

- Cache bypass: `http.request.uri.path starts_with "/git/"`
- Rate limit (reads): `http.request.uri.path starts_with "/git/" and (http.request.method eq "GET" or http.request.method eq "HEAD")`
- Rate limit (writes): `http.request.uri.path starts_with "/git/" and http.request.method eq "POST" and (ends_with(http.request.uri.path, "/git-receive-pack") or http.request.uri.query contains "service=git-receive-pack")`
- Rate limit (missing auth): `http.request.uri.path starts_with "/git/" and (http.request.headers["authorization"][0] eq "")`

Suggested starting thresholds:

- Reads: `1200 / 60s` (mitigation 60s)
- Writes: `120 / 60s` (mitigation 120s)
- Missing auth: `60 / 60s` (mitigation 300s)

## Notes / gotchas

- Cloudflare has request body size limits on proxied traffic (plan-dependent). Very large pushes may fail with `413`/`Request Entity Too Large`. If you need huge pushes, consider:
  - reducing push size (LFS later), or
  - serving Git over a dedicated hostname with different proxying constraints.
- Keep bot protections conservative for `/git/*` — Git clients are not browsers and can be false-positived by aggressive bot challenges.
