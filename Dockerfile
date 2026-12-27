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
RUN mkdir -p /data/files && chown node:node /data/files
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
