import { expect, it } from "vitest";
import { jobInput, normalizeUrl } from "./index";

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
