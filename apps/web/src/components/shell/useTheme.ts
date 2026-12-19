import { useEffect, useLayoutEffect, useState } from "react";

const systemTheme = window.matchMedia?.("(prefers-color-scheme: dark)");

export function useTheme() {
  const [dark, setDark] = useState(() =>
    localStorage.theme ? localStorage.theme === "dark" : Boolean(systemTheme?.matches),
  );
  useEffect(() => {
    function followSystem(event: MediaQueryListEvent) {
      if (!localStorage.theme) setDark(event.matches);
    }
    systemTheme?.addEventListener("change", followSystem);
    return () => systemTheme?.removeEventListener("change", followSystem);
  }, []);

  // index.html applies the same choice before the first paint; this keeps it current.
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    const meta = document.querySelector('meta[name="theme-color"]');
    const surface = document.querySelector(".workspace");
    if (meta && surface) meta.setAttribute("content", getComputedStyle(surface).backgroundColor);
  }, [dark]);

  function toggle() {
    localStorage.theme = dark ? "light" : "dark";
    setDark(!dark);
  }
  return { dark, toggle };
}
