import { indexExistingJobs } from "./opportunities";
import { apiPort } from "@job-hunter/contracts";
import { connect } from "@job-hunter/database";
import { createApp } from "./app";
import { startScheduler } from "./discovery";

const db = connect();
await indexExistingJobs(db);
createApp(db).listen(apiPort, "127.0.0.1", () => startScheduler(db));
