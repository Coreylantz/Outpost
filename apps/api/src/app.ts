import express from "express";

import { handleError } from "./middleware/errorHandler";
import { localAccess } from "./middleware/localAccess";
import { requireJson } from "./middleware/requireJson";
import { registerDiscoveryRoutes } from "./routes/discovery.routes";
import { registerEmployerRoutes } from "./routes/employers.routes";
import { registerIntegrationRoutes } from "./routes/integrations.routes";
import { registerJobRoutes } from "./routes/jobs.routes";
import { registerOpportunityRoutes } from "./routes/opportunities.routes";
import type { Database } from "./utils/database";

export function createApp(db: Database) {
  const app = express();

  app.use(localAccess);
  app.use(requireJson);

  // D37 keeps the same route → controller → service → repository path even for
  // small resources so readers can scan endpoints and follow matching filenames.
  registerJobRoutes(app, db);
  registerIntegrationRoutes(app, db);
  registerDiscoveryRoutes(app, db);
  registerOpportunityRoutes(app, db);
  registerEmployerRoutes(app, db);

  app.use(handleError);
  return app;
}
