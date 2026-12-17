import { migrate } from "drizzle-orm/node-postgres/migrator";
import { join } from "node:path";
import { connect } from "./index";

const database = connect();
try {
  await migrate(database, { migrationsFolder: join(import.meta.dirname, "drizzle") });
} finally {
  await database.$client.end();
}
