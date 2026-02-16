# Portfolio Network (web)

Next.js (App Router) app for a portfolio management social network.

## Features (MVP)

- User accounts (email + password)
- Profiles (`/u/[username]`)
- Projects with images + live demo links
- Friend requests + accept
- Feed of posts from you + accepted friends
- Posts can include image URLs + a video URL

## Setup

One command from repo root:

```bash
bash scripts/dev.sh
```

Note: `apps/web` infra npm scripts (`infra:*`, `db:*`) are thin wrappers around the canonical repo scripts (see `scripts/web_infra.sh`).

1) Install deps

```bash
cd apps/web
npm install
```

2) Configure env

```bash
cd apps/web
cp .env.example .env
```

Set:

- `DATABASE_URL`
- `NEXTAUTH_URL`
- `NEXTAUTH_SECRET`
- `AUTH_TRUST_HOST` (recommended behind reverse-proxy / Cloudflare Tunnel)
- Optional OAuth:
	- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
	- `GITHUB_ID`, `GITHUB_SECRET`
	- `GITLAB_CLIENT_ID`, `GITLAB_CLIENT_SECRET` (optional `GITLAB_ISSUER`)
	- `APPLE_CLIENT_ID`, `APPLE_CLIENT_SECRET`
- `MINIO_ENDPOINT`
- `MINIO_ACCESS_KEY`
- `MINIO_SECRET_KEY`
- `MINIO_BUCKET`
- `MINIO_PUBLIC_URL`

## Device Push Notifications (Web Push)

This app can send device-level notifications for DMs and in-app notifications using Web Push.

1) Generate VAPID keys:

`npx web-push generate-vapid-keys --json`

2) Set env vars:

- `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (the generated `publicKey`)
- `VAPID_PRIVATE_KEY` (the generated `privateKey`)
- `VAPID_SUBJECT` (optional, e.g. `mailto:admin@getcodeza.com`)

Then go to `/settings/profile` and enable “Device notifications”.

Optional Web Push (device notifications):
	- `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
	- `VAPID_PUBLIC_KEY`
	- `VAPID_PRIVATE_KEY`
	- `VAPID_SUBJECT` (optional)

3) Apply DB schema

```bash
cd apps/web
npm run infra:up
npx prisma migrate deploy
```

If you changed `schema.prisma` and need to create a new migration:

```bash
cd apps/web
npx prisma migrate dev --name <migration_name>
```

Or one command:

```bash
cd apps/web
npm run setup
```

## Run

```bash
cd apps/web
npm run dev
```

Open http://localhost:3000
If you expose the app via a reverse proxy / Cloudflare Tunnel, open your stable public URL (e.g. https://app.your-domain.example).
