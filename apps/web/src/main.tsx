/// <reference types="vite/client" />
import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { createAppRouter } from "./router";
import "./styles/global.css";

const Devtools = import.meta.env.DEV ? lazy(() => import("./Devtools")) : null;
const queryClient = new QueryClient();
const router = createAppRouter();

createRoot(document.querySelector("#root")!).render(
  <QueryClientProvider client={queryClient}>
    <RouterProvider router={router} />
    {Devtools && (
      <Suspense>
        <Devtools queryClient={queryClient} router={router} />
      </Suspense>
    )}
  </QueryClientProvider>,
);
