// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, cleanup } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import {
  employerPage,
  integrationsPath,
  discoveryPath,
  jobsPath,
  manualEntryCode,
} from "@job-hunter/contracts";
import { App } from "./App";

HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
const employerId = crypto.randomUUID();
const posting = {
  id: crypto.randomUUID(),
  title: "Developer",
  company: "Acme",
  description: "Develop tooling",
  url: "https://example.org/job",
  createdAt: new Date().toISOString(),
};
function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}
afterEach(() => {
  cleanup();
  history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
});
it("Given a saved job, When I open it, Then I see the summary, requirements and link", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        Response.json([
          { ...posting, facts: { location: "Toronto", requirements: ["Build interfaces"] } },
        ]),
      ),
  );
  const user = setup();
  await user.click(await screen.findByRole("button", { name: /Developer/ }));
  expect(screen.getByText("Toronto")).toBeVisible();
  expect(screen.getByText("Build interfaces")).toBeVisible();
  expect(screen.getByText(posting.description)).toBeTruthy();
  expect(screen.getByRole("link", { name: /Original posting/ }).getAttribute("href")).toBe(
    posting.url,
  );
});
it("Given a posting that cannot be imported, When I enter its details, Then the job appears in my list", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json({ code: manualEntryCode }, { status: 422 }))
    .mockResolvedValueOnce(Response.json(posting, { status: 201 }));
  vi.stubGlobal("fetch", request);
  const user = setup();
  await user.click(screen.getByRole("button", { name: "Add job" }));
  await user.type(screen.getByLabelText("Job URL"), posting.url);
  const save = screen.getByRole("button", { name: "Save job" });
  await user.click(save);
  await user.type(await screen.findByLabelText("Title"), posting.title);
  await user.type(screen.getByLabelText("Company"), posting.company);
  await user.type(screen.getByLabelText("Description"), posting.description);
  await user.click(save);
  expect(await screen.findByRole("button", { name: /Developer/ })).toBeTruthy();
  expect(request).toHaveBeenLastCalledWith(jobsPath, expect.objectContaining({ method: "POST" }));
});
it("Given the job list fails to load, When I retry, Then saved jobs are restored", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockRejectedValueOnce(Error("Unavailable"))
      .mockResolvedValueOnce(Response.json([posting])),
  );
  const user = setup();
  await user.click(await screen.findByRole("button", { name: "Retry" }));
  expect(await screen.findByRole("button", { name: posting.title })).toBeTruthy();
});
it("Given I entered a manual description, When I correct the source URL, Then my work is preserved", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(Response.json({ code: manualEntryCode }, { status: 422 })),
  );
  const user = setup();
  await user.click(screen.getByRole("button", { name: "Add job" }));
  const url = screen.getByLabelText("Job URL");
  await user.type(url, posting.url);
  await user.click(screen.getByRole("button", { name: "Save job" }));
  await user.type(await screen.findByLabelText("Description"), posting.description);
  await user.type(url, "-corrected");
  expect(screen.getByDisplayValue(posting.description)).toBeTruthy();
});
it("Given a failed initial load, When I save a new job, Then earlier jobs also return", async () => {
  const earlier = {
    ...posting,
    id: crypto.randomUUID(),
    title: "Designer",
    url: "https://example.org/earlier",
  };
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockRejectedValueOnce(Error("Unavailable"))
      .mockResolvedValueOnce(Response.json(posting, { status: 201 }))
      .mockResolvedValueOnce(Response.json([posting, earlier])),
  );
  const user = setup();
  await screen.findByRole("button", { name: "Retry" });
  await user.click(screen.getByRole("button", { name: "Add job" }));
  await user.type(screen.getByLabelText("Job URL"), posting.url);
  await user.click(screen.getByRole("button", { name: "Save job" }));
  expect(await screen.findByRole("button", { name: earlier.title })).toBeTruthy();
});

