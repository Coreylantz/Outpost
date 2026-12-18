import { drizzle } from "drizzle-orm/node-postgres";
export {
  opportunities,
  profiles,
  runs,
  excludedCompanies,
  jobs,
  integrationSettings,
  employers,
  industries,
  employerIndustries,
} from "./schema";
export {
  sql,
  desc,
  eq,
  ne,
  and,
  or,
  arrayOverlaps,
  arrayContains,
  inArray,
  isNull,
  not,
} from "drizzle-orm";
export type { SQL } from "drizzle-orm";

export function connect(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error("DATABASE_URL is required.");
  return drizzle(connectionString);
}
