import { Link, Outlet, useMatches } from "@tanstack/react-router";
import { Navigation, navigationId } from "./Navigation";
import { usePageFocus } from "./usePageFocus";
import { useTheme } from "./useTheme";

const currentPage = -1; // The deepest match is the page on screen.

export function Shell() {
  const { dark, toggle } = useTheme();
  const mainClass = useMatches({
    select: (matches) => matches.at(currentPage)?.staticData.mainClass,
  });
  usePageFocus();
  return (
    <div className="workspace">
      <a className="skip" href="#main">
        Skip to main content
      </a>
      <header>
        <div className="wrap row">
          <Link className="brand" to="/" aria-label="Job Hunter home">
            <img src="/icon.svg" alt="" width="35" height="35" />
            Job Hunter
          </Link>
          <button className="icon" aria-label="Dark mode" aria-pressed={dark} onClick={toggle}>
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
            >
              {dark ? (
                <>
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 1v4m0 14v4M1 12h4m14 0h4M4 4l3 3m10 10 3 3M4 20l3-3M17 7l3-3" />
                </>
              ) : (
                <path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z" />
              )}
            </svg>
          </button>
          <button className="menu-trigger" popoverTarget={navigationId}>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M1 4h16M1 9h16M1 14h16" stroke="currentColor" strokeWidth="1.6" />
            </svg>
            Menu
          </button>
        </div>
      </header>
      <div className="layout">
        <Navigation />
        <main id="main" tabIndex={-1} className={mainClass ? "wrap " + mainClass : "wrap"}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
