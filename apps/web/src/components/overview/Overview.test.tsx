// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { jobsPath, opportunitiesPath, preferencesPath, runsPath } from "@job-hunter/contracts";
import { match, profile, renderApp, searchRun } from "../../test/renderApp";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const job = {
  id: crypto.randomUUID(),
  title: "Developer",
  company: "Acme",
  description: "Develop tooling",
  url: "https://example.org/job",
  createdAt: "2026-12-01T13:00:00.000Z",
};
const card = (name: string) => screen.findByRole("region", { name });

it("Given new matches, tracked jobs and a finished search, When I open the overview, Then each card summarizes its page", async () => {
  await renderApp("/", {
    ["GET " + preferencesPath]: profile,
    ["GET " + opportunitiesPath]: [match(), match({ review: "reviewed" }), match()],
    ["GET " + runsPath]: [searchRun()],
    ["GET " + jobsPath]: [job, { ...job, id: crypto.randomUUID(), stage: "Applied" }],
  });
  expect(screen.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
  const matches = await card("New matches");
  expect(await within(matches).findByText(/waiting for your decision/)).toHaveTextContent(
    "2 waiting for your decision",
  );
  expect(within(matches).getByRole("link", { name: "Review new matches" })).toHaveAttribute(
    "href",
    "/search",
  );
  const applications = await card("Applications");
  expect(await within(applications).findByText("Applied")).toBeVisible();
  expect(within(applications).getByRole("link", { name: "Open job tracker" })).toHaveAttribute(
    "href",
    "/tracker",
  );
  const search = await card("Search");
  expect(await within(search).findByText(/Last searched/)).toBeVisible();
  expect(within(search).getByText(/Searches daily at 8:00/)).toBeVisible();
});

it("Given no saved profile, When I open the overview, Then it asks me to set up my profile", async () => {
  await renderApp("/", {
    ["GET " + preferencesPath]: null,
    ["GET " + opportunitiesPath]: [],
    ["GET " + runsPath]: [],
    ["GET " + jobsPath]: [],
  });
  const matches = await card("New matches");
  expect(await within(matches).findByRole("link", { name: "Set up your profile" })).toHaveAttribute(
    "href",
    "/profile",
  );
});

it("Given a summary fails to load, When I retry, Then the card shows its summary", async () => {
  let attempts = 0;
  const { user } = await renderApp("/", {
    ["GET " + preferencesPath]: profile,
    ["GET " + opportunitiesPath]: [],
    ["GET " + runsPath]: [],
    ["GET " + jobsPath]: () => (attempts++ ? [job] : new Response(null, { status: 500 })),
  });
  const applications = await card("Applications");
  await user.click(await within(applications).findByRole("button", { name: "Retry" }));
  expect(await within(applications).findByText("Saved")).toBeVisible();
});
