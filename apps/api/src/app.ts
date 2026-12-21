import { local } from "../../../local.config";
import { companyName } from "./employer";
import { normalize } from "./normalize";
import express from "express";
import {
  discoveryPath,
  employersPath,
  industriesPath,
  exclusionsPath,
  exclusionUpdate,
  opportunitiesPath,
  discoveryBase,
  runsPath,
  openLink,
  guardedId,
  integrationsPath,
  integrationUpdate,
  type Integrations,
  jobsPath,
  job,
  jobInput,
  manualEntryCode,
  trackingUpdate,
} from "@job-hunter/contracts";
import {
  and,
  employers,
  excludedCompanies,
  integrationSettings,
  jobs,
  opportunities,
  desc,
  eq,
  type connect,
} from "@job-hunter/database";
import { importPosting } from "./import";

import { discoveryRoutes } from "./discoveryRoutes";
import { employerRoutes } from "./employerRoutes";
import { review, lockedIndex, linkTracked } from "./opportunities";

const status = {
  conflict: 409,
  created: 201,
  invalid: 400,
  forbidden: 403,
  notFound: 404,
  unsupported: 415,
  manual: 422,
  internal: 500,
};
const origins = new Set([local.app.origin, local.previewOrigin]);

export function createApp(db: ReturnType<typeof connect>) {
  const app = express();
  app.use((req, res, next) => {
    if (!local.localHosts.has(req.hostname)) return res.sendStatus(status.forbidden);
    const origin = req.get("origin");
    if (origin && !origins.has(origin)) return res.sendStatus(status.forbidden);
    res.set("Cache-Control", "no-store");
    next();
  });
  const withEmployer = () =>
    db
      .select({ row: jobs, employerId: opportunities.employerId })
      .from(jobs)
      .leftJoin(opportunities, eq(opportunities.jobId, jobs.id));
  type Tracked = Awaited<ReturnType<typeof withEmployer>>[number];
  const present = ({ row, employerId }: Tracked) => ({
    ...normalize({ ...row, url: openLink(row.id, jobsPath) }),
    employerId,
  });
  async function tracked(id: string) {
    const [item] = await withEmployer().where(eq(jobs.id, id));
    return present(item!);
  }
  app.get(jobsPath, async (_req, res) => {
    const rows = await withEmployer().orderBy(desc(jobs.createdAt));
    res.json(rows.map(present));
  });
  async function settings(): Promise<Integrations> {
    const flags = Object.fromEntries(
      (await db.select().from(integrationSettings)).map((row) => [row.name, row.enabled]),
    );

    return {
      Direct: { enabled: flags.Direct ?? true, setupComplete: true },
      FreeHire: { enabled: flags.FreeHire ?? false, setupComplete: true },
      JSearch: { enabled: false, setupComplete: false },
    };
  }
  app.get(integrationsPath, async (_req, res) => {
    res.json(await settings());
  });
  // Exclusions are name rows plus excluded employers, so JH-18 clients keep working.
  async function listExclusions() {
    const names = await db.select().from(excludedCompanies);
    const excludedEmployers = await db
      .select({ key: employers.key, company: employers.name })
      .from(employers)
      .where(eq(employers.preference, "excluded"));
    return [...names, ...excludedEmployers]
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((row) => row.company);
  }
  app.get(exclusionsPath, async (_req, res) => res.json(await listExclusions()));
  app.use(
    [
      jobsPath,
      integrationsPath,
      discoveryPath,
      discoveryBase,
      opportunitiesPath,
      employersPath,
      industriesPath,
    ],
    express.json({ limit: "512kb" }),
    (req, res, next) => {
      if (req.method === "GET" || req.method === "HEAD") return next();
      if (
        req.originalUrl === runsPath &&
        req.method === "POST" &&
        !req.headers["transfer-encoding"] &&
        !Number(req.headers["content-length"])
      )
        return next();
      if (!req.is("application/json")) return res.sendStatus(status.unsupported);
      next();
    },
  );
  app.patch(exclusionsPath, async (req, res) => {
    const input = exclusionUpdate.safeParse(req.body);
    if (!input.success) return res.sendStatus(status.invalid);
    const { company, excluded } = input.data;
    const key = companyName(company);
    const known = eq(employers.key, key);
    if (excluded) {
      const [employer] = await db
        .update(employers)
        .set({ preference: "excluded" })
        .where(known)
        .returning();
      if (!employer)
        await db.insert(excludedCompanies).values({ key, company }).onConflictDoNothing();
    } else {
      await db
        .update(employers)
        .set({ preference: "neutral" })
        .where(and(known, eq(employers.preference, "excluded")));
      await db.delete(excludedCompanies).where(eq(excludedCompanies.key, key));
    }
    return res.json(await listExclusions());
  });
  app.patch(integrationsPath, async (req, res) => {
    const parsed = integrationUpdate.safeParse(req.body);
    if (!parsed.success) return res.sendStatus(status.invalid);
    const { name, enabled } = parsed.data;
    if (name === "JSearch" && enabled) return res.sendStatus(status.conflict);
    await db
      .insert(integrationSettings)
      .values(parsed.data)
      .onConflictDoUpdate({ target: integrationSettings.name, set: { enabled } });
    res.json(await settings());
  });
  discoveryRoutes(app, db);
  employerRoutes(app, db);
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
    return res.json(await tracked(saved.id));
  });
  app.post(jobsPath, async (req, res) => {
    const input = jobInput.safeParse(req.body);
    if (!input.success) return res.sendStatus(status.invalid);
    const { url } = input.data;
    const find = async (target = url) => {
      const [match] = await withEmployer().where(eq(jobs.url, target));
      return match && present(match);
    };
    if (url.startsWith(opportunitiesPath + "/")) {
      const id = job.shape.id.safeParse(guardedId(url));
      if (!id.success || url !== openLink(id.data)) return res.sendStatus(status.invalid);
      const row = await review(db, id.data, "saved");
      if (!row?.jobId) return res.sendStatus(status.notFound);
      return res.status(status.created).json(await tracked(row.jobId));
    }
    const existing = await find();
    if (existing) return res.json(existing);
    const manual = "title" in input.data ? input.data : undefined;
    if (manual && (manual.source === "Legacy" || manual.source === "Direct"))
      return res.sendStatus(status.invalid);
    const imported =
      !manual && (await settings()).Direct.enabled
        ? await importPosting(url).catch(() => undefined)
        : undefined;
    const snapshot = manual ?? imported;
    if (!snapshot) return res.status(status.manual).json({ code: manualEntryCode });
    const saved = await db.transaction(async (tx) => {
      const index = await lockedIndex(tx, [snapshot], "tracker");
      const [inserted] = await tx
        .insert(jobs)
        .values({
          ...normalize(snapshot),
          source: manual ? (snapshot.source ?? "Manual") : "Direct",
        })
        .onConflictDoNothing({ target: jobs.url })
        .returning();
      if (inserted)
        await linkTracked(tx, index, inserted, { employerDomain: imported?.employerDomain });
      return inserted;
    });
    if (saved) return res.status(status.created).json(await tracked(saved.id));
    return res.json(await find(snapshot.url));
  });
  const handleError: express.ErrorRequestHandler = (error, _req, res, _next) => {
    res.sendStatus(error.expose ? error.status : status.internal);
  };
  app.use(handleError);
  return app;
}
