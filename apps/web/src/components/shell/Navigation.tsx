import {
  overviewPath,
  pages,
  profilePath,
  searchPath,
  settingsPath,
  trackerPath,
} from "../../routes";

export const navigationId = "navigation";
const icons: Record<(typeof pages)[number]["path"], string> = {
  [overviewPath]: "M3 3h7v7H3zM14 3h7v4h-7zM14 11h7v10h-7zM3 14h7v7H3z",
  [searchPath]: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 21 21",
  [trackerPath]: "M4 4v16M10 4v11M16 4v7M20 4v14",
  [profilePath]: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21a8 8 0 0 1 16 0",
  [settingsPath]: "M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6",
};

// A sidebar on wide screens. On narrow screens the same element is a popover opened from Menu.
export function Navigation({ current }: { current?: string }) {
  return (
    <nav id={navigationId} className="sidebar" aria-label="Main" popover="auto">
      {pages.map(({ path, title }) => (
        <a key={path} href={path} aria-current={path === current ? "page" : undefined}>
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path d={icons[path]} fill="none" stroke="currentColor" strokeWidth="1.8" />
          </svg>
          {title}
        </a>
      ))}
    </nav>
  );
}
