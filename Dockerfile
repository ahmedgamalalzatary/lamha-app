# syntax=docker/dockerfile:1
# The API, worker and dashboard images, built from the repo root by deploy/server-deploy.sh:
#   docker build --target api -t tawsela-api .
#   docker build --target worker -t tawsela-worker .
#   docker build --target web --build-arg NEXT_PUBLIC_API_URL=https://api.example.com/v1 -t tawsela-web .
# All share one install and one workspace-package build; later builds reuse them from the cache.
# Packages are kept in a build cache (tawsela-pnpm), so a rebuild downloads only what changed.
# Layers are ordered so a code change rebuilds and re-exports only the small code layers: the
# packages (hundreds of MB) change only with pnpm-lock.yaml. This server's disk is slow at many
# small writes, so that order is what keeps a code-change deploy short.

FROM node:24-slim AS base
RUN corepack enable
WORKDIR /repo

# The manifests first, so a code change does not reinstall the packages. Every workspace's manifest
# comes in, so the lockfile matches; only the API's, the worker's and the dashboard's packages are installed.
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY patches patches
COPY packages/shared/package.json packages/shared/
COPY packages/db/package.json packages/db/
COPY packages/notify/package.json packages/notify/
COPY packages/jobs/package.json packages/jobs/
COPY packages/tsconfig packages/tsconfig
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
COPY apps/demo/package.json apps/demo/
RUN --mount=type=cache,id=tawsela-pnpm,target=/pnpm-store \
    pnpm install --frozen-lockfile --store-dir /pnpm-store --filter "@tawsela/api..." --filter "@tawsela/worker..." --filter "@tawsela/web..."

# The workspace packages, in dependency order: shared, then db, then notify and jobs (both on db).
FROM deps AS shared
COPY packages/shared packages/shared
COPY packages/db packages/db
COPY packages/notify packages/notify
COPY packages/jobs packages/jobs
RUN pnpm --filter @tawsela/shared build && pnpm --filter @tawsela/db build \
  && pnpm --filter @tawsela/notify build && pnpm --filter @tawsela/jobs build

# The API's production packages, from the manifests only: this layer (the big one) is rebuilt and
# re-exported only when pnpm-lock.yaml changes, not on every code change.
FROM base AS api-prod-deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY patches patches
COPY packages/shared/package.json packages/shared/
COPY packages/db/package.json packages/db/
COPY packages/notify/package.json packages/notify/
COPY packages/jobs/package.json packages/jobs/
COPY packages/tsconfig/package.json packages/tsconfig/
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
COPY apps/demo/package.json apps/demo/
RUN --mount=type=cache,id=tawsela-pnpm,target=/pnpm-store \
    pnpm install --frozen-lockfile --prod --store-dir /pnpm-store --filter "@tawsela/api..."

# The worker's production packages, the same way: no HTTP server, sockets or cron packages in it.
FROM base AS worker-prod-deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY patches patches
COPY packages/shared/package.json packages/shared/
COPY packages/db/package.json packages/db/
COPY packages/notify/package.json packages/notify/
COPY packages/jobs/package.json packages/jobs/
COPY packages/tsconfig/package.json packages/tsconfig/
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
COPY apps/demo/package.json apps/demo/
RUN --mount=type=cache,id=tawsela-pnpm,target=/pnpm-store \
    pnpm install --frozen-lockfile --prod --store-dir /pnpm-store --filter "@tawsela/worker..."

# The worker's code.
FROM shared AS worker-build
COPY apps/worker apps/worker
RUN pnpm --filter @tawsela/worker build

# The API's code: compiled here, copied as a small layer of its own.
FROM shared AS api-build
COPY apps/api apps/api
RUN pnpm --filter @tawsela/api build

# The dashboard: a small Next.js server (output "standalone"), not a static export, because
# /stores/[id] takes any store and the pages use Next's cache components.
FROM shared AS web-build
COPY apps/web apps/web
# The browser code gets the API's address at build time (Next inlines NEXT_PUBLIC_*).
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
# The map's Google key (restricted to the dashboard's site); empty builds a dashboard whose map says so.
ARG NEXT_PUBLIC_GOOGLE_MAPS_KEY=
ENV NEXT_PUBLIC_GOOGLE_MAPS_KEY=$NEXT_PUBLIC_GOOGLE_MAPS_KEY
ENV NEXT_TELEMETRY_DISABLED=1
RUN test -n "$NEXT_PUBLIC_API_URL" || { echo "NEXT_PUBLIC_API_URL is required" >&2; exit 1; }
RUN --mount=type=cache,id=tawsela-next,target=/repo/apps/web/.next/cache \
    pnpm --filter @tawsela/web build \
  && mv apps/web/.next/standalone/node_modules /standalone-modules

