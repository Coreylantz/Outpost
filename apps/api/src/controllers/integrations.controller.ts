import type { Request, Response } from "express";

import { integrationUpdate } from "@outpost/contracts";

import { settings, updateIntegration } from "../services/integrations.service";
import type { Database } from "../utils/database";
import { status } from "../utils/httpStatus";

export async function getSettings(db: Database, _req: Request, res: Response) {
  res.json(await settings(db));
}

export async function updateSettings(db: Database, req: Request, res: Response) {
  const input = integrationUpdate.safeParse(req.body);
  if (!input.success) return res.sendStatus(status.badRequest);
  const { name, enabled } = input.data;
  const updated = await updateIntegration(db, name, enabled);
  return updated ? res.json(updated) : res.sendStatus(status.conflict);
}
