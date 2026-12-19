// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { jobsPath, opportunitiesPath, preferencesPath, runsPath } from "@job-hunter/contracts";
import { profile, renderApp } from "../../test/renderApp";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("Given any page, When I read the menu, Then every section is one link away", async () => {
  await renderApp("/tracker", { ["GET " + jobsPath]: [] });
  // jsdom never opens popovers, so it cannot name the hidden menu.
  const menu = screen.getByRole("navigation", { hidden: true });
  expect(menu).toHaveAttribute("aria-label", "Main");
  const links = [...menu.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")]);
  expect(links).toEqual([
    ["Overview", "/"],
    ["Search", "/search"],
    ["Job tracker", "/tracker"],
    ["Profile", "/profile"],
    ["Settings", "/settings"],
  ]);
  expect(within(menu).getByRole("link", { name: "Job tracker", hidden: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

const job = {
  id: crypto.randomUUID(),
  title: "Developer",
  company: "Acme",
  description: "Develop tooling",
  url: "https://example.org/job",
  createdAt: "2026-12-01T13:00:00.000Z",
};
const overview = {
  ["GET " + preferencesPath]: profile,
  ["GET " + opportunitiesPath]: [],
  ["GET " + runsPath]: [],
  ["GET " + jobsPath]: [job],
};

it("Given the overview, When I open the job tracker, Then its heading has focus and my jobs show at once", async () => {
  const { user } = await renderApp("/", overview);
  await user.click(await screen.findByRole("link", { name: "Open job tracker" }));
  const heading = await screen.findByRole("heading", { level: 1, name: "Job tracker" });
  expect(heading).toHaveFocus();
  expect(document.title).toBe("Job tracker · Job Hunter");
  expect(screen.queryByText("Loading jobs…")).toBeNull();
  expect(screen.getByRole("button", { name: "Developer" })).toBeVisible();
});

it("Given I opened the tracker from the overview, When I go back, Then the overview returns", async () => {
  const { user } = await renderApp("/", overview);
  await user.click(await screen.findByRole("link", { name: "Open job tracker" }));
  await screen.findByRole("heading", { level: 1, name: "Job tracker" });
  act(() => history.back());
  expect(await screen.findByRole("heading", { level: 1, name: "Overview" })).toHaveFocus();
});

it("Given an unknown address, When it opens, Then Page not found offers a way home", async () => {
  await renderApp("/nowhere", {});
  expect(screen.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Go to the overview" })).toHaveAttribute("href", "/");
  expect(document.title).toBe("Page not found · Job Hunter");
});
