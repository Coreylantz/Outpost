import type { Integrations } from "@outpost/contracts";
import { eq, integrationSettings } from "@outpost/database";

import type { Database } from "../utils/database";

export async function readIntegration(db: Pick<Database, "select">, name: keyof Integrations) {
  const [entry] = await db
    .select()
    .from(integrationSettings)
    .where(eq(integrationSettings.name, name));
  return entry;
}

export async function readSettings(db: Database) {
  return db.select().from(integrationSettings);
}

export async function saveSetting(db: Database, name: keyof Integrations, enabled: boolean) {
  await db
    .insert(integrationSettings)
    .values({ name, enabled })
    .onConflictDoUpdate({ target: integrationSettings.name, set: { enabled } });
}
