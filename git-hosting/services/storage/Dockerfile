FROM node:20-alpine

WORKDIR /app

# git http-backend lives in the git package
RUN apk add --no-cache git

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src

ENV NODE_ENV=production
EXPOSE 7104

CMD ["npm","run","start"]
