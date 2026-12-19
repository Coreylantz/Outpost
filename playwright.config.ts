import { localConfig } from "./local.config";
import { defineConfig } from "@playwright/test";
import { jobsPath } from "./packages/contracts/index";

const database = process.env.TEST_DATABASE_URL;
if (!database || new URL(database).pathname !== "/job_hunter_test") {
  throw new Error("Set TEST_DATABASE_URL to the dedicated job_hunter_test database.");
}
// Its own API port keeps the suite and its test database apart from a running dev API.
const e2eApiPort = "3101";
const env = { DATABASE_URL: database, API_PORT: e2eApiPort };
const local = localConfig({ ...process.env, ...env });
const baseURL = local.previewOrigin;
export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL },
  webServer: [
    {
      command: "pnpm dev:api",
      url: local.apiOrigin + jobsPath,
      env,
    },
    {
      command: "pnpm --filter @job-hunter/web preview",
      url: baseURL,
      env,
    },
  ],
});
