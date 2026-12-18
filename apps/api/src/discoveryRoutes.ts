import { verify } from "./verify";
import type { Express } from "express";
import {
  openLink,
  opportunitiesPath,
  preferencesPath,
  runsPath,
  importsPath,
  preferences,
  noOverrides,
  manualImport,
  posting,
  reviewUpdate,
  job,
  discoveryPath,
  discoveryQuery,
  jobsPath,
  type Choice,
  type Preferences,
  type Role,
} from "@job-hunter/contracts";
import { and, inArray, desc, eq, opportunities, runs } from "@job-hunter/database";
import { profile, saveProfile, enabled, runDiscovery } from "./discovery";
import { companyName, employerChoices } from "./employer";
import { importPosting } from "./import";
import { normalize } from "./normalize";
import {
  lockedIndex,
  preferenceMatches,
  matches,
  remember,
  review,
  type Database,
  type Opportunity,
} from "./opportunities";
import { fingerprint } from "./providers";

const accepted = 202,
  ok = 200,
  forbidden = 403,
  badInput = 400,
  missing = 404,
  conflict = 409,
  limited = 429,
  failed = 502,
  unreadable = 422;
// About three weeks of twice-daily results plus room for manual runs.
const historyLimit = 50;

function present(row: Opportunity, p?: Preferences, choices = new Map<string, Choice>()) {
  const { fingerprint: _, closed: __, ...role } = row.role;
  return {
    ...role,
    url: row.availability === "open" ? openLink(row.id) : null,
    id: row.id,
    review: row.review,
    jobId: row.jobId,
    employerId: row.employerId,
    employerPreference: (row.employerId && choices.get(row.employerId)) || "neutral",
    sources: row.sources,
    firstSeen: row.firstSeen,
    lastSeen: row.lastSeen,
    qualifiedAt: row.qualifiedAt,
    availability: row.availability,
    checkedAt: row.checkedAt,
    evidence: row.evidence,
    ...preferenceMatches(role, p),
  };
}

function score(item: ReturnType<typeof present>) {
  return item.matchedKeywords.length + item.matchedPreferences.length;
}
const interested = (item: ReturnType<typeof present>) =>
  Number(item.employerPreference === "interested");
