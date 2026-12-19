import { createFileRoute } from "@tanstack/react-router";
import { Search } from "../components/search/Search";

export const Route = createFileRoute("/search")({
  component: Search,
  staticData: { mainClass: "settings" },
});
