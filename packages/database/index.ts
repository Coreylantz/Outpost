import { drizzle } from "drizzle-orm/node-postgres";
export { excludedCompanies, jobs, integrationSettings } from "./schema";
export { desc, eq } from "drizzle-orm";

export function connect(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error("DATABASE_URL is required.");
  return drizzle(connectionString);
}
