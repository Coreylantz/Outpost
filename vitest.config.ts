import { existsSync } from "node:fs";
import { defineConfig } from "vitest/config";

if (existsSync(".env")) process.loadEnvFile();

export default defineConfig({ test: { include: ["{apps,packages}/**/*.test.{ts,tsx}"] } });
