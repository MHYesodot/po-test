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
- `MINIO_ENDPOINT`
- `MINIO_ACCESS_KEY`
- `MINIO_SECRET_KEY`
- `MINIO_BUCKET`
- `MINIO_PUBLIC_URL`

3) Apply DB schema

```bash
cd apps/web
npm run infra:up
npx prisma migrate dev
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

Open https://exciting-anywhere-sleeve-greetings.trycloudflare.com
