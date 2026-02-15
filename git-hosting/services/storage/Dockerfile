FROM node:20-bookworm-slim

WORKDIR /app

# Provides `git http-backend` (Smart HTTP)
RUN apt-get update \
	&& apt-get install -y --no-install-recommends git ca-certificates \
	&& rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src

ENV NODE_ENV=production
EXPOSE 7104

CMD ["npm","run","start"]
