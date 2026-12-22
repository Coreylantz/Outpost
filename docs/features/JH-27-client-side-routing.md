# JH-27 · Move between pages instantly · In progress

I can move between pages without a reload, keeping loaded data and my place on each page.

- [x] Every page keeps its address. Direct visits, reloads, new tabs and back and forward work as before, and unknown addresses show Page not found.
- [x] Changing page shows already loaded data at once. Back and forward return me to where I was. New pages open at the top.
- [ ] Screen readers announce the new page, and focus starts at its heading.
- [x] The Job tracker's search and List or Board view survive reload and back.

Routing follows [D36](../decisions.md#d36). Each file in `apps/web/src/routes` maps an address to a page component, and the TanStack Router Vite plugin generates `routeTree.gen.ts` and loads each page on first visit. The tracker keeps its search as `q` and Board as `view=board`; typing replaces the history entry, so Back leaves the tracker. After each page change the heading is focused and names the tab. The tracker tab uses the Outpost name. Employer pages show an Employer heading until the name loads.

Verified with Vitest and React Testing Library, Playwright journeys at desktop and phone widths with the existing axe checks, and by hand in Chromium. Initial JS for the overview is about 135 KiB gzip in a lab build, up from 113 KiB. Outstanding: VoiceOver, 400% zoom and mobile performance in the field.
