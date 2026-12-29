import { connect } from "@outpost/database";

import { local } from "../../../local.config";
import { createApp } from "./app";
import { linkEmployers } from "./repositories/employerIdentity.repository";
import { indexExistingJobs } from "./repositories/opportunities.repository";
import { startScheduler } from "./services/discovery.service";

const db = connect();
await indexExistingJobs(db);
await linkEmployers(db);
createApp(db).listen(local.apiPort, local.apiHost, () => startScheduler(db));
