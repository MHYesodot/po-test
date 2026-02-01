# syntax=docker/dockerfile:1

FROM node:20-alpine AS deps
WORKDIR /app

COPY package.json package-lock.json ./

# prisma generate runs during postinstall; ensure schema/config exist at install time
COPY prisma ./prisma
COPY prisma.config.ts ./prisma.config.ts

RUN npm ci


FROM node:20-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# NextAuth needs NEXTAUTH_URL at build-time for the client bundle.
# If it's missing, next-auth defaults the client baseUrl to http://https://exciting-anywhere-sleeve-greetings.trycloudflare.com
# which causes sign-in/sign-out redirects to go to localhost on external devices.
ARG NEXTAUTH_URL
ENV NEXTAUTH_URL=${NEXTAUTH_URL}

# Fail fast so we don't accidentally ship an image that redirects to localhost.
RUN test -n "$NEXTAUTH_URL"

# Next.js build may evaluate route modules that import env-dependent code.
# Provide safe dummy values at build time; runtime values come from docker-compose.
ENV DATABASE_URL=postgresql://postgres:postgres@localhost:5432/portfolio_network?schema=public
ENV NEXTAUTH_SECRET=buildtime_dummy
ENV REALTIME_SECRET=buildtime_dummy
ENV REALTIME_PUBLISH_SECRET=buildtime_dummy
ENV MINIO_PUBLIC_URL=https://exciting-anywhere-sleeve-greetings.trycloudflare.com:9000
ENV MINIO_ACCESS_KEY=minio
ENV MINIO_SECRET_KEY=minio12345
ENV MINIO_BUCKET=portfolio-network
ENV MINIO_ENDPOINT=https://exciting-anywhere-sleeve-greetings.trycloudflare.com:9000
ENV MINIO_REGION=us-east-1
ENV NEO4J_URI=bolt://localhost:7687
ENV NEO4J_USER=neo4j
ENV NEO4J_PASSWORD=neo4j

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Ensure Prisma client exists for the build (Next.js routes import it)
RUN npx prisma generate
RUN npm run build


FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Only copy what we need at runtime
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma.config.ts ./prisma.config.ts

EXPOSE 3000

# Migrations should be run via docker-compose command override (so it can connect to DB)
CMD ["npm", "run", "start"]
