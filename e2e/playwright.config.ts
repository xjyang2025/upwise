import { defineConfig } from "@playwright/test";
// Runs against a freshly seeded, throwaway database on port 4300 so tests never touch real data.
const DATA = "./.e2e-data";
export default defineConfig({
  testDir: "./tests",
  timeout: 60_000,
  workers: 1, // tests share one seeded database
  reporter: [["list"]],
  use: { baseURL: "http://localhost:4300", viewport: { width: 1360, height: 900 }, trace: "off" },
  webServer: {
    command: `cd ../server && rm -rf ${DATA} && UPWISE_DATA_DIR=${DATA} AI_PROVIDER=none npx tsx src/seed.ts > /dev/null && UPWISE_DATA_DIR=${DATA} AI_PROVIDER=none PORT=4300 npx tsx src/index.ts`,
    url: "http://localhost:4300/api/health", reuseExistingServer: false, timeout: 120_000,
  },
});
