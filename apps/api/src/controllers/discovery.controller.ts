import type { Request, Response } from "express";

import {
  preferences,
  openLink,
  noOverrides,
  discoveryQuery,
  manualImport,
} from "@outpost/contracts";

import {
  profile,
  saveProfile,
  listRuns as readRuns,
  runDiscovery,
  importOpportunity,
} from "../services/discovery.service";
import { enabled } from "../services/integrations.service";
import { present, inbox } from "../services/opportunities.service";
import type { Database } from "../utils/database";
import { status } from "../utils/httpStatus";

export async function getPreferences(db: Database, _req: Request, res: Response) {
  res.json(await profile(db));
}

export async function updatePreferences(db: Database, req: Request, res: Response) {
  const input = preferences.safeParse(req.body);
  if (!input.success) return res.sendStatus(status.badRequest);
  await saveProfile(db, input.data);
  return res.json(input.data);
}

export async function listRuns(db: Database, _req: Request, res: Response) {
  res.json(await readRuns(db));
}

export async function startRun(db: Database, req: Request, res: Response) {
  if (!noOverrides.safeParse(req.body ?? {}).success) return res.sendStatus(status.badRequest);
  const run = await runDiscovery(db, "manual");
  if (!run || "error" in run) return res.status(status.conflict).json(run);
  if ("limited" in run) return res.sendStatus(status.tooManyRequests);
  if ("running" in run) return res.status(status.accepted).json(run);
  return res.status(run.status === "failed" ? status.badGateway : status.ok).json(run);
}

export async function importPosting(db: Database, req: Request, res: Response) {
  const parsed = manualImport.safeParse(req.body);
  if (!parsed.success) return res.sendStatus(status.badRequest);
  const row = await importOpportunity(db, parsed.data);
  if (row === "unreadable")
    return res
      .status(status.unprocessable)
      .json({ error: "Provide title, company and description on separate lines." });
  return row ? res.json(present(row)) : res.sendStatus(status.conflict);
}

export async function search(db: Database, req: Request, res: Response) {
  // The tracker expects a list. Its text field cannot override the profile.
  if (!discoveryQuery.safeParse(req.body).success) return res.sendStatus(status.badRequest);
  if (!(await enabled(db, "FreeHire"))) return res.sendStatus(status.forbidden);
  const run = await runDiscovery(db, "manual");
  if (!run || "error" in run) return res.status(status.conflict).json(run);
  if ("limited" in run) return res.sendStatus(status.tooManyRequests);
  if ("status" in run && run.status === "failed") return res.sendStatus(status.badGateway);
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
}
