import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, expect, it } from "vitest";
import { renderReport } from "./report.ts";

let workspace: string;

beforeEach(() => {
  workspace = mkdtempSync(join(tmpdir(), "job-hunter-size-report-"));
});

afterEach(() => {
  rmSync(workspace, { force: true, recursive: true });
});

function fixtureFile(path: string, content: string) {
  const file = join(workspace, path);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, content);
}

it("shows built files and unique installed dependencies for each app", () => {
  const chunk = 'console.log("job hunter");';
  const library = "library contents";
  fixtureFile("apps/web/dist/assets/main.js", chunk);
  fixtureFile("node_modules/shared/index.js", library);
  fixtureFile("node_modules/shared/node_modules/nested/index.js", "nested contents");
  symlinkSync("shared", join(workspace, "node_modules/shared-alias"));

  const shared = { path: join(workspace, "node_modules/shared"), version: "1.0.0" };
  const apps = [
    {
      name: "@job-hunter/web",
      path: join(workspace, "apps/web"),
      dependencies: { shared },
      devDependencies: {
        alias: { ...shared, from: "shared", path: join(workspace, "node_modules/shared-alias") },
      },
    },
    { name: "@job-hunter/api", path: join(workspace, "apps/api"), dependencies: { shared } },
  ];
  const report = renderReport(apps);

  expect(report).toContain("@job-hunter/web");
  expect(report).toContain("@job-hunter/api");
  expect(report).toContain(
    `<th scope="row">assets/main.js</th><td>${Buffer.byteLength(chunk)} B</td><td>${gzipSync(chunk).length} B</td>`,
  );
  const sharedRow = `<th scope="row">shared@1.0.0</th><td>${Buffer.byteLength(library)} B</td>`;
  const [, ...sharedEntries] = report.split(sharedRow);
  expect(sharedEntries).toHaveLength(apps.length);
  expect(report).toContain("No build output.");
  expect(report).toContain("<meter ");
});
