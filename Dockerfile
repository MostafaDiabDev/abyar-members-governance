FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN BUILD_STANDALONE=1 npm run build

# Web: runtime database login only. Never pass MIGRATION_DATABASE_URL to this container.
FROM node:24-bookworm-slim AS web
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=root:root /app/.next/standalone ./
COPY --from=build --chown=root:root /app/.next/static ./.next/static
COPY --from=build --chown=root:root /app/public ./public
COPY --from=build /app/scripts/hosting-check.mjs ./scripts/hosting-check.mjs
COPY --from=build /app/src/server/hosting.mjs /app/src/server/config.mjs /app/src/server/keyring.mjs /app/src/server/scanner.mjs ./src/server/
RUN mkdir -p /data/files /app/.next/cache && chown node:node /data/files /app/.next/cache
USER node
EXPOSE 3000
HEALTHCHECK CMD node -e "fetch('http://127.0.0.1:3000/api/health?ready=1').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node","server.js"]

# Tools: migrations (owner connection) and the background worker (abyar_worker connection).
FROM node:24-bookworm-slim AS tools
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY scripts ./scripts
COPY src ./src
COPY db ./db
USER node
CMD ["node","scripts/worker.mjs"]

# Owner-only operational image: PostgreSQL 16 client tools match the supplied DB version.
# The database image does not start a server here; only explicitly requested commands run.
FROM postgres:16-bookworm AS ops
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates libstdc++6 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /data/files /data/backups && chown -R 1000:1000 /data
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=tools --chown=1000:1000 /app/ /app/
USER 1000:1000
ENTRYPOINT []
CMD ["node","scripts/hosting-check.mjs","owner"]
