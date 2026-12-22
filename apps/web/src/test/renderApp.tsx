import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { vi } from "vitest";
import type { Opportunity, Preferences, Run } from "@job-hunter/contracts";
import { RouterProvider } from "@tanstack/react-router";
import { createAppRouter } from "../router";

// Loads the route before rendering, so the page is there on the first render.
export async function renderShell() {
  // jsdom has no scrolling. Playwright checks scroll restoration.
  vi.stubGlobal("scrollTo", vi.fn());
  const router = createAppRouter();
  await router.load();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

type Handler = Response | object | null | ((body: unknown) => Response | object | null);
// Keys look like "GET /api/jobs". Unknown routes answer 404, like the real API.
export async function renderApp(path: string, routes: Record<string, Handler>) {
  history.replaceState(null, "", path);
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const handler = routes[(init?.method ?? "GET") + " " + String(input)];
    if (handler === undefined) return new Response(null, { status: 404 });
    const value =
      typeof handler === "function"
        ? handler(init?.body ? JSON.parse(String(init.body)) : undefined)
        : handler;
    return value instanceof Response ? value : Response.json(value);
  });
  vi.stubGlobal("fetch", fetcher);
  await renderShell();
  return { user: userEvent.setup(), fetcher };
}

export const profile: Preferences = {
  roles: ["Frontend developer"],
  seniority: ["Senior"],
  locations: ["Toronto"],
  remoteCanada: true,
  workModes: [],
  keywords: ["React"],
  requiredKeywords: [],
  excludedKeywords: ["Unpaid"],
  schedule: "daily",
};

export function match(overrides: Partial<Opportunity> = {}): Opportunity {
  return {
    id: crypto.randomUUID(),
    title: "Senior Frontend Engineer",
    company: "Studio",
    description: "Build tools for developers",
    source: "FreeHire",
    facts: { location: "Toronto, Canada", workMode: "Hybrid" },
    url: null,
    review: "unread",
    availability: "unknown",
    evidence: null,
    checkedAt: null,
    jobId: null,
    employerId: null,
    employerPreference: "neutral",
    sources: ["FreeHire"],
    firstSeen: "2026-12-17T13:00:00.000Z",
    qualifiedAt: "2026-12-17T13:00:00.000Z",
    matchedKeywords: ["React"],
    matchedPreferences: ["locations"],
    ...overrides,
  };
}

const noCounts = { fetched: 0, new: 0, known: 0, excluded: 0, unresolved: 0, closed: 0 };
export function searchRun(overrides: Partial<Run> = {}): Run {
  return {
    id: crypto.randomUUID(),
    trigger: "scheduled",
    finishedAt: "2026-12-18T13:00:00.000Z",
    status: "completed",
    counts: { ...noCounts, fetched: 12, new: 2, known: 9, excluded: 1 },
    ...overrides,
  };
}
