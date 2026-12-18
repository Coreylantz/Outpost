import type { Express } from "express";
import {
  employersPath,
  industriesPath,
  noOverrides,
  postingId,
  preferenceUpdate,
} from "@job-hunter/contracts";
import { employers, eq, excludedCompanies, industries } from "@job-hunter/database";
import { enabled } from "./discovery";
import { employerProfile, parseAlias, refreshEmployer } from "./employer";
import { employerLookups } from "./providers";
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
  app.patch(industriesPath + "/:id", async (req, res) => {
    const id = postingId.safeParse(req.params.id);
    const input = preferenceUpdate.safeParse(req.body);
    if (!id.success || !input.success) return res.sendStatus(badInput);
    const [row] = await db
      .update(industries)
      .set(input.data)
      .where(eq(industries.id, id.data))
      .returning({ id: industries.id, preference: industries.preference });
    return row ? res.json(row) : res.sendStatus(missing);
  });
  // My direct choice for an employer replaces a name exclusion for that name.
  app.patch(employersPath + "/:id", async (req, res) => {
    const id = postingId.safeParse(req.params.id);
    const input = preferenceUpdate.safeParse(req.body);
    if (!id.success || !input.success) return res.sendStatus(badInput);
    const row = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(employers)
        .set(input.data)
        .where(eq(employers.id, id.data))
        .returning({ id: employers.id, key: employers.key, preference: employers.preference });
      if (updated) await tx.delete(excludedCompanies).where(eq(excludedCompanies.key, updated.key));
      return updated;
    });
    return row ? res.json({ id: row.id, preference: row.preference }) : res.sendStatus(missing);
  });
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
    let lookup;
    for (const { provider, id: providerId } of row.identities.map(parseAlias)) {
      const source = employerLookups[provider as keyof typeof employerLookups];
      if (source && (await enabled(db, provider as keyof typeof employerLookups))) {
        lookup = () => source(providerId);
        break;
      }
    }
    if (!lookup)
      return res
        .status(conflict)
        .json({ error: "No enabled source knows this employer yet. Check Settings." });
    try {
      await refreshEmployer(db, row.id, await lookup());
    } catch {
      return res.sendStatus(failed);
    }
    return res.json(await employerProfile(db, row.id));
  });
}
