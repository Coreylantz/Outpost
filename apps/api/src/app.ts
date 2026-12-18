import { employerLink, companyName } from "./employer";
import { normalize } from "./normalize";
import express from "express";
import {
  discoveryPath,
  exclusionsPath,
  exclusionUpdate,
  lookupPath,
  employerQuery,
  maxLabelLength,
  discoveryQuery,
  providers,
  integrationsPath,
  integrationUpdate,
  jobsPath,
  job,
  jobInput,
  manualEntryCode,
  trackingUpdate,
} from "@job-hunter/contracts";
import {
  excludedCompanies,
  integrationSettings,
  jobs,
  desc,
  eq,
  type connect,
} from "@job-hunter/database";
import { importPosting } from "./import";

import { searchProvider } from "./providers";

const status = {
  conflict: 409,
  limited: 429,
  gateway: 502,
  created: 201,
  invalid: 400,
  forbidden: 403,
  notFound: 404,
  unsupported: 415,
  manual: 422,
  internal: 500,
};
const origins = new Set([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
]);

export function createApp(db: ReturnType<typeof connect>) {
  const app = express();
  app.use((req, res, next) => {
    if (req.hostname !== "127.0.0.1" && req.hostname !== "localhost")
      return res.sendStatus(status.forbidden);
    const origin = req.get("origin");
    if (origin && !origins.has(origin)) return res.sendStatus(status.forbidden);
    res.set("Cache-Control", "no-store");
    next();
  });
  app.get(jobsPath, async (_req, res) => {
    const rows = await db.select().from(jobs).orderBy(desc(jobs.createdAt));
    res.json(rows.map((row) => normalize(row)));
  });
  async function settings() {
    const flags = Object.fromEntries(
      (await db.select().from(integrationSettings)).map((row) => [row.name, row.enabled]),
    );
    const jsearchConfigured = Boolean(process.env.JSEARCH_API_KEY?.trim());
    return {
      Direct: flags.Direct ?? true,
      FreeHire: flags.FreeHire ?? false,
      JSearch: jsearchConfigured && Boolean(flags.JSearch),
      jsearchConfigured,
    };
  }
  app.get(integrationsPath, async (_req, res) => {
    res.json(await settings());
  });
  async function listExclusions() {
    const rows = await db
      .select({ company: excludedCompanies.company })
      .from(excludedCompanies)
      .orderBy(excludedCompanies.key);
    return rows.map((row) => row.company);
  }
  app.get(exclusionsPath, async (_req, res) => res.json(await listExclusions()));
  app.use(
    [jobsPath, integrationsPath, discoveryPath],
    express.json({ limit: "512kb" }),
    (req, res, next) => {
      if (!req.is("application/json")) return res.sendStatus(status.unsupported);
      next();
    },
  );
  app.patch(exclusionsPath, async (req, res) => {
    const input = exclusionUpdate.safeParse(req.body);
    if (!input.success) return res.sendStatus(status.invalid);
    const { company, excluded } = input.data;
    const key = companyName(company);
    if (excluded) await db.insert(excludedCompanies).values({ key, company }).onConflictDoNothing();
    else await db.delete(excludedCompanies).where(eq(excludedCompanies.key, key));
    return res.json(await listExclusions());
  });
  app.patch(integrationsPath, async (req, res) => {
    const parsed = integrationUpdate.safeParse(req.body);
    if (!parsed.success) return res.sendStatus(status.invalid);
    const { name, enabled } = parsed.data;
    if (name === "JSearch" && enabled && !process.env.JSEARCH_API_KEY?.trim())
      return res.sendStatus(status.conflict);
    await db
      .insert(integrationSettings)
      .values(parsed.data)
      .onConflictDoUpdate({ target: integrationSettings.name, set: { enabled } });
    res.json(await settings());
  });
  // Single-owner process. Count failures too, since providers may charge for them.
  const minuteMs = 60_000;
  const searchesPerMinute = 10;
  let recentSearches: number[] = [];
  function reserveSearch() {
    const now = Date.now();
    recentSearches = recentSearches.filter((time) => time > now - minuteMs);
    if (recentSearches.length >= searchesPerMinute) return false;
    recentSearches.push(now);
    return true;
  }
  app.post(lookupPath, async (req, res) => {
    const input = employerQuery.safeParse(req.body);
    if (!input.success) return res.sendStatus(status.invalid);
    if (!(await settings()).FreeHire) return res.sendStatus(status.forbidden);
    const [blocked] = await db
      .select()
      .from(excludedCompanies)
      .where(eq(excludedCompanies.key, companyName(input.data.company)));
    if (blocked) return res.json(null);
    if (!reserveSearch()) return res.sendStatus(status.limited);
    const fullQuery = input.data.company + " " + input.data.title;
    const query = fullQuery.length <= maxLabelLength ? fullQuery : input.data.company;
    try {
      const matches = await searchProvider({ provider: "FreeHire", query });
      return res.json(employerLink(input.data, matches));
    } catch {
      return res.sendStatus(status.gateway);
    }
  });
  app.post(discoveryPath, async (req, res) => {
    const input = discoveryQuery.safeParse(req.body);
    if (!input.success) return res.sendStatus(status.invalid);

    // FreeHire first. Check consent again before spending any JSearch credits.
    const keys = await db.select({ key: excludedCompanies.key }).from(excludedCompanies);
    const excluded = new Set(keys.map((row) => row.key));
    let attempted = false;
    let failed = false;
    for (const provider of providers) {
      if (!(await settings())[provider]) continue;
      if (!reserveSearch()) return res.sendStatus(status.limited);
      attempted = true;
      try {
        const matches = await searchProvider({ ...input.data, provider });
        if (matches.length)
          return res.json(matches.filter((item) => !excluded.has(companyName(item.company))));
      } catch {
        failed = true;
      }
    }
    if (!attempted) return res.sendStatus(status.forbidden);
    if (failed) return res.sendStatus(status.gateway);
    return res.json([]);
  });
  app.patch(jobsPath + "/:id", async (req, res) => {
    const id = job.shape.id.safeParse(req.params.id);
    const input = trackingUpdate.safeParse(req.body);
    if (!id.success || !input.success) return res.sendStatus(status.invalid);
    const where = eq(jobs.id, id.data);
    const changes = input.data;
    const saved = await db.transaction(async (tx) => {
      // Serialize moves so concurrent edits preserve the previous event and resume.
      const [current] = await tx.select().from(jobs).where(where).for("update");
      if (!current) return;
      const { stage, resumeVersion = current.resumeVersion } = changes;
      const history =
        stage && stage !== current.stage
          ? [{ stage, resumeVersion, at: new Date().toISOString() }, ...current.history]
          : undefined;
      const [updated] = await tx
        .update(jobs)
        .set({ ...changes, history })
        .where(where)
        .returning();
      return updated;
    });
    if (!saved) return res.sendStatus(status.notFound);
    return res.json(normalize(saved));
  });
  app.post(jobsPath, async (req, res) => {
    const input = jobInput.safeParse(req.body);
    if (!input.success) return res.sendStatus(status.invalid);
    const { url } = input.data;
    const find = async (target = url) => {
      const [match] = await db.select().from(jobs).where(eq(jobs.url, target));
      return match && normalize(match);
    };
    const existing = await find();
    if (existing) return res.json(existing);
    const manual = "title" in input.data ? input.data : undefined;
    if (manual && (manual.source === "Legacy" || manual.source === "Direct"))
      return res.sendStatus(status.invalid);
    const snapshot =
      manual ?? ((await settings()).Direct && (await importPosting(url).catch(() => undefined)));
    if (!snapshot) return res.status(status.manual).json({ code: manualEntryCode });
    const [saved] = await db
      .insert(jobs)
      .values({ ...normalize(snapshot), source: manual ? (snapshot.source ?? "Manual") : "Direct" })
      .onConflictDoNothing({ target: jobs.url })
      .returning();
    if (saved) return res.status(status.created).json(saved);
    return res.json(await find(snapshot.url));
  });
  const handleError: express.ErrorRequestHandler = (error, _req, res, _next) => {
    res.sendStatus(error.expose ? error.status : status.internal);
  };
  app.use(handleError);
  return app;
}
