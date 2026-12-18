import { existsSync } from "node:fs";
import { configDefaults, defineConfig } from "vitest/config";

if (existsSync(".env")) process.loadEnvFile();

const databaseTests = ["apps/api/src/{jobs,discovery,employers}.test.ts"];
export default defineConfig({
  test: {
    projects: [
      { test: { name: "database", include: databaseTests, fileParallelism: false } },
      {
        test: {
          name: "isolated",
          include: ["{apps,packages}/**/*.test.{ts,tsx}"],
          exclude: [...configDefaults.exclude, ...databaseTests],
        },
      },
    ],
  },
});
