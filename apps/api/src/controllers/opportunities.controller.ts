import type { Request, Response } from "express";

import { job, reviewUpdate } from "@outpost/contracts";

import {
  getOpportunity,
  reviewOpportunity,
  present,
  inbox,
  verifyOpportunity,
} from "../services/opportunities.service";
import type { Database } from "../utils/database";
import { status } from "../utils/httpStatus";

function check(db: Database, id: unknown, tracked = false) {
  const candidate = job.shape.id.safeParse(id);
  if (candidate.success) return verifyOpportunity(db, candidate.data, tracked);
}

async function open(db: Database, id: unknown, res: Response, tracked: boolean) {
  const row = await check(db, id, tracked);
  if (row?.availability === "open" && row.role.url)
    return res.set("Referrer-Policy", "no-referrer").redirect(row.role.url);
  return res
    .status(row?.availability === "closed" ? status.gone : status.notFound)
    .type("text")
    .send("This posting could not be verified. Your saved summary is still available.");
}

export async function list(db: Database, req: Request, res: Response) {
  res.json(await inbox(db, req.query.all === "true"));
}

export async function get(db: Database, req: Request, res: Response) {
  const id = job.shape.id.safeParse(req.params.id);
  if (!id.success) return res.sendStatus(status.badRequest);
  const role = await getOpportunity(db, id.data);
  return role ? res.json(role) : res.sendStatus(status.notFound);
}

export async function review(db: Database, req: Request, res: Response) {
  const input = reviewUpdate.safeParse(req.body);
  const id = job.shape.id.safeParse(req.params.id);
  if (!input.success || !id.success) return res.sendStatus(status.badRequest);
  const role = await reviewOpportunity(db, id.data, input.data.review);
  return role ? res.json(role) : res.sendStatus(status.notFound);
}

export async function verify(db: Database, req: Request, res: Response) {
  const row = await check(db, req.params.id);
  return row ? res.json(present(row)) : res.sendStatus(status.notFound);
}

export async function openOpportunity(db: Database, req: Request, res: Response) {
  return open(db, req.params.id, res, false);
}

export async function openJob(db: Database, req: Request, res: Response) {
  return open(db, req.params.id, res, true);
}
