# Upwise: one Node process serving the API and the built web app.
# Data (SQLite + uploads) lives in /var/data — mount a persistent disk there.

FROM node:22-bookworm-slim AS client
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# The full image ships python3, make and g++, needed to compile better-sqlite3.
FROM node:22-bookworm AS server
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
# Dev dependencies are kept: the server runs its TypeScript with tsx.
RUN npm ci

FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    PORT=4000 \
    UPWISE_DATA_DIR=/var/data \
    UPWISE_PUBLIC_DIR=/app/client/dist
WORKDIR /app/server
COPY --from=server /app/server/node_modules ./node_modules
COPY server/ ./
COPY --from=client /app/client/dist /app/client/dist
RUN mkdir -p /var/data && chown -R node:node /var/data /app
USER node
EXPOSE 4000
CMD ["npx", "tsx", "src/index.ts"]
