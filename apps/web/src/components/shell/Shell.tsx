import { useEffect } from "react";
import { employerPage } from "@job-hunter/contracts";
import { pages, profilePath, searchPath, settingsPath, trackerPath } from "../../routes";
import { EmployerPage } from "../employers/Employer";
import { Overview } from "../overview/Overview";
import { Profile } from "../profile/Profile";
import { Search } from "../search/Search";
import { Settings } from "../settings/Settings";
import { TrackerPage } from "../tracker/TrackerPage";
import { Navigation, navigationId } from "./Navigation";
import { useTheme } from "./useTheme";

export function Shell() {
  const employerId = location.pathname.startsWith(employerPage)
    ? location.pathname.slice(employerPage.length)
    : undefined;
  const page = pages.find(({ path }) => path === location.pathname);
  useEffect(() => {
    if (!employerId) document.title = (page?.title ?? "Page not found") + " · Job Hunter";
  }, [page, employerId]);
  const { dark, toggle } = useTheme();
  return (
    <div className="workspace">
      <a className="skip" href="#main">
        Skip to main content
      </a>
      <header>
        <div className="wrap row">
          <a className="brand" href="/" aria-label="Job Hunter home">
            <img src="/icon.svg" alt="" width="35" height="35" />
            Job Hunter
          </a>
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
        <Navigation current={page?.path} />
        {employerId ? (
          <main id="main" tabIndex={-1} className="wrap settings employer">
            <EmployerPage id={employerId} />
          </main>
        ) : !page ? (
          <main id="main" tabIndex={-1} className="wrap settings">
            <h1>Page not found</h1>
            <p>
              <a href="/">Go to the overview</a>
            </p>
          </main>
        ) : page.path === searchPath ? (
          <main id="main" tabIndex={-1} className="wrap settings">
            <Search />
          </main>
        ) : page.path === profilePath ? (
          <main id="main" tabIndex={-1} className="wrap settings">
            <Profile />
          </main>
        ) : page.path === settingsPath ? (
          <main id="main" tabIndex={-1} className="wrap settings">
            <Settings />
          </main>
        ) : page.path === trackerPath ? (
          <main id="main" tabIndex={-1} className="wrap">
            <TrackerPage />
          </main>
        ) : (
          <main id="main" tabIndex={-1} className="wrap">
            <Overview />
          </main>
        )}
      </div>
    </div>
  );
}
