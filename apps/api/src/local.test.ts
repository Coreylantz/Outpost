import { expect, it } from "vitest";
import { localConfig } from "../../../local.config";

it("uses the configured loopback API and browser origin", () => {
  const config = localConfig({
    API_HOST: "localhost",
    API_PORT: "3100",
    APP_ORIGIN: "http://localhost:5200",
  });
  expect(config.apiOrigin).toBe("http://localhost:3100");
  expect(config.app.origin).toBe("http://localhost:5200");
});
it.each([
  { API_HOST: "0.0.0.0" },
  { API_PORT: "0" },
  { API_PORT: "65536" },
  { APP_ORIGIN: "https://example.org" },
  { APP_ORIGIN: "http://localhost:5173/path" },
])("rejects unsafe local configuration %o", (env) => {
  expect(() => localConfig(env)).toThrow();
});