it("Given an overdue follow-up, When I clear the date and save, Then it leaves the due list", async () => {
  const prior = { ...posting, notes: "Call Sam", followUp: "2020-01-01" };
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json([prior]))
    .mockResolvedValueOnce(Response.json({ ...prior, followUp: null }));
  vi.stubGlobal("fetch", fetcher);
  const user = setup();
  await user.click(await screen.findByRole("button", { name: "Review notes for Developer" }));
  expect(screen.getByDisplayValue(prior.notes)).toBeTruthy();
  await user.clear(screen.getByLabelText("Follow-up date"));
  await user.click(screen.getByRole("button", { name: "Save changes" }));
  expect(screen.queryByRole("region", { name: "Due follow-ups" })).toBeNull();
  expect(fetcher).toHaveBeenLastCalledWith(
    jobsPath + "/" + posting.id,
    expect.objectContaining({ method: "PATCH", body: JSON.stringify({ followUp: null }) }),
  );
});
it("Given a move fails, When the server rejects it, Then the card stays in its original stage", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json([posting]))
      .mockRejectedValueOnce(Error("Disconnected")),
  );
  const user = setup();
  await user.selectOptions(await screen.findByLabelText("Move Developer"), "Applied");
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.getByDisplayValue("Saved")).toBeTruthy();
});

const settings = { Direct: true, FreeHire: false, JSearch: false, jsearchConfigured: false };
it("Given disabled providers, When I enable FreeHire, Then the server confirms the setting and JSearch remains unavailable", async () => {
  history.replaceState(null, "", "/settings");
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json(settings))
    .mockResolvedValueOnce(Response.json({ ...settings, FreeHire: true }));
  vi.stubGlobal("fetch", request);
  const user = setup();
  expect(screen.getByRole("heading", { name: "Settings" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Job Hunter home" })).toHaveAttribute("href", "/");
  expect(screen.getByRole("button", { name: "Menu" })).toBeVisible();
  await user.click(await screen.findByRole("switch", { name: "FreeHire" }));
  expect(await screen.findByRole("switch", { name: "FreeHire", checked: true })).toBeTruthy();
  expect(request).toHaveBeenLastCalledWith(
    integrationsPath,
    expect.objectContaining({
      method: "PATCH",
      body: JSON.stringify({ name: "FreeHire", enabled: true }),
    }),
  );
  expect(screen.getByRole("switch", { name: "JSearch" }).hasAttribute("disabled")).toBe(true);
});
it("Given an enabled provider, When I preview a match, Then it is only stored after I choose Save job", async () => {
  const result = {
    title: posting.title,
    description: posting.description,
    url: posting.url,
    company: posting.company,
    source: "FreeHire",
    employerId,
  };
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json([result]))
    .mockResolvedValueOnce(Response.json({ ...posting, source: result.source }, { status: 201 }));
  vi.stubGlobal("fetch", request);
  const user = setup();
  await user.click(screen.getByRole("button", { name: "Discover" }));
  const keywords = await screen.findByRole("textbox", { name: "Keywords" });
  expect(keywords).toHaveAccessibleDescription(/Senior frontend engineer in Toronto/);
  expect(screen.queryByRole("combobox")).toBeNull();
  await user.type(keywords, "frontend");
  await user.click(screen.getByRole("button", { name: "Search" }));
  await user.click(await screen.findByText(posting.title));
  expect(request).toHaveBeenLastCalledWith(
    discoveryPath,
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ query: "frontend" }),
    }),
  );
  expect(screen.getByRole("link", { name: "About Acme" })).toHaveAttribute(
    "href",
    employerPage + employerId,
  );
  await user.click(screen.getByRole("button", { name: "Save job" }));
  expect(await screen.findByRole("button", { name: posting.title })).toBeTruthy();
  const [, saved] = request.mock.lastCall ?? [];
  expect(JSON.parse(saved.body).employerId).toBeUndefined();
});
it("Given a tracked job with a known employer, When I view my jobs, Then the company links to its profile", async () => {
  const employerId = crypto.randomUUID();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json([{ ...posting, employerId }])),
  );
  setup();
  expect(await screen.findByRole("link", { name: "Acme" })).toHaveAttribute(
    "href",
    employerPage + employerId,
  );
});
it("Given a blocked posting, When I paste its text, Then I can edit the parsed details locally", async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json([]));
  vi.stubGlobal("fetch", request);
  const user = setup();
  await user.click(screen.getByRole("button", { name: "Add job" }));
  await user.click(screen.getByRole("button", { name: "Paste text" }));
  await user.click(screen.getByLabelText("Posting text"));
  await user.paste("Developer\n\nAcme\nDevelop tooling");
  await user.click(screen.getByRole("button", { name: "Review details" }));
  expect(screen.getByDisplayValue(posting.company)).toBeTruthy();
  expect(screen.getByDisplayValue(posting.description)).toBeTruthy();
  const initialListRequest = 1;
  expect(request).toHaveBeenCalledTimes(initialListRequest);
});
it("Given a blocked direct import, When I switch to paste, Then the URL survives and the details can be reviewed", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json({ code: manualEntryCode }, { status: 422 }));
  vi.stubGlobal("fetch", request);
  const user = setup();
  await user.click(screen.getByRole("button", { name: "Add job" }));
  await user.type(screen.getByLabelText("Job URL"), posting.url);
  await user.click(screen.getByRole("button", { name: "Save job" }));
  await screen.findByLabelText("Title");
  await user.click(screen.getByRole("button", { name: "Paste text" }));
  await user.click(screen.getByLabelText("Posting text"));
  await user.paste("Developer\nAcme\nBuild\n\nTest");
  await user.click(screen.getByRole("button", { name: "Review details" }));
  expect(screen.getByDisplayValue(posting.url)).toBeTruthy();
  expect((screen.getByLabelText("Description") as HTMLTextAreaElement).value).toBe("Build\n\nTest");
});
it("Given a partially typed manual entry, When I cancel pasting, Then the draft remains intact", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(Response.json({ code: manualEntryCode }, { status: 422 })),
  );
  const user = setup();
  await user.click(screen.getByRole("button", { name: "Add job" }));
  await user.type(screen.getByLabelText("Job URL"), posting.url);
  await user.click(screen.getByRole("button", { name: "Save job" }));
  await user.type(await screen.findByLabelText("Title"), posting.title);
  await user.click(screen.getByRole("button", { name: "Paste text" }));
  await user.click(screen.getByRole("button", { name: "Back" }));
  expect(screen.getByDisplayValue(posting.title)).toBeTruthy();
});

