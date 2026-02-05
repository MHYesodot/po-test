# Portfolio Network

Monorepo for a portfolio management social network platform.

This README is meant to be the **gateway** to the project: fast start, clear mental model, and a deep reference when you need it.

It contains:
- A Next.js app (social network) in `apps/web`
- A realtime service in `apps/realtime`
- A WIP “git-hosting” platform blueprint (services + docs) in `git-hosting/`

## Quick navigation

- Start here: [TL;DR](#tldr-local-dev) → `bash scripts/dev.sh`
- “What’s running?”: [Dynamic quick reference](#dynamic-quick-reference)
- “How does it fit?”: [Architecture](#architecture-visual)
- “Where is that file?”: [Key files](#key-files)
- “I’m stuck”: [Troubleshooting](#troubleshooting)

## Table of contents

- [TL;DR (local dev)](#tldr-local-dev)
- [Dynamic quick reference](#dynamic-quick-reference)
- [Repo layout](#repo-layout)
- [Architecture (visual)](#architecture-visual)
	- [Dev stack at a glance](#dev-stack-at-a-glance)
	- [Dev startup sequence](#dev-startup-sequence)
	- [Create a post with media](#create-a-post-with-media)
	- [Notifications + DMs](#notifications--dms)
	- [Simplified data model](#simplified-data-model)
- [Local URLs & ports](#local-urls--ports)
- [Environment configuration](#environment-configuration)
- [Common workflows](#common-workflows)
- [Troubleshooting](#troubleshooting)
- [Key files](#key-files)
- [Where to read next](#where-to-read-next)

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

## Dynamic quick reference

Print the local URLs/ports based on your current env overrides:

```bash
bash scripts/urls.sh
```

Check which services are up (exits non-zero if anything is down):

```bash
bash scripts/status.sh
```

## Repo layout

- `apps/web` — Next.js (App Router) + Prisma + NextAuth; also hosts `/git-hosting/*` UI pages
- `apps/realtime` — node service used by the web app (health: `/health`)
- Neo4j (Docker) — used as a graph layer for social graph / follow relationships and feed queries
- `git-hosting/` — backend platform work (services + infra + docs)
- `scripts/` — repo-level dev helpers (`dev.sh`, `preflight.sh`, etc.)

## Architecture (visual)

### Dev stack at a glance

```mermaid
flowchart LR
  Dev[Developer] -->|browser| Web[apps/web (Next.js)]
  Web -->|HTTP| RT[apps/realtime]
  Web -->|SQL| PG[(Postgres)]
  Web -->|S3 API| MinIO[(MinIO)]
  Web -->|Graph (Bolt)| Neo4j[(Neo4j)]

  Web -->|HTTP| GH_UI["/git-hosting/* (UI routes)"]

  subgraph GitHosting[git-hosting blueprint]
    GH_UI -->|HTTP| GH_Meta[metadata :7101]
    GH_UI -->|HTTP| GH_Auth[auth :7102]
    GH_UI -->|HTTP| GH_Router[router :7103]
    GH_UI -->|HTTP| GH_Storage[storage :7104]
    GH_UI -->|HTTP| GH_Browse[browse :7105]
    GH_Meta -->|pub/sub| NATS[(NATS JetStream)]
    GH_Auth --> GH_PG[(gh Postgres)]
    GH_Meta --> GH_PG
    GH_Storage --> GH_MinIO[(gh MinIO)]
  end
```

### Dev startup sequence

```mermaid
sequenceDiagram
  autonumber
  actor Dev as Developer
  participant DevSh as scripts/dev.sh
  participant Pre as scripts/preflight.sh
  participant GHInfra as git-hosting infra
  participant GHServices as git-hosting services
  participant WebInfra as web infra
  participant Prisma as Prisma
  participant Next as Next.js dev

  Note over GHInfra: docker compose up -d (git-hosting)
  Note over GHServices: npm install + migrate + dev (7101-7105)
  Note over WebInfra: docker compose up -d (db/minio/neo4j/realtime)

  Dev->>DevSh: bash scripts/dev.sh
  DevSh->>Pre: validate env (skip connectivity by default)
  DevSh->>GHInfra: docker compose up -d
  DevSh->>GHServices: npm install + migrate + dev (7101-7105)
  DevSh->>WebInfra: npm run infra:up (db/minio/neo4j/realtime)
  DevSh->>Prisma: migrate dev + generate
  DevSh->>Next: npm run dev
```

### Create a post with media

```mermaid
flowchart LR
  U[User] -->|compose| UI[Next.js UI]
  UI -->|request upload| API[Next.js API routes]
  API -->|put object| S3[(MinIO S3)]
  UI -->|submit post| API
  API -->|persist| DB[(Postgres)]
  API -->|emit event| RT[Realtime service]
  RT -->|push refresh| Others[Other clients]
```

### Feed query (why Neo4j exists)

Neo4j is used as a graph layer to answer questions like “who do I follow?” / “who are my friends?” efficiently.

```mermaid
flowchart LR
  Client[Client] --> Web[Next.js]
  Web -->|graph query| Neo4j[(Neo4j)]
  Web -->|fetch posts| PG[(Postgres)]
  Neo4j -->|ids| Web
  PG -->|posts| Web
  Web --> Client
```

### Notifications + DMs

```mermaid
flowchart LR
  A[Actor] -->|likes/comments/DM| Web[Next.js]
  Web --> DB[(Postgres)]
  Web --> RT[Realtime]
  Web --> WP[Web Push (optional)]
  RT -->|refresh signals| Clients[Clients]
  WP -->|device notification| Devices[Browsers]
```

### Simplified data model

This is intentionally simplified. For the full schema, see [apps/web/prisma/schema.prisma](apps/web/prisma/schema.prisma).

```mermaid
erDiagram
  USER ||--o{ PROJECT : owns
  USER ||--o{ POST : authors
  PROJECT ||--o{ POST : attaches
  POST ||--o{ POST_COMMENT : has
  USER ||--o{ POST_COMMENT : writes
  POST ||--o{ POST_LIKE : receives
  USER ||--o{ POST_LIKE : gives
  USER ||--o{ DIRECT_MESSAGE : messages
  USER ||--o{ NOTIFICATION : has
  USER ||--o{ FRIENDSHIP : relationships

  USER {
    string id
    string email
    string username
  }
  PROJECT {
    string id
    string ownerId
    string title
    string visibility
  }
  POST {
    string id
    string authorId
    string projectId
    string visibility
  }
  DIRECT_MESSAGE {
    string id
    string senderId
    string recipientId
  }
  POST_COMMENT {
    string id
    string postId
    string authorId
    string parentId
  }
  POST_LIKE {
    string id
    string postId
    string userId
    string reaction
  }
  FRIENDSHIP {
    string id
    string requesterId
    string addresseeId
    string status
  }
  NOTIFICATION {
    string id
    string userId
    string type
    string href
  }
```

### How `bash scripts/dev.sh` behaves

- Runs a preflight that validates env (and can optionally do connectivity checks).
- Boots git-hosting infra + services (unless you pass `--git-hosting-only`, in which case it stops before Next.js).
- Boots web infra via Docker Compose, runs Prisma migrations, and starts Next.js.

## Local URLs & ports

### Portfolio Network (web stack)

- Web app: http://localhost:3000
- Realtime health: http://localhost:8787/health
- Postgres (Docker): `localhost:${POSTGRES_PORT:-5433}` (when started via `npm run infra:up` / `scripts/dev.sh`)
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

Tip: to validate you’re not missing anything important:

```bash
bash scripts/preflight.sh
```

### git-hosting env

Each service in `git-hosting/services/*` has its own `.env.example`. The dev script auto-copies those on first run.

## Common workflows

### The “one command” dev loop

From the repo root:

```bash
bash scripts/dev.sh
```

Stop everything:

```bash
bash scripts/stop.sh
```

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

## Key files

These links are meant to act like a “dynamic navigation sidebar” for the repo.

- Root docs
  - [DEPLOY.md](DEPLOY.md)
  - [docker-compose.yml](docker-compose.yml) (infra entry point)
- Dev scripts (start here)
  - [scripts/dev.sh](scripts/dev.sh) (boot everything)
  - [scripts/stop.sh](scripts/stop.sh) (stop everything)
  - [scripts/preflight.sh](scripts/preflight.sh) (env validation)
  - [scripts/urls.sh](scripts/urls.sh) (prints ports/URLs)
  - [scripts/status.sh](scripts/status.sh) (health checks)
- Web app
  - [apps/web/README.md](apps/web/README.md)
  - [apps/web/.env.example](apps/web/.env.example)
  - [apps/web/prisma/schema.prisma](apps/web/prisma/schema.prisma)
  - [apps/web/src/app](apps/web/src/app) (routes)
  - [apps/web/src/components](apps/web/src/components) (UI)
- Realtime
  - [apps/realtime/src/server.ts](apps/realtime/src/server.ts)
- git-hosting blueprint
  - [git-hosting/README.md](git-hosting/README.md)
  - [git-hosting/infra/docker-compose.yml](git-hosting/infra/docker-compose.yml)
  - [git-hosting/docs/08_progress_tracker.md](git-hosting/docs/08_progress_tracker.md)
	- `git-hosting/infra/docker-compose.yml`
	- `git-hosting/docs/08_progress_tracker.md`

## Where to read next

- Web app details: `apps/web/README.md`
- git-hosting overview: `git-hosting/README.md`
- git-hosting progress tracker: `git-hosting/docs/08_progress_tracker.md`
- Deployment notes: `DEPLOY.md`

## Notes

- Media uploads are stored in MinIO (S3-compatible) and referenced by URL.
- Default credentials in compose files are for local dev only; don’t reuse them in production.