# The workspace layout as pnpm made it (apps/api/node_modules and each package's node_modules link
# into node_modules/.pnpm and to the other packages). Packages first, then the workspace packages,
# then the API's own files.
FROM node:24-slim AS api
ENV NODE_ENV=production
# Room for what requests throw away (V8's young generation, 16 MB by default): it is cleaned less often, for about
# 100 MB more memory. Measured 2026-12-24, with Node 24.
ENV NODE_OPTIONS=--max-semi-space-size=64
WORKDIR /app
COPY --from=api-prod-deps /repo/node_modules ./node_modules
COPY --from=api-prod-deps /repo/apps/api/node_modules ./apps/api/node_modules
COPY --from=api-prod-deps /repo/packages/db/node_modules ./packages/db/node_modules
COPY --from=api-prod-deps /repo/packages/notify/node_modules ./packages/notify/node_modules
COPY --from=api-prod-deps /repo/packages/jobs/node_modules ./packages/jobs/node_modules
COPY --from=shared /repo/packages/shared/package.json ./packages/shared/
COPY --from=shared /repo/packages/shared/dist ./packages/shared/dist
COPY --from=shared /repo/packages/db/package.json ./packages/db/
COPY --from=shared /repo/packages/db/dist ./packages/db/dist
COPY --from=shared /repo/packages/db/drizzle ./packages/db/drizzle
COPY --from=shared /repo/packages/notify/package.json ./packages/notify/
COPY --from=shared /repo/packages/notify/dist ./packages/notify/dist
COPY --from=shared /repo/packages/jobs/package.json ./packages/jobs/
COPY --from=shared /repo/packages/jobs/dist ./packages/jobs/dist
COPY --from=api-build /repo/apps/api/package.json ./apps/api/
COPY --from=api-build /repo/apps/api/dist ./apps/api/dist
WORKDIR /app/apps/api
USER node
CMD ["node", "dist/main.js"]

# The background worker (campaigns, outreach): the same layout as the API, without migrations or
# HTTP. Its health check reads the heartbeat file the runner writes (/tmp/worker-heartbeat).
FROM node:24-slim AS worker
ENV NODE_ENV=production
WORKDIR /app
COPY --from=worker-prod-deps /repo/node_modules ./node_modules
COPY --from=worker-prod-deps /repo/apps/worker/node_modules ./apps/worker/node_modules
COPY --from=worker-prod-deps /repo/packages/db/node_modules ./packages/db/node_modules
COPY --from=worker-prod-deps /repo/packages/notify/node_modules ./packages/notify/node_modules
COPY --from=worker-prod-deps /repo/packages/jobs/node_modules ./packages/jobs/node_modules
COPY --from=shared /repo/packages/shared/package.json ./packages/shared/
COPY --from=shared /repo/packages/shared/dist ./packages/shared/dist
COPY --from=shared /repo/packages/db/package.json ./packages/db/
COPY --from=shared /repo/packages/db/dist ./packages/db/dist
COPY --from=shared /repo/packages/notify/package.json ./packages/notify/
COPY --from=shared /repo/packages/notify/dist ./packages/notify/dist
COPY --from=shared /repo/packages/jobs/package.json ./packages/jobs/
COPY --from=shared /repo/packages/jobs/dist ./packages/jobs/dist
COPY --from=worker-build /repo/apps/worker/package.json ./apps/worker/
COPY --from=worker-build /repo/apps/worker/dist ./apps/worker/dist
WORKDIR /app/apps/worker
USER node
CMD ["node", "dist/main.js"]

FROM node:24-slim AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
# The traced packages first: the same files on most builds, so the layer is reused.
COPY --from=web-build /standalone-modules ./node_modules
COPY --from=web-build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=web-build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=web-build --chown=node:node /repo/apps/web/public ./apps/web/public
USER node
CMD ["node", "apps/web/server.js"]
