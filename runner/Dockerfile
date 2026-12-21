# Isolated @codeorbit/runner production Dockerfile (ADR-004 / ADR-008)
# Deploy only on an isolated runner host/VPC with gVisor (runsc) or Firecracker for untrusted code.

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
COPY runner ./runner

RUN npm run build --workspace=@codeorbit/shared && npm run build --workspace=@codeorbit/runner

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
COPY --from=builder /app/runner/dist ./runner/dist

USER node
EXPOSE 4100

CMD ["node", "runner/dist/index.js"]
