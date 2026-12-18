import { afterEach, expect, it, vi } from "vitest";
import { searchProvider } from "./providers";
const profile = { roles: ["frontend"], seniority: ["senior"] };
const query = "Developer in Toronto";
const example = {
  title: "Developer",
  company: "Studio",
  description: "Build apps",
  url: "https://example.org/jobs/dev",
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("normalizes FreeHire links, detects closure, excludes unsafe rows and sends no key", async () => {
  vi.stubEnv("JSEARCH_API_KEY", "test-key");
  const fetcher = vi.fn().mockResolvedValue(
    Response.json({
      data: [
        { ...example, url: "", apply_url: example.url },
        { ...example, url: example.url + "?utm_source=x" },
        { ...example, url: "javascript:alert(1)" },
        { ...example, url: "https://example.org/closed", closed_at: "2026-01-01" },
        null,
      ],
    }),
  );
  vi.stubGlobal("fetch", fetcher);
  expect((await searchProvider({ provider: "FreeHire", query, profile })).roles).toMatchObject([
    { ...example, source: "FreeHire" },
    { ...example, source: "FreeHire" },
    { closed: true },
  ]);
  const [call] = fetcher.mock.calls;
  const [url, options] = call!;
  expect(url.origin).toBe("https://freehire.me");
  expect(url.searchParams.get("countries")).toBe("CA");
  expect(options.redirect).toBe("error");
  expect(JSON.stringify(options.headers)).not.toContain("test-key");
});
it("never contacts a paid provider even with a key", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  vi.stubEnv("JSEARCH_API_KEY", "test-key");
  await expect(searchProvider({ provider: "JSearch", query, profile })).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});
it.each([
  ["oversized page", Response.json({ data: [] }, { headers: { "content-length": "99999999" } })],
  ["rate limit", new Response("provider details", { status: 429 })],
] as const)("rejects a provider %s without returning its body", async (_, response) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
  await expect(searchProvider({ provider: "FreeHire", query, profile })).rejects.toThrow(
    "Search unavailable",
  );
});
it("maps employer IDs, skills and requirements without returning raw text", async () => {
  const row = {
    ...example,
    company: "Atlassian",
    external_id: "globalcareers-atlassian.icims.com:27184",
    url: "",
    apply_url: "https://freehire.me/go/role",
    work_mode: "remote",
    location: "Canada",
    skills: ["React", "React"],
    enrichment: { requirements: [{ text: "Build interfaces" }] },
    description: "Build tools.\nBenefits\nUnrelated text",
  };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: [row] })));
  expect((await searchProvider({ provider: "FreeHire", query, profile })).roles).toMatchObject([
    {
      url: "https://www.atlassian.com/company/careers/details/27184",
      description: "Build tools.",
      facts: {
        location: "Canada",
        workMode: "Remote",
        skills: ["React"],
        requirements: ["Build interfaces"],
      },
    },
  ]);
});
it("uses the employer posting for a verified requisition and Workday for other roles", async () => {
  const rows = ["Senior-Software-Developer--Grow_REQ-1507", "Developer_REQ-123"].map((slug) => ({
    ...example,
    external_id: "clio.wd3.myworkdayjobs.com/ClioCareerSite:/job/Toronto/" + slug,
    url: "",
    apply_url: "https://freehire.me/go/" + slug,
  }));
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: rows })));
  expect(
    (await searchProvider({ provider: "FreeHire", query, profile })).roles.map((item) => item.url),
  ).toEqual([
    "https://www.clio.com/about/careers/job_posting-3-6783/",
    "https://clio.wd3.myworkdayjobs.com/ClioCareerSite/job/Toronto/Developer_REQ-123",
  ]);
});
it("recognizes marked headings and wrapped bullets in a provider description", async () => {
  const description =
    "About the company\n**********\n*Summary:*\n**********\nBuild tools.\n**A day in the life:**\n* \nReview code\nwith teammates\n**What you may have:**\n* \nTypeScript\n**Benefits**\nFree lunch";
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json({ data: [{ ...example, description }] })),
  );
  expect((await searchProvider({ provider: "FreeHire", query, profile })).roles).toMatchObject([
    {
      description: "Build tools.",
      facts: { responsibilities: ["Review code with teammates"], requirements: ["TypeScript"] },
    },
  ]);
});

it("builds the employer board URL from a Greenhouse requisition", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json({
        data: [
          {
            ...example,
            source: "greenhouse",
            external_id: "studio:12345",
            url: "",
            apply_url: "https://freehire.me/go/123",
          },
        ],
      }),
    ),
  );
  expect((await searchProvider({ provider: "FreeHire", query, profile })).roles).toMatchObject([
    { url: "https://job-boards.greenhouse.io/studio/jobs/12345" },
  ]);
});
it("keeps complete skill evidence and external identity for saved discovery", async () => {
  const skills = [..."abcdefghijklm", "TypeScript"];
  const fetcher = vi.fn().mockResolvedValue(
    Response.json({
      data: [
        {
          ...example,
          skills,
          source: "greenhouse",
          source_type: "ats",
          external_id: "studio:123",
          employment_type: "full_time",
          enrichment: { seniority: "senior", category: "frontend" },
        },
      ],
    }),
  );
  vi.stubGlobal("fetch", fetcher);
  const page = await searchProvider({
    query,
    provider: "FreeHire",
    profile: { roles: ["frontend"], seniority: ["senior"] },
  });
  expect(page.roles).toMatchObject([
    { externalId: "studio:123", facts: { skills, employment: "full_time", category: "frontend" } },
  ]);
  const [call] = fetcher.mock.calls;
  const [url] = call!;
  expect(url.searchParams.getAll("source_type")).toEqual(["ats", "company"]);
});
it("does not construct hosted links from malformed posting IDs", async () => {
  const malformed = "------------------------------------";
  const data = ["lever", "ashby"].map((source) => ({
    ...example,
    url: "",
    source,
    external_id: "studio:" + malformed,
  }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ data })),
  );
  const page = await searchProvider({ provider: "FreeHire", query, profile });
  expect(page.roles.map((role) => role.url)).toEqual([undefined, undefined]);
});
