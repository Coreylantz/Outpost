import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

type Dependencies = {
  dependencies?: Record<string, InstalledPackage>;
  devDependencies?: Record<string, InstalledPackage>;
  optionalDependencies?: Record<string, InstalledPackage>;
};

type InstalledPackage = Dependencies & { path: string; version: string; from?: string };
type App = Dependencies & { name: string; path: string };
type Size = { name: string; bytes: number; gzipBytes?: number };

const emptySizeBytes = 0;
const minimumMeterMaxBytes = 1;

function* filesIn(directory: string): Generator<string> {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isFile()) yield path;
    if (entry.isDirectory() && entry.name !== "node_modules") yield* filesIn(path);
  }
}

function installedSizes(app: App, measured: Map<string, number>) {
  const packages = new Map<string, Size>();

  function visit({ dependencies, devDependencies, optionalDependencies }: Dependencies) {
    for (const group of [dependencies, devDependencies, optionalDependencies]) {
      for (const [name, pkg] of Object.entries(group ?? {})) {
        if (!pkg.version.startsWith("link:") && existsSync(pkg.path)) {
          const path = realpathSync(pkg.path);
          if (!packages.has(path)) {
            let bytes = measured.get(path);
            if (bytes === undefined) {
              bytes = emptySizeBytes;
              for (const file of filesIn(path)) bytes += statSync(file).size;
              measured.set(path, bytes);
            }
            packages.set(path, { name: `${pkg.from ?? name}@${pkg.version}`, bytes });
          }
        }
        visit(pkg);
      }
    }
  }

  visit(app);
  return [...packages.values()];
}

function buildSizes(app: App): Size[] {
  const directory = join(app.path, "dist");
  if (!existsSync(directory)) return [];
  return Array.from(filesIn(directory), (file) => {
    const content = readFileSync(file);
    return {
      name: relative(directory, file),
      bytes: content.length,
      gzipBytes: gzipSync(content).length,
    };
  });
}

const bytesPerKiB = 1024;
const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

function formatSize(bytes: number) {
  return bytes < bytesPerKiB ? `${bytes} B` : `${number.format(bytes / bytesPerKiB)} KiB`;
}

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function chart(title: string, sizes: Size[], empty: string, showGzip = false) {
  sizes.sort(
    (first, second) => second.bytes - first.bytes || first.name.localeCompare(second.name),
  );
  const [largest] = sizes;
  if (!largest) return `<h3>${title}</h3><p>${empty}</p>`;
  const meterMaxBytes = Math.max(minimumMeterMaxBytes, largest.bytes);
  const total = sizes.reduce((bytes, size) => bytes + size.bytes, emptySizeBytes);
  const rows = sizes.map(
    ({ name, bytes, gzipBytes }) =>
      `<tr><th scope="row">${escapeHtml(name)}</th><td>${formatSize(bytes)}</td>` +
      (gzipBytes === undefined ? "" : `<td>${formatSize(gzipBytes)}</td>`) +
      `<td class="bar"><meter aria-hidden="true" max="${meterMaxBytes}" value="${bytes}"></meter></td></tr>`,
  );
  return `<table>
  <caption>${title} · ${formatSize(total)} total</caption>
  <thead><tr><th scope="col">Name</th><th scope="col">Size</th>${showGzip ? '<th scope="col">Gzip</th>' : ""}
  <th class="bar" scope="col">Relative size</th></tr></thead>
  <tbody>${rows.join("\n")}</tbody>
</table>`;
}

export function renderReport(apps: App[]) {
  const measured = new Map<string, number>();
  const links = apps.map(
    (app, index) => `<li><a href="#app-${index}">${escapeHtml(app.name)}</a></li>`,
  );
  const sections = apps.map(
    (app, index) => `<section>
<h2 id="app-${index}">${escapeHtml(app.name)}</h2>
${chart("Build output", buildSizes(app), "No build output.", true)}
${chart("Installed dependencies", installedSizes(app, measured), "No installed dependencies.")}
</section>`,
  );
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Job Hunter size report</title>
<style>
  :root { color-scheme: light dark; font-family: system-ui, sans-serif; }
  main { max-inline-size: 65rem; margin-inline: auto; padding: 1rem; }
  nav ul { display: flex; flex-wrap: wrap; gap: 0.5rem 1rem; padding: 0; list-style: none; }
  a:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
  table { border-collapse: collapse; inline-size: 100%; margin-block: 1.5rem; }
  caption { text-align: start; font-weight: 700; }
  th, td { border-block-end: 1px solid GrayText; padding: 0.4rem; text-align: start; overflow-wrap: anywhere; }
  tbody th { font-weight: 400; font-family: ui-monospace, monospace; }
  td { white-space: nowrap; font-variant-numeric: tabular-nums; }
  .bar { inline-size: 24%; }
  meter { inline-size: 100%; }
</style>
<main>
<h1>Job Hunter size report</h1>
<p>Build output shows sizes for individual files, with gzip estimates. Installed dependencies include transitive, development and optional packages. Each installed package location counts once per app. Apps can share packages.</p>
<nav aria-label="Apps"><ul>${links.join("")}</ul></nav>
${sections.join("\n")}
</main>
</html>
`;
}

if (import.meta.main) {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  // ponytail: The current graph is already about 700 KiB. Allow growth beyond Node's
  // 1 MiB default while bounding memory. Stream pnpm output if it reaches this cap.
  const maxListMiB = 16;
  const maxListBytes = maxListMiB * bytesPerKiB * bytesPerKiB;
  const dependencyList = execFileSync(
    "pnpm",
    ["--filter", "./apps/*", "list", "--depth", "Infinity", "--json"],
    { cwd: root, encoding: "utf8", maxBuffer: maxListBytes },
  );
  const report = renderReport(JSON.parse(dependencyList) as App[]);
  const output = join(root, "dist", "size-report.html");
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, report);
  console.log(output);
}
