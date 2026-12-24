# syntax=docker/dockerfile:1@sha256:4edf897a3ffa55b89f906fc8cc78afdb3f1834cc9c7083565e611a8a7d5fe99e

# ---- Base: Node + pinned pnpm ----
FROM node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS base
RUN npm install -g pnpm@11.9.0
WORKDIR /app

# ---- deps: install all dependencies, cached on the lockfile ----
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# --ignore-scripts: skip lifecycle scripts (pnpm 11 otherwise errors on unapproved build
# scripts with no interactive approve-builds in Docker). The packages that have build scripts
# (sharp, esbuild, etc.) ship prebuilt platform binaries via optional deps, and the rest
# (@sentry/cli download, openapi-generator-cli, core-js) aren't needed to build the app.
RUN pnpm install --frozen-lockfile --ignore-scripts

# ---- build: produce the Next.js standalone output ----
FROM base AS build
# sentry-cli reads the system CA store, which the slim image lacks; Node ships its own.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Public build args: REAL values, inlined into the client bundle at build time.
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_PRICE_API_URL
ARG NEXT_PUBLIC_GOOGLE_CLIENT_ID
ARG NEXT_PUBLIC_UMAMI_WEBSITE_ID
ARG NEXT_PUBLIC_SENTRY_DSN
ARG SENTRY_ENVIRONMENT
# Commit SHA from CI; doubles as the Sentry release name the source maps attach to.
ARG GIT_SHA
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL \
    NEXT_PUBLIC_PRICE_API_URL=$NEXT_PUBLIC_PRICE_API_URL \
    NEXT_PUBLIC_GOOGLE_CLIENT_ID=$NEXT_PUBLIC_GOOGLE_CLIENT_ID \
    NEXT_PUBLIC_UMAMI_WEBSITE_ID=$NEXT_PUBLIC_UMAMI_WEBSITE_ID \
    NEXT_PUBLIC_SENTRY_DSN=$NEXT_PUBLIC_SENTRY_DSN \
    SENTRY_ENVIRONMENT=$SENTRY_ENVIRONMENT

ENV NEXT_TELEMETRY_DISABLED=1

# Placeholder SERVER env, scoped to the build command only (not persisted as image
# metadata). They satisfy src/lib/server-env.ts, which modules read at import time; none
# are NEXT_PUBLIC, so nothing is baked into the output, and real values come from the
# container at runtime.
# SENTRY_AUTH_TOKEN arrives as a BuildKit secret so it never lands in a layer of this public
# image; when CI passes no secret, the build skips the source map upload.
RUN --mount=type=secret,id=sentry_auth_token,env=SENTRY_AUTH_TOKEN \
    BETTER_AUTH_URL=http://localhost:3000 \
    BETTER_AUTH_SECRET=build-time-placeholder \
    GOOGLE_CLIENT_SECRET=build-time-placeholder \
    FACEBOOK_CLIENT_ID=build-time-placeholder \
    FACEBOOK_CLIENT_SECRET=build-time-placeholder \
    RESEND_API_KEY=build-time-placeholder \
    EMAIL_FROM=build@example.com \
    CIJENE_API_URL=http://localhost \
    DATABASE_URL=postgresql://placeholder:placeholder@localhost:5432/placeholder \
    pnpm build

# ---- migrator-bundle: the migrate script and its two dependencies as one file ----
FROM base AS migrator-bundle
COPY --from=deps /app/node_modules ./node_modules
COPY scripts/migrate.mjs ./scripts/
# pg still calls require(), which an ESM bundle only has through createRequire.
RUN ./node_modules/.bin/esbuild scripts/migrate.mjs --bundle --platform=node --format=esm \
    --minify --outfile=dist/migrate.mjs \
    --banner:js="import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);"

# ---- migrator: one-shot job that applies drizzle/ and exits, no app source ----
FROM node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS migrator
WORKDIR /app
# The job runs on node alone, so the package managers go; they carry most of the image's known vulnerabilities.
RUN rm -rf /usr/local/lib/node_modules /opt/yarn-* /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
COPY --from=migrator-bundle /app/dist/migrate.mjs ./
COPY drizzle ./drizzle
USER node
CMD ["node", "migrate.mjs"]

# ---- runner: minimal runtime image with the standalone server ----
FROM node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS runner
ARG GIT_SHA
ENV GIT_SHA=$GIT_SHA
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
WORKDIR /app

# The server runs on node alone, so the package managers go; they carry most of the image's known vulnerabilities.
RUN rm -rf /usr/local/lib/node_modules /opt/yarn-* /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
RUN useradd -r -u 1001 -m nextjs

# Standalone server bundle + static assets + public dir (the three pieces a
# standalone Next.js app needs at runtime). --chown so the non-root user owns .next
# and can write the runtime image/ISR cache (/app/.next/cache).
COPY --from=build --chown=nextjs:nextjs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nextjs /app/.next/static ./.next/static
COPY --from=build --chown=nextjs:nextjs /app/public ./public

USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
