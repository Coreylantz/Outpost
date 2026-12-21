import { TanStackDevtools } from "@tanstack/react-devtools";
import { ReactQueryDevtoolsPanel } from "@tanstack/react-query-devtools";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import type { QueryClient } from "@tanstack/react-query";
import type { AppRouter } from "./router";

// Loaded only by the dev server, so none of this reaches the production bundle.
export default function Devtools({
  queryClient,
  router,
}: {
  queryClient: QueryClient;
  router: AppRouter;
}) {
  return (
    <TanStackDevtools
      plugins={[
        { name: "TanStack Query", render: <ReactQueryDevtoolsPanel client={queryClient} /> },
        { name: "TanStack Router", render: <TanStackRouterDevtoolsPanel router={router} /> },
      ]}
    />
  );
}
