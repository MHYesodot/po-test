# Cloudflare edge rules for Git Smart HTTP (`/git/*`)

Note: this document lives under `git-hosting/docs/**` as a legacy/working planning artifact. Platform-wide standards and contracts are authoritative under `docs/**`.
See: `docs/architecture/docs_topology_migration_plan.md`.

Goal: protect Codeza Git Hosting Smart HTTP endpoints (clone/fetch/push) exposed via the web app domain under `/git/*`.

This is intentionally **path-based** (works even when the app and Git share the same hostname).

## Prereqs

- Your public hostname (e.g. `app.getcodeza.com`) is **proxied** by Cloudflare (orange cloud).
- Git traffic goes through `https://<host>/git/...` (this repo’s design).
- You have storage-side rate limiting enabled too (defense in depth): `git-hosting/services/storage/.env.example`.

Optional (automation):

- You can apply the rate limiting rules via API (instead of clicking in the dashboard): `scripts/cloudflare_apply_git_ratelimits.sh`.
- Requires `CF_API_TOKEN` + `CF_ZONE_ID`.
- You can also apply the cache rule ("Bypass cache") via API: `scripts/cloudflare_apply_git_cache_bypass.sh`.

Plan note:

- Cloudflare plan limits how many **Rate limiting rules** you can have per zone.
  - **Free**: typically 1 rule → recommend **writes (push)** at the edge (doesn’t impact clone/fetch), and rely on storage-origin rate limiting for read/write.
  - **Pro**: typically 2 rules → recommend **writes** + **missing-auth**.
  - **Business/Enterprise**: you can usually run all three (reads/writes/missing-auth).

## 1) Cache rule (recommended)

Git Smart HTTP responses should not be cached by the edge.


This legacy copy is intentionally a thin pointer.
Authoritative runbook:
- `docs/runbooks/cloudflare_git_edge_rules.md`
