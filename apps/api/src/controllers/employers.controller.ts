import type { Request, Response } from "express";

import { postingId, exclusionUpdate, noOverrides, preferenceUpdate } from "@outpost/contracts";

import * as employers from "../services/employers.service";
import type { Database } from "../utils/database";
import { status } from "../utils/httpStatus";

export async function listExclusions(db: Database, _req: Request, res: Response) {
  res.json(await employers.listExclusions(db));
}

export async function updateExclusion(db: Database, req: Request, res: Response) {
  const input = exclusionUpdate.safeParse(req.body);
  if (!input.success) return res.sendStatus(status.badRequest);
  const { company, excluded } = input.data;
  return res.json(await employers.updateExclusion(db, company, excluded));
}

export async function getEmployer(db: Database, req: Request, res: Response) {
  const id = postingId.safeParse(req.params.id);
  if (!id.success) return res.sendStatus(status.badRequest);
  const profile = await employers.employerProfile(db, id.data);
  return profile ? res.json(profile) : res.sendStatus(status.notFound);
}

export async function updateIndustryPreference(db: Database, req: Request, res: Response) {
  const id = postingId.safeParse(req.params.id);
  const input = preferenceUpdate.safeParse(req.body);
  if (!id.success || !input.success) return res.sendStatus(status.badRequest);
  const row = await employers.updateIndustryPreference(db, id.data, input.data.preference);
  return row ? res.json(row) : res.sendStatus(status.notFound);
}

export async function updateEmployerPreference(db: Database, req: Request, res: Response) {
  const id = postingId.safeParse(req.params.id);
  const input = preferenceUpdate.safeParse(req.body);
  if (!id.success || !input.success) return res.sendStatus(status.badRequest);
  const row = await employers.updateEmployerPreference(db, id.data, input.data.preference);
  return row
    ? res.json({ id: row.id, preference: row.preference })
    : res.sendStatus(status.notFound);
}

export async function getLogo(db: Database, req: Request, res: Response) {
  const id = postingId.safeParse(req.params.id);
  if (!id.success) return res.sendStatus(status.badRequest);
  const logo = await employers.employerLogo(db, id.data);
  if (!logo) return res.sendStatus(status.notFound);
  return res
    .type(logo.type)
    .set({
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    })
    .send(logo.data);
}

export async function refresh(db: Database, req: Request, res: Response) {
  const id = postingId.safeParse(req.params.id);
  if (!id.success || !noOverrides.safeParse(req.body).success)
    return res.sendStatus(status.badRequest);

  const result = await employers.refreshEmployer(db, id.data);
  if (result === "missing") return res.sendStatus(status.notFound);
  if (result === "failed") return res.sendStatus(status.badGateway);
  if (result === "disabled")
    return res
      .status(status.conflict)
      .json({ error: "No enabled source knows this employer yet. Check Settings." });
  return res.json(result);
}
