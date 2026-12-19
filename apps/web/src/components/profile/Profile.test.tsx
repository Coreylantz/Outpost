// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { exclusionsPath, preferencesPath } from "@job-hunter/contracts";
import { profile, renderApp } from "../../test/renderApp";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function lastBody(fetcher: ReturnType<typeof vi.fn>) {
  const [, init] = fetcher.mock.lastCall ?? [];
  return JSON.parse(String(init?.body));
}
const group = (name: string) => screen.findByRole("group", { name });

it("Given no profile, When I add the roles I want as chips and save, Then my profile is created", async () => {
  const { user, fetcher } = await renderApp("/profile", {
    ["GET " + preferencesPath]: null,
    ["GET " + exclusionsPath]: [],
    ["PUT " + preferencesPath]: (body: object) => body,
  });
  const roles = within(await group("Roles"));
  const field = roles.getByLabelText("Required");
  expect(field).toHaveAccessibleDescription(/press enter/i);
  await user.type(field, "Frontend developer{Enter}UI engineer{Enter}ui engineer{Enter}");
  const chips = within(roles.getByRole("list", { name: "Required roles" })).getAllByRole(
    "listitem",
  );
  expect(chips.map((chip) => chip.textContent)).toEqual(["Frontend developer", "UI engineer"]);
  expect(field).toHaveValue("");
  expect(fetcher).not.toHaveBeenCalledWith(
    preferencesPath,
    expect.objectContaining({ method: "PUT" }),
  );
  await user.click(screen.getByRole("button", { name: "Save profile" }));
  expect(await screen.findByText("Profile saved.")).toBeVisible();
  expect(lastBody(fetcher)).toMatchObject({
    roles: ["Frontend developer", "UI engineer"],
    locations: [],
    schedule: "paused",
  });
});

it("Given a seniority chip, When I remove it with the keyboard, Then focus returns to its field and it is not saved", async () => {
  const { user, fetcher } = await renderApp("/profile", {
    ["GET " + preferencesPath]: profile,
    ["GET " + exclusionsPath]: [],
    ["PUT " + preferencesPath]: (body: object) => body,
  });
  const seniority = within(await group("Seniority"));
  seniority.getByRole("button", { name: "Remove Senior" }).focus();
  await user.keyboard("{Enter}");
  expect(seniority.queryByRole("button", { name: "Remove Senior" })).toBeNull();
  expect(seniority.getByLabelText("Required")).toHaveFocus();
  expect(await screen.findByText("Removed Senior.")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Save profile" }));
  await screen.findByText("Profile saved.");
  expect(lastBody(fetcher)).toMatchObject({ seniority: [] });
});

it("Given a profile, When I add a preferred location and pay, Then my search keywords and schedule are kept", async () => {
  const { user, fetcher } = await renderApp("/profile", {
    ["GET " + preferencesPath]: profile,
    ["GET " + exclusionsPath]: [],
    ["PUT " + preferencesPath]: (body: object) => body,
  });
  await user.type(within(await group("Locations")).getByLabelText("Preferred"), "Remote");
  await user.type(within(await group("Pay")).getByLabelText("Preferred"), "150000");
  await user.click(screen.getByRole("button", { name: "Save profile" }));
  await screen.findByText("Profile saved.");
  expect(lastBody(fetcher)).toEqual({
    ...profile,
    preferred: { locations: ["Remote"], minimumAnnualCad: 150000 },
  });
});

it("Given excluded companies, When I remove one and add another, Then the list follows the server", async () => {
  const { user, fetcher } = await renderApp("/profile", {
    ["GET " + preferencesPath]: profile,
    ["GET " + exclusionsPath]: ["Blocked Inc."],
    ["PATCH " + exclusionsPath]: (body: { company: string; excluded: boolean }) =>
      body.excluded ? [body.company] : [],
  });
  const companies = within(await screen.findByRole("region", { name: "Excluded companies" }));
  await user.click(await companies.findByRole("button", { name: "Remove Blocked Inc." }));
  expect(await companies.findByText("No excluded companies.")).toBeVisible();
  await user.type(companies.getByLabelText("Company"), "Contoso");
  await user.click(companies.getByRole("button", { name: "Exclude" }));
  expect(await companies.findByText("Contoso")).toBeVisible();
  expect(lastBody(fetcher)).toEqual({ company: "Contoso", excluded: true });
});
