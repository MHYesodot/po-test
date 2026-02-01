# Portfolio Network

Monorepo for a portfolio management social network platform.

## Apps

- `apps/web`: Next.js (App Router) + Prisma + NextAuth

## Quick start

One command (installs deps, starts Postgres via Docker, runs migrations, starts dev server):

```bash
bash scripts/dev.sh
```

Manual:

```bash
cd apps/web
cp .env.example .env
npm install
npm run infra:up
npx prisma migrate dev
npm run dev
```

Open http://https://exciting-anywhere-sleeve-greetings.trycloudflare.com

## Notes

- `npm run infra:up` uses ../../docker-compose.yml (requires Docker + Docker Compose) and starts Postgres + MinIO + Neo4j.
- If you already have Postgres running, skip Docker and set `DATABASE_URL` accordingly.

Neo4j defaults:

- Browser UI: https://exciting-anywhere-sleeve-greetings.trycloudflare.com:7475
- Bolt: bolt://localhost:7688
- Override host ports with `NEO4J_HTTP_PORT` / `NEO4J_BOLT_PORT`.

## Media uploads

Uploaded images/videos/audio are stored in MinIO (S3-compatible) and referenced by URL.
