import { defineConfig } from "@playwright/test";
import crypto from "node:crypto";
// A fresh password and teacher code for each run (no credentials live in the repository).
// Set once in the runner; test workers inherit them.
process.env.E2E_PASSWORD ??= `E2e${crypto.randomBytes(6).toString("hex")}A1`;
process.env.E2E_CENTRE_CODE ??= `T-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
// Runs against a freshly seeded, throwaway schema ("upwise_e2e") on port 4300 so tests never touch real data.
// Needs a PostgreSQL server: set E2E_DATABASE_URL (or DATABASE_URL) to a local development database.
const DB = process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL;
if (!DB) throw new Error("Set E2E_DATABASE_URL to a local PostgreSQL database for the end-to-end tests.");
const ENV = `DATABASE_URL='${DB}' DATABASE_SCHEMA=upwise_e2e UPWISE_DATA_DIR=./.e2e-data AI_PROVIDER=none`;
export default defineConfig({
  testDir: "./tests",
  globalSetup: "./mail-sink.ts", // local SMTP sink so password-reset emails can be read by tests
  timeout: 60_000,
  workers: 1, // tests share one seeded database
  reporter: [["list"]],
  use: { baseURL: "http://localhost:4300", viewport: { width: 1360, height: 900 }, trace: "off" },
  webServer: {
    command: `cd ../server && ${ENV} SEED_PASSWORD=${process.env.E2E_PASSWORD} SEED_CENTRE_CODE=${process.env.E2E_CENTRE_CODE} npx tsx src/seed.ts > /dev/null && ${ENV} AUTH_RATE_LIMIT=1000 SMTP_HOST=127.0.0.1 SMTP_PORT=2526 PUBLIC_URL=http://localhost:4300 PORT=4300 npx tsx src/index.ts`,
    url: "http://localhost:4300/api/health", reuseExistingServer: false, timeout: 120_000,
  },
});
