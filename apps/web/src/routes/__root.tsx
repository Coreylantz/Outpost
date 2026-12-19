import { createRootRoute } from "@tanstack/react-router";
import { NotFound } from "../components/shell/NotFound";
import { Shell } from "../components/shell/Shell";

export const Route = createRootRoute({ component: Shell, notFoundComponent: NotFound });
