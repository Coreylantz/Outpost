import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";
import { apiPort, jobsPath } from "./packages/contracts/index";

if (existsSync(".env")) process.loadEnvFile();
const database = process.env.TEST_DATABASE_URL;
if (!database || new URL(database).pathname !== "/job_hunter_test") {
  throw new Error("Set TEST_DATABASE_URL to the dedicated job_hunter_test database.");
}
const baseURL = "http://127.0.0.1:4173";
export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL },
  webServer: [
    {
      command: "pnpm dev:api",
      url: `http://127.0.0.1:${apiPort}${jobsPath}`,
      env: { DATABASE_URL: database },
    },
    {
      command: "pnpm --filter @job-hunter/web preview --host 127.0.0.1 --strictPort",
      url: baseURL,
    },
  ],
});
