# Isolated @codeorbit/terminal-service production Dockerfile (Phase 7.1 / C4 / C5)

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
COPY terminal-service ./terminal-service

RUN npm run build --workspace=@codeorbit/shared && npm run build --workspace=@codeorbit/terminal-service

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
COPY --from=builder /app/terminal-service/dist ./terminal-service/dist

USER node
EXPOSE 4200

CMD ["node", "terminal-service/dist/index.js"]
