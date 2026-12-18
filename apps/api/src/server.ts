import { indexExistingJobs } from "./opportunities";
import { local } from "../../../local.config";
import { connect } from "@job-hunter/database";
import { createApp } from "./app";
import { startScheduler } from "./discovery";

const db = connect();
await indexExistingJobs(db);
createApp(db).listen(local.apiPort, local.apiHost, () => startScheduler(db));
