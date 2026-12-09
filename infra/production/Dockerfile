FROM node:22.23.0-bookworm-slim AS base
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN npm install --global npm@10.9.8 && npm ci
COPY apps/api apps/api
RUN npm run db:generate && npm run build -w @codeclass/api

FROM build AS maintenance
ENV NODE_ENV=production
WORKDIR /app/apps/api
USER node
CMD ["node", "../../node_modules/prisma/build/index.js", "migrate", "deploy"]

FROM build AS web-build
COPY apps/web apps/web
# Schema generation only. No deployment database, mail settings or credentials.
RUN DATABASE_URL=postgresql://localhost/codeclass npm run contract:generate && npm run build -w @codeclass/web

FROM caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0 AS proxy
COPY infra/production/Caddyfile /etc/caddy/Caddyfile
COPY --from=web-build /app/apps/web/dist /srv

FROM build AS production-dependencies
RUN npm prune --omit=dev

FROM node:22.23.0-alpine3.24 AS runtime
RUN apk upgrade --no-cache
WORKDIR /app
ENV NODE_ENV=production
COPY --from=production-dependencies --chown=node:node /app/node_modules node_modules
COPY --from=build --chown=node:node /app/package*.json ./
COPY --from=build --chown=node:node /app/apps/api/package.json apps/api/package.json
COPY --from=build --chown=node:node /app/apps/api/dist apps/api/dist
COPY --chown=node:node scripts/monitor.mjs scripts/monitor.mjs
# npm is a build/maintenance tool and is not required by the runtime.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
USER node
CMD ["node", "apps/api/dist/main.js"]
