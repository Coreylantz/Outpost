/// <reference types="vite/client" />
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Shell } from "./components/shell/Shell";
import "./styles/global.css";

createRoot(document.querySelector("#root")!).render(
  <QueryClientProvider client={new QueryClient()}>
    <Shell />
  </QueryClientProvider>,
);
