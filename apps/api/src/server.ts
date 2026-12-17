import { apiPort } from "@job-hunter/contracts";
import { connect } from "@job-hunter/database";
import { createApp } from "./app";

createApp(connect()).listen(apiPort, "127.0.0.1");
