# syntax=docker/dockerfile:1

FROM node:22-slim AS node-bun-base
WORKDIR /app

# Verify Node >= 22.18.0 and install Bun matching the repository lockfile (bun.lock)
RUN node -e "const [maj,min]=process.versions.node.split('.').map(Number); if(maj<22||(maj===22&&min<18)) process.exit(1);" \
  && npm install -g bun@1.4.5 \
  && npm cache clean --force

FROM node-bun-base AS builder
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY tsconfig.json vite.config.ts index.html favicon.ico firebase-applet-config.json ./
COPY public ./public
COPY src ./src
COPY server.ts ./

RUN npm run build

FROM node-bun-base AS prod-deps
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM node:22-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

RUN chown node:node /app

COPY --chown=node:node --from=prod-deps /app/node_modules ./node_modules
COPY --chown=node:node package.json firebase-applet-config.json server.ts ./
COPY --chown=node:node src/server ./src/server
COPY --chown=node:node src/utils ./src/utils
COPY --chown=node:node --from=builder /app/dist ./dist

USER node

EXPOSE 3000

CMD ["node", "server.ts"]
