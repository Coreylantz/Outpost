import { local } from "./local.config";
import { defineConfig } from "@playwright/test";
import { jobsPath } from "./packages/contracts/index";

const database = process.env.TEST_DATABASE_URL;
if (!database || new URL(database).pathname !== "/job_hunter_test") {
  throw new Error("Set TEST_DATABASE_URL to the dedicated job_hunter_test database.");
}
const baseURL = local.previewOrigin;
export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL },
  webServer: [
    {
      command: "pnpm dev:api",
      url: local.apiOrigin + jobsPath,
      env: { DATABASE_URL: database },
    },
    {
      command: "pnpm --filter @job-hunter/web preview",
      url: baseURL,
    },
  ],
});
