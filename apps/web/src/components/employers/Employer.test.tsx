// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import {
  employerPage,
  employersPath,
  industriesPath,
  type EmployerView,
} from "@job-hunter/contracts";
import { Shell } from "../shell/Shell";

const source = "https://freehire.me/api/v1/companies/northwind?limit=1";
const retrievedAt = "2026-12-18T12:00:00.000Z";
const employer: EmployerView = {
  id: crypto.randomUUID(),
  name: "Northwind",
  domain: null,
  preference: "preferred",
  profile: { overview: { value: "Tools for builders", source, retrievedAt } },
  hasLogo: false,
  effective: { preference: "excluded", cause: "Defense" },
  industries: [
    { id: crypto.randomUUID(), name: "Defense", preference: "excluded", source, retrievedAt },
  ],
  roles: [
    {
      id: crypto.randomUUID(),
      title: "Frontend Engineer",
      review: "saved",
      jobId: crypto.randomUUID(),
      stage: "Applied",
    },
    { id: crypto.randomUUID(), title: "Designer", review: "unread", jobId: null, stage: null },
  ],
};
const [defense] = employer.industries;
const defensePath = industriesPath + "/" + defense!.id;
const path = employersPath + "/" + employer.id;
const unavailable = 502,
  retried = 2,
  first = 0,
  unknownFields = 2;

function open(fetcher: typeof fetch) {
  vi.stubGlobal("fetch", fetcher);
  history.replaceState(null, "", employerPage + employer.id);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Shell />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}
afterEach(() => {
  cleanup();
  history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
});

it("Given an employer with an inherited exclusion, When I open its profile, Then I see sources, unknowns, roles and why it is excluded", async () => {
  open(vi.fn(async () => Response.json(employer)));
  expect(await screen.findByRole("heading", { level: 1, name: "Northwind" })).toBeVisible();
  expect(screen.getByText("Excluded because you excluded Defense")).toBeVisible();
  expect(screen.getByRole("radio", { name: "Preferred" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "No preference" })).not.toBeChecked();
  expect(screen.getByText("Tools for builders")).toBeVisible();
  expect(screen.getAllByRole("link", { name: "freehire.me" }).at(first)).toHaveAttribute(
    "href",
    source,
  );
  expect(screen.getAllByText("Unknown")).toHaveLength(unknownFields);
  expect(screen.getByText("Frontend Engineer")).toBeVisible();
  expect(screen.getByText("Tracked · Applied")).toBeVisible();
  expect(screen.getByText("N", { selector: ".initial" })).toBeInTheDocument();
});

it("Given an inherited exclusion, When I clear the industry exclusion, Then the profile reloads with my own choice", async () => {
  const cleared = { ...employer, effective: { preference: "preferred", cause: null } };
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json(employer))
    .mockResolvedValueOnce(Response.json({ id: defense!.id, preference: "neutral" }))
    .mockResolvedValue(Response.json(cleared));
  const user = open(fetcher);
  await user.selectOptions(await screen.findByLabelText("Preference for Defense"), "neutral");
  expect(await screen.findByText("Preferred · your choice")).toBeVisible();
  expect(fetcher).toHaveBeenCalledWith(
    defensePath,
    expect.objectContaining({ method: "PATCH", body: JSON.stringify({ preference: "neutral" }) }),
  );
});

it("Given the provider fails, When I refresh the profile, Then I keep the profile and can retry", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json(employer))
    .mockResolvedValueOnce(new Response(null, { status: unavailable }))
    .mockResolvedValue(Response.json(employer));
  const user = open(fetcher);
  await user.click(await screen.findByRole("button", { name: "Refresh profile" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Couldn’t refresh this profile. Try again.",
  );
  expect(screen.getByText("Tools for builders")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Refresh profile" }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  const refreshes = fetcher.mock.calls.filter(([url]) => url === path + "/refresh");
  expect(refreshes).toHaveLength(retried);
});

it("Given the profile cannot load, When I retry, Then it appears", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: unavailable }))
    .mockResolvedValue(Response.json(employer));
  const user = open(fetcher);
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Couldn’t load this employer.");
  await user.click(within(alert.parentElement!).getByRole("button", { name: "Retry" }));
  expect(await screen.findByRole("heading", { level: 1, name: "Northwind" })).toBeVisible();
});
