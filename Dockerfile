# Two images from one file:
#   docker build --target migrate -t counterhand-migrate .   run once per release, needs DATABASE_URL
#   docker build -t counterhand .                            the app, needs DATABASE_URL
FROM node:24-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

FROM deps AS migrate
RUN npm rebuild esbuild
COPY drizzle ./drizzle
COPY scripts/migrate.ts ./scripts/
COPY src/server/db/connection.ts ./src/server/db/
CMD ["npx", "tsx", "scripts/migrate.ts"]

FROM deps AS build
COPY . .
ENV BUILD_STANDALONE=1 NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=4108 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 4108
HEALTHCHECK --interval=30s --timeout=5s CMD ["node", "-e", "fetch('http://127.0.0.1:4108/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server.js"]
