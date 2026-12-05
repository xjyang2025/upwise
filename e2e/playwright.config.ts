import { defineConfig } from "@playwright/test";
import crypto from "node:crypto";
// A fresh password and teacher code for each run (no credentials live in the repository).
// Set once in the runner; test workers inherit them.
process.env.E2E_PASSWORD ??= `E2e${crypto.randomBytes(6).toString("hex")}A1`;
process.env.E2E_CENTRE_CODE ??= `T-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
// Runs against a freshly seeded, throwaway database on port 4300 so tests never touch real data.
const DATA = "./.e2e-data";
export default defineConfig({
  testDir: "./tests",
  globalSetup: "./mail-sink.ts", // local SMTP sink so password-reset emails can be read by tests
  timeout: 60_000,
  workers: 1, // tests share one seeded database
  reporter: [["list"]],
  use: { baseURL: "http://localhost:4300", viewport: { width: 1360, height: 900 }, trace: "off" },
  webServer: {
    command: `cd ../server && rm -rf ${DATA} && UPWISE_DATA_DIR=${DATA} AI_PROVIDER=none SEED_PASSWORD=${process.env.E2E_PASSWORD} SEED_CENTRE_CODE=${process.env.E2E_CENTRE_CODE} npx tsx src/seed.ts > /dev/null && UPWISE_DATA_DIR=${DATA} AI_PROVIDER=none AUTH_RATE_LIMIT=1000 SMTP_HOST=127.0.0.1 SMTP_PORT=2526 PUBLIC_URL=http://localhost:4300 PORT=4300 npx tsx src/index.ts`,
    url: "http://localhost:4300/api/health", reuseExistingServer: false, timeout: 120_000,
  },
});
