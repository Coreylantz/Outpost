import { type Integrations, type providers } from "@outpost/contracts";

import {
  readIntegration,
  readSettings,
  saveSetting,
} from "../repositories/integrations.repository";
import type { Database } from "../utils/database";

export async function enabled(
  db: Pick<Database, "select">,
  name: "Direct" | (typeof providers)[number],
) {
  const entry = await readIntegration(db, name);
  return entry?.enabled ?? name === "Direct";
}

export async function settings(db: Database): Promise<Integrations> {
  const flags = Object.fromEntries((await readSettings(db)).map((row) => [row.name, row.enabled]));

  return {
    Direct: { enabled: flags.Direct ?? true, setupComplete: true },
    FreeHire: { enabled: flags.FreeHire ?? false, setupComplete: true },
    JSearch: { enabled: false, setupComplete: false },
  };
}

export async function updateIntegration(db: Database, name: keyof Integrations, enabled: boolean) {
  if (name === "JSearch" && enabled) return;
  await saveSetting(db, name, enabled);
  return settings(db);
}
