import type { Request, Response } from "express";

import { jobInput, job, manualEntryCode, trackingUpdate } from "@outpost/contracts";

import { listJobs, updateTracking, saveJob } from "../services/jobs.service";
import type { Database } from "../utils/database";
import { status } from "../utils/httpStatus";

export async function list(db: Database, _req: Request, res: Response) {
  res.json(await listJobs(db));
}

export async function save(db: Database, req: Request, res: Response) {
  const input = jobInput.safeParse(req.body);
  if (!input.success) return res.sendStatus(status.badRequest);

  const result = await saveJob(db, input.data);
  if (result === "invalid") return res.sendStatus(status.badRequest);
  if (result === "missing") return res.sendStatus(status.notFound);
  if (result === "manual") return res.status(status.unprocessable).json({ code: manualEntryCode });
  return res.status(result.created ? status.created : status.ok).json(result.job);
}

export async function update(db: Database, req: Request, res: Response) {
  const id = job.shape.id.safeParse(req.params.id);
  const input = trackingUpdate.safeParse(req.body);
  if (!id.success || !input.success) return res.sendStatus(status.badRequest);

  const updated = await updateTracking(db, id.data, input.data);
  return updated ? res.json(updated) : res.sendStatus(status.notFound);
}
