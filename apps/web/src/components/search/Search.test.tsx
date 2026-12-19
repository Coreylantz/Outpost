// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import {
  employerPage,
  exclusionsPath,
  opportunitiesPath,
  preferencesPath,
  runsPath,
} from "@job-hunter/contracts";
import { match, profile, renderApp, searchRun } from "../../test/renderApp";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const item = match({ employerId: crypto.randomUUID(), employerPreference: "preferred" });
const itemPath = opportunitiesPath + "/" + item.id;
function routes(extra = {}) {
  return {
    ["GET " + preferencesPath]: profile,
    ["GET " + opportunitiesPath]: [item],
    ["GET " + runsPath]: [searchRun()],
    ...extra,
  };
}
const card = () => screen.findByRole("article", { name: item.title });

it("Given a new match, When I read it, Then I see why it matches and a link to the employer", async () => {
  await renderApp("/search", routes());
  const found = await card();
  expect(within(found).getByText("Matches your keywords React.")).toBeVisible();
  expect(within(found).getByText("Fits your preferred location.")).toBeVisible();
  expect(within(found).getByText("Preferred employer")).toBeVisible();
  expect(within(found).getByRole("link", { name: "About Studio" })).toHaveAttribute(
    "href",
    employerPage + item.employerId,
  );
  expect(screen.getByText(/Last searched/)).toBeVisible();
  expect(screen.getByText("Already known")).toBeVisible();
});

it("Given a new match, When I save it, Then it goes to my tracker", async () => {
  const { user, fetcher } = await renderApp(
    "/search",
    routes({ ["PATCH " + itemPath]: { ...item, review: "saved", jobId: crypto.randomUUID() } }),
  );
  await user.click(within(await card()).getByRole("button", { name: "Save to tracker" }));
  expect(await screen.findByText("Saved Senior Frontend Engineer to your tracker.")).toBeVisible();
  expect(within(await card()).getByRole("link", { name: "In your tracker" })).toHaveAttribute(
    "href",
    "/tracker",
  );
  expect(fetcher).toHaveBeenCalledWith(
    itemPath,
    expect.objectContaining({ method: "PATCH", body: JSON.stringify({ review: "saved" }) }),
  );
});

it("Given a new match, When I dismiss it and choose Undo, Then it is undecided again", async () => {
  const { user, fetcher } = await renderApp(
    "/search",
    routes({ ["PATCH " + itemPath]: (body: { review: string }) => ({ ...item, ...body }) }),
  );
  await user.click(within(await card()).getByRole("button", { name: "Dismiss" }));
  await user.click(await screen.findByRole("button", { name: "Undo" }));
  expect(await within(await card()).findByRole("button", { name: "Dismiss" })).toBeVisible();
  expect(fetcher).toHaveBeenLastCalledWith(
    itemPath,
    expect.objectContaining({ body: JSON.stringify({ review: "unread" }) }),
  );
});

it("Given an unread match, When I show its details, Then it is marked as read and I can check the posting", async () => {
  const { user, fetcher } = await renderApp(
    "/search",
    routes({
      ["PATCH " + itemPath]: { ...item, review: "reviewed" },
      ["POST " + itemPath + "/verify"]: {
        ...item,
        availability: "open",
        url: itemPath + "/open",
        evidence: "Matched current employer listing",
      },
    }),
  );
  const found = await card();
  await user.click(within(found).getByRole("button", { name: /Show details/ }));
  expect(fetcher).toHaveBeenCalledWith(
    itemPath,
    expect.objectContaining({ body: JSON.stringify({ review: "reviewed" }) }),
  );
  await user.click(within(found).getByRole("button", { name: "Check posting" }));
  expect(await within(found).findByRole("link", { name: /Open employer posting/ })).toHaveAttribute(
    "href",
    itemPath + "/open",
  );
  expect(within(found).getByText("Matched current employer listing")).toBeVisible();
});

it("Given a match from an unwanted company, When I hide the company, Then its matches leave the list", async () => {
  let hidden = false;
  const { user, fetcher } = await renderApp(
    "/search",
    routes({
      ["PATCH " + exclusionsPath]: () => {
        hidden = true;
        return ["Studio"];
      },
      ["GET " + opportunitiesPath]: () => (hidden ? [] : [item]),
    }),
  );
  await user.click(within(await card()).getByRole("button", { name: /Show details/ }));
  await user.click(screen.getByRole("button", { name: "Hide Studio" }));
  expect(await screen.findByText(/Studio is hidden from new matches/)).toBeVisible();
  await waitFor(() => expect(screen.queryByRole("article", { name: item.title })).toBeNull());
  expect(screen.getByRole("link", { name: "Manage excluded companies" })).toHaveAttribute(
    "href",
    "/profile",
  );
  expect(fetcher).toHaveBeenCalledWith(
    exclusionsPath,
    expect.objectContaining({ body: JSON.stringify({ company: "Studio", excluded: true }) }),
  );
});

it("Given FreeHire is off, When I search now, Then I see why and where to fix it", async () => {
  const { user } = await renderApp(
    "/search",
    routes({
      ["POST " + runsPath]: Response.json({ error: "Enable FreeHire first." }, { status: 409 }),
    }),
  );
  await user.click(await screen.findByRole("button", { name: "Search now" }));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Enable FreeHire first.");
  expect(within(alert).getByRole("link", { name: "Settings" })).toHaveAttribute(
    "href",
    "/settings",
  );
});

it("Given a saved search, When I change keywords and the schedule, Then my profile criteria are kept", async () => {
  const { user, fetcher } = await renderApp(
    "/search",
    routes({ ["PUT " + preferencesPath]: (body: object) => body }),
  );
  const keywords = await screen.findByLabelText("Nice to have");
  expect(keywords).toHaveAccessibleDescription(/press enter/i);
  await user.type(keywords, "TypeScript{Enter}");
  await user.click(screen.getByRole("radio", { name: /Twice a day/ }));
  await user.click(screen.getByRole("button", { name: "Save search" }));
  expect(await screen.findByText("Search saved.")).toBeVisible();
  const [, init] = fetcher.mock.lastCall!;
  expect(JSON.parse(String(init?.body))).toEqual({
    ...profile,
    keywords: ["React", "TypeScript"],
    schedule: "twice",
  });
});

it("Given no saved profile, When I open search, Then it sends me to my profile first", async () => {
  await renderApp("/search", routes({ ["GET " + preferencesPath]: null }));
  expect(await screen.findByRole("link", { name: "Set up your profile" })).toHaveAttribute(
    "href",
    "/profile",
  );
  expect(screen.queryByRole("button", { name: "Search now" })).toBeNull();
});
