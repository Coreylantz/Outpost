// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, cleanup } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { jobsPath, manualEntryCode } from "@job-hunter/contracts";
import { App } from "./App";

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
  vi.unstubAllGlobals();
});
it("Given a saved job, When I open it, Then I see the original description and link", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json([posting])));
  const user = setup();
  await user.click(await screen.findByRole("button", { name: /Developer/ }));
  expect(screen.getByText(posting.description)).toBeTruthy();
  expect(screen.getByRole("link").getAttribute("href")).toBe(posting.url);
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
