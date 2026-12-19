/// <reference types="vite/client" />
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { createAppRouter } from "./router";
import "./styles/global.css";

createRoot(document.querySelector("#root")!).render(
  <QueryClientProvider client={new QueryClient()}>
    <RouterProvider router={createAppRouter()} />
  </QueryClientProvider>,
);
