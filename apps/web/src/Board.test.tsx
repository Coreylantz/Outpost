// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { job } from "@job-hunter/contracts";
import { Board } from "./Board";

const saved = job.parse({
  id: crypto.randomUUID(),
  title: "Designer",
  company: "North",
  description: "Create",
  url: "https://example.org/jobs",
  createdAt: new Date().toISOString(),
});
afterEach(cleanup);
function setup() {
  const onMove = vi.fn();
  render(
    <Board jobs={[saved]} renderCard={(item) => <article>{item.title}</article>} onMove={onMove} />,
  );
  return onMove;
}

it("Given a saved card, When dropped on another stage, Then it requests the same move as the menu", () => {
  const onMove = setup();
  const card = within(screen.getByRole("region", { name: "Saved" })).getByRole("article");
  const dataTransfer = new Map<string, string>();
  fireEvent.dragStart(card, { dataTransfer: { setData: dataTransfer.set.bind(dataTransfer) } });
  fireEvent.drop(screen.getByRole("region", { name: "Applied" }), {
    dataTransfer: { getData: dataTransfer.get.bind(dataTransfer) },
  });
  expect(onMove).toHaveBeenCalledWith(saved, "Applied");
});

it("Given a zoomed board, When I reset, Then normal scale is restored", async () => {
  const user = userEvent.setup();
  setup();
  await user.click(screen.getByRole("button", { name: "Zoom in" }));
  expect(screen.queryByText("100%")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Reset" }));
  expect(screen.getByText("100%")).toBeTruthy();
});
