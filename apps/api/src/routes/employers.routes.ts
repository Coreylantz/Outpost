import type { Express } from "express";

import { employersPath, industriesPath, exclusionsPath } from "@outpost/contracts";

import * as controller from "../controllers/employers.controller";
import type { Database } from "../utils/database";

export function registerEmployerRoutes(app: Express, db: Database) {
  app.get(exclusionsPath, controller.listExclusions.bind(null, db));
  app.patch(exclusionsPath, controller.updateExclusion.bind(null, db));
  app.get(employersPath + "/:id", controller.getEmployer.bind(null, db));
  app.patch(industriesPath + "/:id", controller.updateIndustryPreference.bind(null, db));
  app.patch(employersPath + "/:id", controller.updateEmployerPreference.bind(null, db));
  app.get(employersPath + "/:id/logo", controller.getLogo.bind(null, db));
  app.post(employersPath + "/:id/refresh", controller.refresh.bind(null, db));
}
