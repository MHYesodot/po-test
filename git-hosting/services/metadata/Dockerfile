FROM node:20-bookworm-slim

WORKDIR /app

# Prisma (engine) + TLS
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src

# Ensure Prisma client exists for runtime.
RUN npx prisma generate

ENV NODE_ENV=production
EXPOSE 7101

CMD ["npm","run","start"]
