# Deploy (docker-compose)

This project is **not** deployable using the dev docker-compose.yml as-is, because it uses local bind mounts.

There are two deployment modes:

- `docker-compose.deploy.yml`: platforms that can build images from source (needs the full repo, not just the YAML)
- `docker-compose.runmydocker.yml`: platforms that only accept a YAML file and cannot access your source tree (requires pushing images to a registry)

## Option A: Platform supports `build:`

1. Upload `docker-compose.deploy.yml`.
2. Set environment variables in the platform UI:
   - `NEXTAUTH_URL` (public URL of the web app)
   - `NEXTAUTH_SECRET`
    - Git hosting:
       - `GH_AUTH_JWT_SECRET` (required; used by git-hosting auth service)
   - Optional OAuth:
     - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
     - `GITHUB_ID`, `GITHUB_SECRET`
     - `GITLAB_CLIENT_ID`, `GITLAB_CLIENT_SECRET` (optional `GITLAB_ISSUER`)
     - `APPLE_CLIENT_ID`, `APPLE_CLIENT_SECRET`
   - `REALTIME_SECRET`
   - `REALTIME_PUBLISH_SECRET`
   - `NEXT_PUBLIC_REALTIME_WS_URL` (public websocket url)
   - `MINIO_PUBLIC_URL` (public minio/S3 base url)
   - Optional overrides: `POSTGRES_PASSWORD`, `NEO4J_PASSWORD`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_BUCKET`
3. Expose services (depends on your platform constraints):
   - `web:3000` (required)
   - `realtime:8787` (required for websockets unless you proxy it)
   - `minio:9000` (required if `MINIO_PUBLIC_URL` points to minio)

Git hosting note:
- `docker-compose.deploy.yml` runs the git-hosting services internally.
- Git clone/push happens over the web app domain via `https://<your-domain>/git/...` (Next.js proxies `/git/*` to the internal storage service), so you typically do NOT expose any additional ports.

## Option B: Platform does NOT support builds

You must push images to a registry (Docker Hub / GHCR) and replace `build:` with `image:`.

## Notes

- If your platform can only expose **one** service, you must proxy `realtime` and `minio` behind the same domain (not included here).
- Free tiers often have limited RAM/CPU; Neo4j + Postgres + Next.js may exceed limits.

## RunMyDocker (YAML-only) quickstart

RunMyDocker errors like `unable to prepare context: .../apps/web not found` mean the platform only received the YAML, so it cannot build from `build.context`.

1. Build & push images (Docker Hub example):
   - IMPORTANT: `NEXTAUTH_URL` must be provided at image build time too (next-auth bakes it into the client bundle).
   - `docker build --build-arg NEXTAUTH_URL=https://your-public-domain.example -t <dockerhub_user>/po-test-web:latest apps/web`
   - `docker build -t <dockerhub_user>/po-test-realtime:latest apps/realtime`
   - `docker push <dockerhub_user>/po-test-web:latest`
   - `docker push <dockerhub_user>/po-test-realtime:latest`
2. Upload `docker-compose.runmydocker.yml`.
3. Set env vars in the platform UI:
   - `WEB_IMAGE=<dockerhub_user>/po-test-web:latest`
   - `REALTIME_IMAGE=<dockerhub_user>/po-test-realtime:latest`
   - `NEXTAUTH_URL` (web public URL)
   - `NEXTAUTH_SECRET`
   - Optional OAuth:
     - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
     - `GITHUB_ID`, `GITHUB_SECRET`
     - `GITLAB_CLIENT_ID`, `GITLAB_CLIENT_SECRET` (optional `GITLAB_ISSUER`)
     - `APPLE_CLIENT_ID`, `APPLE_CLIENT_SECRET`
   - `REALTIME_SECRET`
   - `REALTIME_PUBLISH_SECRET`
   - `NEXT_PUBLIC_REALTIME_WS_URL` (wss://.../ws)
   - `MINIO_PUBLIC_URL` (minio public URL)

Notes:
- RunMyDocker free tier shows a **5 containers limit**; `docker-compose.runmydocker.yml` intentionally omits Neo4j because the app treats Neo4j as optional when `NEO4J_*` env vars are not set.

Proxy/tunnel note:
- If you run behind Cloudflare Tunnel / reverse-proxy, set `AUTH_TRUST_HOST=true` so NextAuth can safely derive the origin from `X-Forwarded-Host` / `X-Forwarded-Proto`.

Cloudflare security note (Git Hosting):
- If you expose Git clone/push via `https://<host>/git/...`, apply edge cache-bypass + rate limiting rules for `/git/*`.
- Runbook: `git-hosting/docs/runbooks/cloudflare_git_edge_rules.md`

Update (2026-01-29):
- `docker-compose.runmydocker.yml` now includes Neo4j (5 containers total) and removes the `minio-init` service.
- The web app performs best-effort bucket creation + public-read policy via S3 API before uploading, so MinIO does not require a separate init container.