it("Given no search integrations, When I search, Then I can go directly to settings", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(new Response(null, { status: 403 })),
  );
  const user = setup();
  await user.click(screen.getByRole("button", { name: "Discover" }));
  await user.type(screen.getByLabelText("Keywords"), "frontend");
  await user.click(screen.getByRole("button", { name: "Search" }));
  const notice = await screen.findByText(/Enable a search integration/);
  expect(notice.querySelector("a")?.getAttribute("href")).toBe("/settings");
});

const delayMs = 300;
const minimumMs = 400;
const tickMs = 1;

it("Given a fast tracker request, When jobs arrive before the delay, Then the loader never appears", async () => {
  vi.useFakeTimers();
  try {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json([posting])));
    setup();
    await act(() => vi.advanceTimersByTimeAsync(delayMs - tickMs));
    expect(screen.getByRole("button", { name: posting.title })).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(tickMs));
    expect(screen.queryByText("Loading jobs…")).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it("Given a slow tracker request, When it finishes just after loading appears, Then loading stays visible for 400 ms", async () => {
  vi.useFakeTimers();
  try {
    let finish!: (response: Response) => void;
    vi.stubGlobal(
      "fetch",
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    setup();
    const loader = () => screen.queryByText("Loading jobs…");
    await act(() => vi.advanceTimersByTimeAsync(delayMs - tickMs));
    expect(loader()).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(tickMs));
    expect(loader()).toBeVisible();
    finish(Response.json([posting]));
    await act(() => vi.advanceTimersByTimeAsync(minimumMs - tickMs));
    expect(loader()).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(tickMs));
    expect(loader()).toBeNull();
    expect(screen.getByRole("button", { name: posting.title })).toBeVisible();
  } finally {
    vi.useRealTimers();
  }
});

it("Given a provider redirect, When I expand the result, Then View posting and Save job use the employer URL", async () => {
  const result = {
    title: posting.title,
    company: posting.company,
    description: posting.description,
    url: "https://freehire.me/go/job",
    source: "FreeHire",
  };
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json([result]))
    .mockResolvedValueOnce(Response.json({ url: posting.url }))
    .mockResolvedValueOnce(Response.json(posting));
  vi.stubGlobal("fetch", request);
  const user = setup();
  await user.click(screen.getByRole("button", { name: "Discover" }));
  await user.type(screen.getByLabelText("Keywords"), "developer");
  await user.click(screen.getByRole("button", { name: "Search" }));
  await user.click(await screen.findByText(posting.title));
  expect(await screen.findByRole("link", { name: /View posting/ })).toHaveAttribute(
    "href",
    posting.url,
  );
  await user.click(screen.getByRole("button", { name: "Save job" }));
  const [, options] = request.mock.lastCall!;
  expect(JSON.parse(options.body)).toEqual({ ...result, url: posting.url });
});
