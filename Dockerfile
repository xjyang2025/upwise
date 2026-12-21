# Upwise: one Node process serving the API and the built web app.
# All data (records and uploads) lives in PostgreSQL: set DATABASE_URL. Nothing important is kept on this container's disk.

FROM node:22-bookworm-slim AS client
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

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
# Node runs the server itself, with tsx loaded as a TypeScript loader. Going through npx would add two more Node
# processes (about 125 MB), which Render's free plan (512 MB) can't spare while a scan is being read.
CMD ["node", "--import", "tsx", "src/index.ts"]
