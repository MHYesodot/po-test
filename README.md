# Portfolio Network

Monorepo for a portfolio management social network platform.

It contains:
- A Next.js app (social network) in `apps/web`
- A realtime service in `apps/realtime`
- A WIP “git-hosting” platform blueprint (services + docs) in `git-hosting/`

## TL;DR (local dev)

Start the full dev stack (git-hosting infra + git-hosting services + web infra + realtime + Next.js):

```bash
bash scripts/dev.sh
```

Start only the git-hosting stack (no Next.js):

```bash
bash scripts/dev.sh --git-hosting-only
```

Help:

```bash
bash scripts/dev.sh --help
```

## Repo layout

- `apps/web` — Next.js (App Router) + Prisma + NextAuth; also hosts `/git-hosting/*` UI pages
- `apps/realtime` — node service used by the web app (health: `/health`)
- `git-hosting/` — backend platform work (services + infra + docs)
- `scripts/` — repo-level dev helpers (`dev.sh`, `preflight.sh`, etc.)

## Local URLs & ports

### Portfolio Network (web stack)

- Web app: http://localhost:3000
- Realtime health: http://localhost:8787/health
- Postgres (Docker): `localhost:${POSTGRES_PORT:-5433}`
- MinIO:
	- S3 API: http://localhost:9000
	- Console: http://localhost:9001
- Neo4j:
	- Browser UI: http://localhost:${NEO4J_HTTP_PORT:-7475}
	- Bolt: `bolt://localhost:${NEO4J_BOLT_PORT:-7688}`

### git-hosting (blueprint stack)

Infra (Docker):
- Postgres: `localhost:${GH_POSTGRES_PORT:-5440}`
- Redis: `localhost:${GH_REDIS_PORT:-6385}`
- NATS: `localhost:${GH_NATS_PORT:-4225}`
- NATS monitor: http://localhost:${GH_NATS_MONITOR_PORT:-8225}/varz
- MinIO:
	- S3 API: http://localhost:${GH_MINIO_PORT:-9010}
	- Console: http://localhost:${GH_MINIO_CONSOLE_PORT:-9011}

Services (when started by `bash scripts/dev.sh`):
- metadata: http://localhost:7101/healthz
- auth:     http://localhost:7102/healthz
- router:   http://localhost:7103/healthz
- storage:  http://localhost:7104/healthz
- browse:   http://localhost:7105/healthz

## Environment configuration

### Web app env

The dev script auto-copies `.env.example` → `.env` if needed.

Manual setup:

```bash
cd apps/web
cp .env.example .env
```

See `apps/web/.env.example` for the full list (database, NextAuth, MinIO, realtime secrets, optional OAuth, optional Web Push VAPID).

### git-hosting env

Each service in `git-hosting/services/*` has its own `.env.example`. The dev script auto-copies those on first run.

## Common workflows

### Start/stop infra

Web stack infra (Postgres + MinIO + Neo4j + realtime):

```bash
cd apps/web
npm run infra:up
npm run infra:down
```

Logs:

```bash
cd apps/web
npm run infra:logs
```

### Database migrations (web)

```bash
cd apps/web
npx prisma migrate dev
npx prisma generate
```

### Prisma Studio

```bash
cd apps/web
npm run prisma:studio
```

### git-hosting docs + scripts

- Overview: `git-hosting/README.md`
- Progress tracker: `git-hosting/docs/08_progress_tracker.md`
- E2E scripts: `git-hosting/scripts/*`

## Troubleshooting

- Docker Compose v2 is required (`docker compose`, not `docker-compose`).
- Port conflicts: override ports via env vars (examples: `POSTGRES_PORT`, `NEO4J_HTTP_PORT`, `NEO4J_BOLT_PORT`, `GH_POSTGRES_PORT`).
- Next dev lock: if `apps/web/.next/dev/lock` exists, another `next dev` is likely running.
- Hard reset (data loss): bring infra down and remove Docker volumes.

## Notes

- Media uploads are stored in MinIO (S3-compatible) and referenced by URL.
- Default credentials in compose files are for local dev only; don’t reuse them in production.
