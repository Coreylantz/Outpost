import { Link, type LinkProps } from "@tanstack/react-router";

export const navigationId = "navigation";
const pages: { to: LinkProps["to"]; title: string; icon: string }[] = [
  { to: "/", title: "Overview", icon: "M3 3h7v7H3zM14 3h7v4h-7zM14 11h7v10h-7zM3 14h7v7H3z" },
  {
    to: "/search",
    title: "Search",
    icon: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 21 21",
  },
  { to: "/tracker", title: "Job tracker", icon: "M4 4v16M10 4v11M16 4v7M20 4v14" },
  {
    to: "/profile",
    title: "Profile",
    icon: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21a8 8 0 0 1 16 0",
  },
  { to: "/settings", title: "Settings", icon: "M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6" },
];

// A sidebar on wide screens. On narrow screens the same element is a popover opened from Menu,
// closed again once I choose a page. The router marks the current page with aria-current.
export function Navigation() {
  return (
    <nav
      id={navigationId}
      className="sidebar"
      aria-label="Main"
      popover="auto"
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest("a"))
          event.currentTarget.hidePopover?.();
      }}
    >
      {pages.map(({ to, title, icon }) => (
        <Link key={to} to={to} activeOptions={{ includeSearch: false }}>
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path d={icon} fill="none" stroke="currentColor" strokeWidth="1.8" />
          </svg>
          {title}
        </Link>
      ))}
    </nav>
  );
}
