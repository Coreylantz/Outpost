// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, screen, cleanup } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { employerPage, jobsPath, manualEntryCode } from "@job-hunter/contracts";
import { renderShell } from "../../test/renderApp";

HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
const posting = {
  id: crypto.randomUUID(),
  title: "Developer",
  company: "Acme",
  description: "Develop tooling",
  url: "https://example.org/job",
  createdAt: new Date().toISOString(),
};
async function setup(path = "/tracker") {
  if (location.pathname === "/") history.replaceState(null, "", path);
  await renderShell();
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
  const user = await setup();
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
  const user = await setup();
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
  const user = await setup();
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
  const user = await setup();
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
  const user = await setup();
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
  const user = await setup();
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
  const user = await setup();
  await user.selectOptions(await screen.findByLabelText("Move Developer"), "Applied");
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.getByDisplayValue("Saved")).toBeTruthy();
});

it("Given a tracked job with a known employer, When I view my jobs, Then the company links to its profile", async () => {
  const employerId = crypto.randomUUID();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json([{ ...posting, employerId }])),
  );
  await setup();
  expect(await screen.findByRole("link", { name: "Acme" })).toHaveAttribute(
    "href",
    employerPage + employerId,
  );
});
it("Given a blocked posting, When I paste its text, Then I can edit the parsed details locally", async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json([]));
  vi.stubGlobal("fetch", request);
  const user = await setup();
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
  const user = await setup();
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
  const user = await setup();
  await user.click(screen.getByRole("button", { name: "Add job" }));
  await user.type(screen.getByLabelText("Job URL"), posting.url);
  await user.click(screen.getByRole("button", { name: "Save job" }));
  await user.type(await screen.findByLabelText("Title"), posting.title);
  await user.click(screen.getByRole("button", { name: "Paste text" }));
  await user.click(screen.getByRole("button", { name: "Back" }));
  expect(screen.getByDisplayValue(posting.title)).toBeTruthy();
});

const delayMs = 300;
const minimumMs = 400;
const tickMs = 1;

it("Given a fast tracker request, When jobs arrive before the delay, Then the loader never appears", async () => {
  vi.useFakeTimers();
  try {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json([posting])));
    await setup();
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
    await setup();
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

it("Given a tracker address with a search and Board view, When it opens, Then both are restored", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json([posting])),
  );
  history.replaceState(null, "", "/tracker?q=acme&view=board");
  await setup();
  expect(await screen.findByRole("searchbox", { name: "Search jobs" })).toHaveValue("acme");
  expect(screen.getByRole("button", { name: "Board" })).toHaveAttribute("aria-pressed", "true");
});

it("Given the tracker, When I search and choose Board, Then the address keeps both", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json([posting])),
  );
  const user = await setup();
  await user.type(await screen.findByRole("searchbox", { name: "Search jobs" }), "acme");
  await user.click(screen.getByRole("button", { name: "Board" }));
  const params = new URLSearchParams(location.search);
  expect(params.get("q")).toBe("acme");
  expect(params.get("view")).toBe("board");
});
