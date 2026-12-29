import { Readable } from "node:stream";
import { vi, expect, it } from "vitest";
import { isPublicAddress } from "../utils/download";
import { extractPosting, importPosting } from "./postingImporter";

vi.mock("node:https", () => ({ get: (...args: unknown[]) => download(...args) }));
const download = vi.fn();

it.each([
  "127.0.0.1",
  "169.254.169.254",
  "10.0.0.1",
  "192.168.0.1",
  "::1",
  "::ffff:127.0.0.1",
  "fc00::1",
  "fe80::1",
  "64:ff9b::a00:1",
])("blocks %s", (address) => {
  expect(isPublicAddress(address)).toBe(false);
});

it("extracts a nested job snapshot as plain text despite unrelated malformed metadata", () => {
  const url = "https://example.org/jobs";
  const html = `<script type="application/ld+json">{bad}</script>
 <script type="application/ld+json">{"@graph":[{"@type":"JobPosting","title":"Developer","hiringOrganization":{"name":"Example"},"description":"<p>Build</p><p>apps &amp; tools</p>"}]}</script>`;
  expect(extractPosting(url, html)).toEqual({
    url,
    title: "Developer",
    company: "Example",
    description: "Build\napps & tools",
  });
});
it("reads a single marked job description and ignores navigation or scripts", () => {
  const text =
    "Develop accessible applications for teams around the world. Work with our designers and engineers on customer feedback and product launches.";
  const url = "https://example.org/jobs";
  const html =
    '<meta property="og:site_name" content="Studio"><main><h1>Engineer</h1><div class="job-description"><nav>Menu</nav><p>' +
    text +
    "</p><script>ignore</script></div></main>";
  expect(extractPosting(url, html)).toEqual({
    title: "Engineer",
    description: text,
    url,
    company: "Studio",
  });
  expect(extractPosting(url, html + html)).toBeUndefined();
});

it("follows a safe relative redirect and rejects downgrade, credentials, private addresses and loops", async () => {
  const url = "https://example.org/post";
  const text =
    '<script type="application/ld+json">{"@type":"JobPosting","title":"Engineer","description":"Build","hiringOrganization":{"name":"Example"}}</script>';
  const redirect = 302;
  const ok = 200;
  download.mockImplementation(
    (target: URL, _options: unknown, callback: (response: Readable) => void) => {
      const done = target.pathname === "/final";
      const data = Object.assign(Readable.from([Buffer.from(text)]), {
        statusCode: done ? ok : redirect,
        headers: { location },
      });
      callback(data);
      return data;
    },
  );
  let location = "/final";
  try {
    expect(await importPosting(url)).toMatchObject({
      title: "Engineer",
      url: "https://example.org/final",
    });
    for (location of [
      "http://example.org/final",
      "https://someone@example.org/final",
      "https://127.0.0.1/final",
      "https://example.org:8999/final",
      "file:///final",
      url,
    ]) {
      expect(await importPosting(url).catch(() => undefined)).toBeUndefined();
    }
  } finally {
    download.mockReset();
  }
});

it("does not mistake generic product metadata for a vacancy", () => {
  const html =
    '<meta property="og:site_name" content="Shop"><h1>Desk</h1><div itemprop="description">A desk</div>';
  expect(extractPosting("https://example.org", html)).toBeUndefined();
});
it("uses a same-site canonical posting and extracts structured role fields", () => {
  const data = {
    "@type": "JobPosting",
    title: "Developer",
    hiringOrganization: { name: "Example" },
    jobLocation: { address: { addressLocality: "Toronto" } },
    description: "<p>Build apps.</p><h2>Requirements</h2><ul><li>TypeScript</li></ul>",
  };
  expect(
    extractPosting(
      "https://example.org/share",
      `<link rel="canonical" href="/jobs/dev?utm_source=x"><script type="application/ld+json">${JSON.stringify(data)}</script>`,
    ),
  ).toMatchObject({
    url: "https://example.org/jobs/dev",
    description: "Build apps.",
    facts: { location: "Toronto", requirements: ["TypeScript"] },
  });
});
it("preserves CA when supplied as a region", () => {
  const data = {
    "@type": "JobPosting",
    title: "Engineer",
    hiringOrganization: { name: "Studio" },
    description: "Build apps",
    jobLocation: { address: { addressRegion: "CA" } },
  };
  expect(
    extractPosting(
      "https://example.org/job",
      `<script type="application/ld+json">${JSON.stringify(data)}</script>`,
    )?.facts?.location,
  ).toBe("CA");
});
it("keeps the employer site from structured hiring organization data, but not from the posting URL or a hiring platform", () => {
  const page = (organization: object) =>
    `<script type="application/ld+json">${JSON.stringify({
      "@type": "JobPosting",
      title: "Engineer",
      description: "Build apps",
      hiringOrganization: { name: "Studio", ...organization },
    })}</script>`;
  const url = "https://careers.studio.example/jobs/1";
  expect(extractPosting(url, page({ sameAs: "https://www.studio.example/" }))).toMatchObject({
    employerDomain: "studio.example",
  });
  expect(extractPosting(url, page({}))?.employerDomain).toBeUndefined();
  expect(
    extractPosting(url, page({ url: "https://job-boards.greenhouse.io/studio" }))?.employerDomain,
  ).toBeUndefined();
});
