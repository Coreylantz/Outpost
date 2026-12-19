import { createFileRoute } from "@tanstack/react-router";
import { TrackerPage } from "../components/tracker/TrackerPage";

type TrackerSearch = { q?: string; view?: "board" };

export const Route = createFileRoute("/tracker")({
  component: TrackerPage,
  // List is the default view, so only Board appears in the address.
  validateSearch: (search: Record<string, unknown>): TrackerSearch => ({
    q: typeof search.q === "string" && search.q ? search.q : undefined,
    view: search.view === "board" ? "board" : undefined,
  }),
});
