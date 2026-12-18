import type { Express } from "express";
import {
  employersPath,
  industriesPath,
  noOverrides,
  postingId,
  preferenceUpdate,
} from "@job-hunter/contracts";
import { employers, eq, industries } from "@job-hunter/database";
import { enabled } from "./discovery";
import { employerProfile, refreshEmployer } from "./employer";
import type { Database } from "./opportunities";

const badInput = 400,
  missing = 404,
  conflict = 409,
  failed = 502;

export function employerRoutes(app: Express, db: Database) {
  app.get(employersPath + "/:id", async (req, res) => {
    const id = postingId.safeParse(req.params.id);
    if (!id.success) return res.sendStatus(badInput);
    const profile = await employerProfile(db, id.data);
    return profile ? res.json(profile) : res.sendStatus(missing);
  });
  for (const [path, table] of [
    [employersPath, employers],
    [industriesPath, industries],
  ] as const) {
    app.patch(path + "/:id", async (req, res) => {
      const id = postingId.safeParse(req.params.id);
      const input = preferenceUpdate.safeParse(req.body);
      if (!id.success || !input.success) return res.sendStatus(badInput);
      const [row] = await db
        .update(table)
        .set(input.data)
        .where(eq(table.id, id.data))
        .returning({ id: table.id, preference: table.preference });
      return row ? res.json(row) : res.sendStatus(missing);
    });
  }
  app.get(employersPath + "/:id/logo", async (req, res) => {
    const id = postingId.safeParse(req.params.id);
    if (!id.success) return res.sendStatus(badInput);
    const [row] = await db.select().from(employers).where(eq(employers.id, id.data));
    if (!row?.logo || !row.logoType) return res.sendStatus(missing);
    return res
      .type(row.logoType)
      .set({ "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" })
      .send(Buffer.from(row.logo, "base64"));
  });
  app.post(employersPath + "/:id/refresh", async (req, res) => {
    const id = postingId.safeParse(req.params.id);
    if (!id.success || !noOverrides.safeParse(req.body).success) return res.sendStatus(badInput);
    const [row] = await db.select().from(employers).where(eq(employers.id, id.data));
    if (!row) return res.sendStatus(missing);
    if (!(await enabled(db, "FreeHire")))
      return res.status(conflict).json({ error: "Enable FreeHire first." });
    if (!row.providerSlug)
      return res.status(conflict).json({ error: "No provider record for this employer yet." });
    try {
      await refreshEmployer(db, row.id, row.providerSlug);
    } catch {
      return res.sendStatus(failed);
    }
    return res.json(await employerProfile(db, row.id));
  });
}
