# Multi-stage production Dockerfile for @codeorbit/server
# ADR-004: This container NEVER mounts docker.sock or installs docker CLI.

FROM node:24-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json shared/package.json
COPY server/package.json server/package.json
COPY client/package.json client/package.json
COPY runner/package.json runner/package.json
COPY terminal-service/package.json terminal-service/package.json

RUN npm ci --ignore-scripts

COPY shared ./shared
COPY server ./server

RUN npm run build --workspace=@codeorbit/shared && npm run build --workspace=@codeorbit/server

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY shared/package.json shared/package.json
COPY server/package.json server/package.json
COPY client/package.json client/package.json
COPY runner/package.json runner/package.json
COPY terminal-service/package.json terminal-service/package.json

RUN npm ci --omit=dev --ignore-scripts

COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/server/dist ./server/dist

USER node
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/api/v1/healthz || exit 1

CMD ["node", "server/dist/server.js"]