async function inbox(db: Database, all = false) {
  const p = await profile(db);
  const { byId, blockedKeys: excluded } = await employerChoices(db);
  const visible = and(
    eq(opportunities.review, "unread"),
    inArray(opportunities.availability, ["open", "unknown"]),
  );
  const rows = await db
    .select()
    .from(opportunities)
    .where(all ? undefined : visible)
    .orderBy(desc(opportunities.qualifiedAt));
  return (
    rows
      .filter(
        (row) =>
          all ||
          row.sources.some((source) => source !== "FreeHire") ||
          (!excluded.has(companyName(row.role.company)) &&
            !(row.employerId && byId.get(row.employerId) === "blocked") &&
            p &&
            matches(row.role, p) &&
            row.qualifiedAt),
      )
      .map((row) => present(row, p ?? undefined, byId))
      // Interested employers come first among eligible matches.
      .sort((a, b) => interested(b) - interested(a) || score(b) - score(a))
  );
}
export function discoveryRoutes(app: Express, db: Database) {
  const gone = 410;
  async function check(id: unknown, tracked = false) {
    const candidate = job.shape.id.safeParse(id);
    if (!candidate.success) return;
    const target = tracked ? opportunities.jobId : opportunities.id;
    const [row] = await db.select().from(opportunities).where(eq(target, candidate.data));
    if (row) return verify(db, row);
  }
  app.post(opportunitiesPath + "/:id/verify", async (req, res) => {
    const row = await check(req.params.id);
    return row ? res.json(present(row)) : res.sendStatus(missing);
  });
  for (const path of [jobsPath, opportunitiesPath]) {
    app.get(path + "/:id/open", async (req, res) => {
      const row = await check(req.params.id, path === jobsPath);
      if (row?.availability === "open" && row.role.url)
        return res.set("Referrer-Policy", "no-referrer").redirect(row.role.url);
      return res
        .status(row?.availability === "closed" ? gone : missing)
        .type("text")
        .send("This posting could not be verified. Your saved summary is still available.");
    });
  }

  app.get(preferencesPath, async (_req, res) => res.json(await profile(db)));
  app.put(preferencesPath, async (req, res) => {
    const input = preferences.safeParse(req.body);
    if (!input.success) return res.sendStatus(badInput);
    await saveProfile(db, input.data);
    return res.json(input.data);
  });
  app.get(runsPath, async (_req, res) =>
    res.json(await db.select().from(runs).orderBy(desc(runs.startedAt)).limit(historyLimit)),
  );
  app.post(runsPath, async (req, res) => {
    if (!noOverrides.safeParse(req.body ?? {}).success) return res.sendStatus(badInput);
    const run = await runDiscovery(db, "manual");
    if (!run || "error" in run) return res.status(conflict).json(run);
    if ("limited" in run) return res.sendStatus(limited);
    if ("running" in run) return res.status(accepted).json(run);
    return res.status(run.status === "failed" ? failed : ok).json(run);
  });
  app.get(opportunitiesPath, async (req, res) =>
    res.json(await inbox(db, req.query.all === "true")),
  );
  app.get(opportunitiesPath + "/:id", async (req, res) => {
    const id = job.shape.id.safeParse(req.params.id);
    if (!id.success) return res.sendStatus(badInput);
    const [row] = await db.select().from(opportunities).where(eq(opportunities.id, id.data));
    return row ? res.json(present(row)) : res.sendStatus(missing);
  });
  app.patch(opportunitiesPath + "/:id", async (req, res) => {
    const input = reviewUpdate.safeParse(req.body);
    const id = job.shape.id.safeParse(req.params.id);
    if (!input.success || !id.success) return res.sendStatus(badInput);
    const row = await review(db, id.data, input.data.review);
    return row ? res.json(present(row)) : res.sendStatus(missing);
  });
  app.post(importsPath, async (req, res) => {
    const parsed = manualImport.safeParse(req.body);
    if (!parsed.success) return res.sendStatus(badInput);
    const input = parsed.data;
    let role: Role | undefined;
    if ("text" in input) {
      const [title, company, ...body] = input.text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      const result = posting.partial({ url: true }).safeParse({
        title,
        company,
        description: body.join("\n"),
        url: input.url,
        source: "Paste",
      });
      if (result.success) role = result.data;
    } else if ("title" in input) role = { ...input, source: "Manual" };
    else if (await enabled(db, "Direct")) {
      const result = await importPosting(input.url).catch(() => undefined);
      if (result) role = { ...result, source: "Direct" };
    }
    if (!role)
      return res
        .status(unreadable)
        .json({ error: "Provide title, company and description on separate lines." });
    const candidate = normalize({ ...role, fingerprint: fingerprint(role.description) });
    const row = await db.transaction(async (tx) =>
      remember(tx, await lockedIndex(tx, [candidate]), candidate, true),
    );
    return row ? res.json(present(row)) : res.sendStatus(conflict);
  });
  // The existing tracker still expects a list. Its text field cannot override the profile.
  app.post(discoveryPath, async (req, res) => {
    if (!discoveryQuery.safeParse(req.body).success) return res.sendStatus(badInput);
    if (!(await enabled(db, "FreeHire"))) return res.sendStatus(forbidden);
    const run = await runDiscovery(db, "manual");
    if (!run || "error" in run) return res.status(conflict).json(run);
    if ("limited" in run) return res.sendStatus(limited);
    if ("status" in run && run.status === "failed") return res.sendStatus(failed);
    return res.json(
      (await inbox(db)).map(({ title, description, company, source, facts, id, employerId }) => ({
        employerId,
        title,
        description,
        company,
        source,
        facts,
        url: openLink(id),
      })),
    );
  });
}
