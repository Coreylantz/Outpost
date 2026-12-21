# JH-28 · Review app sizes · In review

I can see which build files and installed packages contribute the most to each app's size.

- [x] `pnpm size:report` builds the web app and writes a standalone report to `dist/size-report.html`.
- [x] The report ranks build files by raw size and shows gzip estimates.
- [x] The installed dependency charts count each package location once per app and include transitive, development and optional packages.
- [x] The API reports its installed dependencies and indicates that it has no build output.
