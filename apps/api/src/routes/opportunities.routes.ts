import type { Express } from "express";

import { jobsPath, opportunitiesPath } from "@outpost/contracts";

import * as controller from "../controllers/opportunities.controller";
import type { Database } from "../utils/database";

export function registerOpportunityRoutes(app: Express, db: Database) {
  app.get(opportunitiesPath, controller.list.bind(null, db));
  app.get(opportunitiesPath + "/:id", controller.get.bind(null, db));
  app.patch(opportunitiesPath + "/:id", controller.review.bind(null, db));
  app.post(opportunitiesPath + "/:id/verify", controller.verify.bind(null, db));
  app.get(opportunitiesPath + "/:id/open", controller.openOpportunity.bind(null, db));
  app.get(jobsPath + "/:id/open", controller.openJob.bind(null, db));
}
