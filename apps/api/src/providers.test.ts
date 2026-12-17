import { afterEach, expect, it, vi } from "vitest";
import { searchProvider } from "./providers";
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
it("deduplicates canonical FreeHire links, excludes closed and unsafe rows and sends no key", async () => {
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
  expect(await searchProvider({ provider: "FreeHire", query })).toEqual([
    { ...example, source: "FreeHire" },
  ]);
  const [call] = fetcher.mock.calls;
  const [url, options] = call!;
  expect(url.origin).toBe("https://freehire.me");
  expect(url.searchParams.get("countries")).toBe("CA");
  expect(options.redirect).toBe("error");
  expect(JSON.stringify(options.headers)).not.toContain("test-key");
});
it("uses the JSearch key only on the fixed API host and prefers direct application links", async () => {
  const fetcher = vi.fn().mockResolvedValue(
    Response.json({
      data: {
        jobs: [
          {
            job_title: example.title,
            employer_name: example.company,
            job_description: example.description,
            apply_options: [{ is_direct: true, apply_link: example.url }],
          },
        ],
      },
    }),
  );
  vi.stubGlobal("fetch", fetcher);
  vi.stubEnv("JSEARCH_API_KEY", "");
  await expect(searchProvider({ provider: "JSearch", query })).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
  vi.stubEnv("JSEARCH_API_KEY", "test-key");
  expect(await searchProvider({ provider: "JSearch", query })).toEqual([
    { ...example, source: "JSearch" },
  ]);
  const [call] = fetcher.mock.calls;
  const [url, options] = call!;
  expect(url.origin).toBe("https://api.openwebninja.com");
  expect(options.headers["x-api-key"]).toBe("test-key");
  expect(options.redirect).toBe("error");
});
it.each([
  ["oversized page", Response.json({ data: [] }, { headers: { "content-length": "99999999" } })],
  ["rate limit", new Response("provider details", { status: 429 })],
] as const)("rejects a provider %s without returning its body", async (_, response) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
  await expect(searchProvider({ provider: "FreeHire", query })).rejects.toThrow(
    "Search unavailable",
  );
});
