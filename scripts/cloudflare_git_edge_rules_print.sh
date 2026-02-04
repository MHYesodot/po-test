#!/usr/bin/env bash
set -euo pipefail

cat <<'TXT'
Cloudflare Git edge rules (copy/paste)

1) Cache bypass rule
- Expression:
  http.request.uri.path starts_with "/git/"

2) Rate limit rule — reads (clone/fetch)
- Expression:
  http.request.uri.path starts_with "/git/" and (http.request.method eq "GET" or http.request.method eq "HEAD")
- Suggested starting threshold:
  1200 requests per 60 seconds
- Mitigation timeout:
  60 seconds

3) Rate limit rule — writes (push)
- Expression:
  http.request.uri.path starts_with "/git/" and http.request.method eq "POST" and (ends_with(http.request.uri.path, "/git-receive-pack") or http.request.uri.query contains "service=git-receive-pack")
- Suggested starting threshold:
  120 requests per 60 seconds
- Mitigation timeout:
  120 seconds

4) Rate limit rule — missing auth (recommended)
- Expression (missing/empty auth header):
  http.request.uri.path starts_with "/git/" and (http.request.headers["authorization"][0] eq "")
- If the UI rejects that syntax, try:
  http.request.uri.path starts_with "/git/" and (not http.request.headers["authorization"][0])
- Suggested starting threshold:
  60 requests per 60 seconds
- Mitigation timeout:
  300 seconds

5) Optional allowlist rule (example)
- Expression:
  (ip.src in {203.0.113.10 203.0.113.11}) and http.request.uri.path starts_with "/git/"

Verification
- curl -i https://<host>/git/<owner>/<repo>.git/info/refs?service=git-upload-pack
- https://<host>/git-hosting/status
- bash git-hosting/scripts/git-e2e.sh
TXT
