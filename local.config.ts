import { existsSync } from "node:fs";

const envFile = new URL("./.env", import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);

const loopback = "127.0.0.1";
const localHosts = new Set([loopback, "localhost"]);
const defaultApiPort = 3001;
const minPort = 1;
const maxPort = 65535;
const defaultAppPort = 5173;
const previewPort = 4173;

export function localConfig(env: NodeJS.ProcessEnv) {
  const apiHost = env.API_HOST ?? loopback;
  const apiPort = Number(env.API_PORT ?? defaultApiPort);
  if (!localHosts.has(apiHost)) throw Error("API_HOST must be a loopback host.");
  if (!Number.isInteger(apiPort) || apiPort < minPort || apiPort > maxPort)
    throw Error("API_PORT must be a valid TCP port.");

  const origin = env.APP_ORIGIN ?? `http://${loopback}:${defaultAppPort}`;
  const app = new URL(origin);
  if (
    !localHosts.has(app.hostname) ||
    app.protocol !== "http:" ||
    !Number(app.port) ||
    app.origin !== origin
  )
    throw Error("APP_ORIGIN must be a loopback HTTP origin with a port and no path.");
  const previewOrigin = `http://${app.hostname}:${previewPort}`;
  return {
    apiHost,
    apiPort,
    apiOrigin: `http://${apiHost}:${apiPort}`,
    app,
    previewOrigin,
    previewPort,
    localHosts,
  };
}

export const local = localConfig(process.env);
