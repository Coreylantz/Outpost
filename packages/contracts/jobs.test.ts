import { expect, it } from "vitest";
import {
  openLink,
  jobsPath,
  intermediary,
  discoveryQuery,
  jobInput,
  normalizeUrl,
  trackingUpdate,
} from "./index";

it("ignores tracking parameters while preserving job identifiers", () => {
  expect(normalizeUrl("https://EXAMPLE.org/jobs?utm_source=email&id=abc")).toBe(
    "https://example.org/jobs?id=abc",
  );
});

it("accepts a link or complete manual entry but rejects partial details", () => {
  const url = "https://example.org/jobs";
  expect(jobInput.safeParse({ url }).success).toBe(true);
  expect(jobInput.safeParse({ url, title: "Developer" }).success).toBe(false);
  expect(
    jobInput.safeParse({ url, title: "Developer", company: "Acme", description: "Build things" })
      .success,
  ).toBe(true);
  expect(jobInput.safeParse({ url: "bad" }).success).toBe(false);
  expect(jobInput.safeParse({ url: "file:///tmp/demo" }).success).toBe(false);
});

it("rejects credentials and preserves distinct hash-routed vacancies", () => {
  expect(jobInput.safeParse({ url: "https://user:secret@example.org/job" }).success).toBe(false);
  expect(normalizeUrl("https://example.org/?utm_medium=a&utm_source=b#/jobs/open")).toBe(
    "https://example.org/#/jobs/open",
  );
});

it("rejects oversized URLs after percent encoding", () => {
  const characters = 500;
  expect(jobInput.safeParse({ url: "https://example.org/" + "é".repeat(characters) }).success).toBe(
    false,
  );
});

it("requires valid tracking changes and rejects empty edits", () => {
  expect(trackingUpdate.safeParse({ stage: "Interview", followUp: "2026-01-01" }).success).toBe(
    true,
  );
  for (const edit of [{}, { stage: "??" }, { followUp: "2026-02-30" }, { company: "x" }])
    expect(trackingUpdate.safeParse(edit).success).toBe(false);
});

it("accepts only search terms and rejects provider overrides", () => {
  expect(discoveryQuery.safeParse({ query: "frontend in Toronto" }).success).toBe(true);
  for (const input of [
    { provider: "FreeHire", query: "jobs" },
    { query: "   " },
    { query: "jobs", notes: "private" },
  ])
    expect(discoveryQuery.safeParse(input).success).toBe(false);
});

it("uses the LinkedIn posting ID across regional and tracked job links only", () => {
  const canonical = "https://www.linkedin.com/jobs/view/4437940223/";
  expect(
    normalizeUrl("https://ca.linkedin.com/jobs/view/developer-at-sample-4437940223?trackingId=abc"),
  ).toBe(canonical);
  expect(normalizeUrl(canonical + "?refId=abc")).toBe(canonical);
  const unrelated = "https://notlinkedin.com/jobs/view/4437940223/?refId=abc";
  expect(normalizeUrl(unrelated)).toBe(unrelated);
});

it("distinguishes Google careers from job search results", () => {
  expect(intermediary("https://careers.google.com/jobs/123")).toBe(false);
  expect(intermediary("https://www.google.com/search?q=developer")).toBe(true);
});
it("only accepts guarded opportunities as save inputs", () => {
  const id = crypto.randomUUID();
  const fields = { title: "Developer", company: "Acme", description: "Build things" };
  expect(jobInput.safeParse({ ...fields, url: openLink(id) }).success).toBe(true);
  expect(jobInput.safeParse({ ...fields, url: openLink(id, jobsPath) }).success).toBe(false);
});

it("returns only same-origin paths for guarded links and rejects lookalikes", () => {
  const id = crypto.randomUUID();
  const path = "/api/opportunities/" + id + "/open";
  expect(openLink(id)).toBe(path);
  expect(openLink(id, jobsPath)).toBe("/api/jobs/" + id + "/open");
  expect(intermediary(path)).toBe(false);
  for (const url of ["/" + path, path + "?redirect=evil", path + "/extra", "/api/jobs/bad/open"]) {
    expect(
      jobInput.safeParse({ url, title: "Developer", company: "Studio", description: "Build tools" })
        .success,
    ).toBe(false);
  }
});
