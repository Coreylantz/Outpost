import { useLayoutEffect } from "react";
import { useRouter } from "@tanstack/react-router";

const appName = "Outpost";

// Each page's h1 names it. After moving to another page, focus the heading so
// screen readers announce the new page and keyboard users start from the top.
export function usePageFocus() {
  const router = useRouter();
  useLayoutEffect(
    () =>
      router.subscribe("onRendered", ({ fromLocation, toLocation, pathChanged }) => {
        const heading = document.querySelector<HTMLElement>("main h1");
        if (!heading) return;
        document.title =
          toLocation.pathname === "/tracker" ? appName : heading.textContent + " · " + appName;
        // A fresh load has no earlier page, so focus stays at the start for the skip link.
        if (!fromLocation || !pathChanged) return;
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }),
    [router],
  );
}
