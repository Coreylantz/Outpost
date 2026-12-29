import type { Express } from "express";

import { integrationsPath } from "@outpost/contracts";

import * as controller from "../controllers/integrations.controller";
import type { Database } from "../utils/database";

export function registerIntegrationRoutes(app: Express, db: Database) {
  app.get(integrationsPath, controller.getSettings.bind(null, db));
  app.patch(integrationsPath, controller.updateSettings.bind(null, db));
}
