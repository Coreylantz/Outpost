// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { jobsPath } from "@job-hunter/contracts";
import { renderApp } from "../../test/renderApp";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("Given any page, When I read the menu, Then every section is one link away", () => {
  renderApp("/tracker", { ["GET " + jobsPath]: [] });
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
