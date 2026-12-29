import type { Express } from "express";

import { discoveryPath, importsPath, preferencesPath, runsPath } from "@outpost/contracts";

import * as controller from "../controllers/discovery.controller";
import type { Database } from "../utils/database";

export function registerDiscoveryRoutes(app: Express, db: Database) {
  app.get(preferencesPath, controller.getPreferences.bind(null, db));
  app.put(preferencesPath, controller.updatePreferences.bind(null, db));
  app.get(runsPath, controller.listRuns.bind(null, db));
  app.post(runsPath, controller.startRun.bind(null, db));
  app.post(importsPath, controller.importPosting.bind(null, db));
  app.post(discoveryPath, controller.search.bind(null, db));
}
