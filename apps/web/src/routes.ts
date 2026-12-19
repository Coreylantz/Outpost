export const overviewPath = "/";
export const searchPath = "/search";
export const trackerPath = "/tracker";
export const profilePath = "/profile";
export const settingsPath = "/settings";
export const pages = [
  { path: overviewPath, title: "Overview" },
  { path: searchPath, title: "Search" },
  { path: trackerPath, title: "Job tracker" },
  { path: profilePath, title: "Profile" },
  { path: settingsPath, title: "Settings" },
] as const;
