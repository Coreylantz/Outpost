import type { Express } from "express";

import { jobsPath } from "@outpost/contracts";

import * as controller from "../controllers/jobs.controller";
import type { Database } from "../utils/database";

export function registerJobRoutes(app: Express, db: Database) {
  app.get(jobsPath, controller.list.bind(null, db));
  app.post(jobsPath, controller.save.bind(null, db));
  app.patch(jobsPath + "/:id", controller.update.bind(null, db));
}
