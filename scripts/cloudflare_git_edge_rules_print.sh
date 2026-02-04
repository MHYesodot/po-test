#!/usr/bin/env bash
set -euo pipefail

cat <<'TXT'
Cloudflare Git edge rules (copy/paste)

1) Cache bypass rule
- Expression:
  http.request.uri.path contains "/git/"

2) Rate limit rule — reads (clone/fetch)
- Expression:
  http.request.uri.path contains "/git/" and (http.request.method eq "GET" or http.request.method eq "HEAD")
- Suggested starting threshold:
  1200 requests per 60 seconds
- Mitigation timeout:
  60 seconds

3) Rate limit rule — writes (push)
- Expression:
  http.request.method eq "POST" and http.request.uri.path contains "/git/" and http.request.uri.path contains "/git-receive-pack"
- Suggested starting threshold:
  120 requests per 60 seconds
- Mitigation timeout:
  120 seconds

4) Rate limit rule — missing auth (recommended)
- Expression (missing/empty auth header):
  http.request.uri.path contains "/git/" and len(http.request.headers["authorization"]) eq 0
- Suggested starting threshold:
  60 requests per 60 seconds
- Mitigation timeout:
  300 seconds

Cloudflare plan note
- Free plan typically allows only 1 rate limiting rule per zone.
  If you're on Free, use the missing-auth rule at the edge and rely on origin rate limiting for reads/writes.

5) Optional allowlist rule (example)
- Expression:
  (ip.src in {203.0.113.10 203.0.113.11}) and http.request.uri.path contains "/git/"

Verification
- curl -i https://<host>/git/<owner>/<repo>.git/info/refs?service=git-upload-pack
- https://<host>/git-hosting/status
- bash git-hosting/scripts/git-e2e.sh
TXT
