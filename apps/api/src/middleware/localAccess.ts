import type { RequestHandler } from "express";

import { local } from "../../../../local.config";
import { status } from "../utils/httpStatus";

const origins = new Set([local.app.origin, local.previewOrigin]);

export const localAccess: RequestHandler = (req, res, next) => {
  if (!local.localHosts.has(req.hostname)) return res.sendStatus(status.forbidden);
  const origin = req.get("origin");
  if (origin && !origins.has(origin)) return res.sendStatus(status.forbidden);
  res.set("Cache-Control", "no-store");
  next();
};
