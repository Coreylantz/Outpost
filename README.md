# Job Hunter

A local job search PWA. Save a posting from its public URL, then open the saved role summary even if the original disappears. Job Hunter can import details from supported public postings. For blocked pages, use **Add job → Paste text**. Enter the title, company and description on separate lines, review the fields and supply the original link.

Open a job title to edit its stage, resume version label, notes and follow-up date. Due follow-ups appear on the local calendar day. Each stage change records the current resume label. Resume file uploads are planned separately.

Search by title or company and switch between List and Board. Drag a card to a stage or use its stage menu by keyboard or touch. Undo reverses the last move and keeps both changes in the history. The board has labelled pan, zoom, fit and reset controls.

The app has no authentication. Keep it on loopback. The offline shell lets you retry a connection. Saved jobs require the local API.

[Agent guide](AGENTS.md) · [Decisions](docs/decisions.md) · [Backlog](docs/features/README.md) · [Ideas](docs/ideas.md) · [Evaluations](docs/evals.md)

## Search integrations

Enable FreeHire in **Settings → Integrations**. Only free Canadian discovery is available. Direct controls public imports and employer checks. JSearch is disabled even if a key exists.

The app opens on an **Overview** of new matches, applications and the last search. Set the roles, locations, pay and excluded companies you want on **Profile**. **Search** lists new matches, runs the saved search early and holds keywords and the schedule. The [discovery backend](docs/discovery.md) also works without the browser. Keep PostgreSQL and `pnpm dev:api` running.

### Local API

Save the full profile with `PUT /api/discovery/preferences`. Read it with `GET` before changing it.

```json
{
  "roles": ["frontend"],
  "seniority": ["senior"],
  "locations": ["Toronto"],
  "remoteCanada": true,
  "keywords": ["React", "TypeScript"],
  "schedule": "twice"
}
```

Preferred keywords raise a match’s rank. Use `requiredKeywords` or `excludedKeywords` for hard filters. Optional `workModes` and `minimumAnnualCad` filter known values. To rank by a criterion without requiring it, add a `preferred` object with any of `roles`, `seniority`, `locations`, `workModes` or `minimumAnnualCad`. FreeHire receives the requested roles, seniority and preferred keywords. Company exclusions stay local.

- `daily` runs at 8 am Toronto time. `twice` adds 4 pm. `paused` stops automatic runs. The API catches up the latest missed slot on restart.
- [Run history](http://127.0.0.1:3001/api/discovery/runs) shows the last 50 attempts. POST an empty request to the same address to run early. Each run reads up to three pages of 20.
- [Unread opportunities](http://127.0.0.1:3001/api/opportunities) remain available across runs. [All records](http://127.0.0.1:3001/api/opportunities?all=true) include tracked, dismissed and filtered roles.
- Send JSON to `POST /api/discovery/imports` with `url` or `text` or both. Put title, company and description on separate lines. Blocked sites may require pasted text.
- Send `{"review":"reviewed"}`, `{"review":"dismissed"}` or `{"review":"saved"}` to `PATCH /api/opportunities/:id`. Saving creates one tracker entry. `{"review":"unread"}` undoes any other decision.
- Send `{}` to `POST /api/opportunities/:id/verify`. Only verified roles have a local link that rechecks the destination before opening it.

[Company exclusions](docs/features/JH-18-company-exclusions.md) apply to discovery. Existing records and deliberate imports remain available.

## Development

Use `GET /api/discover/exclusions` to list excluded companies. Send `PATCH /api/discover/exclusions` with `{"company":"Example Studio","excluded":true}` to exclude a company or `false` to restore it.

Use Node 26 (see .nvmrc), pnpm pinned in package.json, Git and an authenticated Codex CLI.

```sh
pnpm install --frozen-lockfile
pnpm hooks:install
pnpm lint
```

Hook setup is local to each clone. lint-staged formats supported files with Oxfmt and runs Oxlint on staged JS/TS. The pre-commit hook uses [Ponytail](https://github.com/starquant/ponytail-skill/tree/14a0d79548d4de8fc2de95c1b94bb0de63a739d3/skills/ponytail) for a read-only Codex review of staged source, styles, SQL and shell changes. The CLI receives the patch and skill, ignores user config and may send them to a hosted model, consuming tokens. Keep sensitive content out of patches. Review findings or CLI errors block the commit. Documentation alone skips model review.

commitlint checks Conventional Commits locally and on pull requests. On GitHub, pushes to main that pass lint trigger semantic-release. Use fix for patches, feat for minor changes and a breaking change marker for major changes. One tag and GitHub release cover the workspace. No npm publication.

## Local database

Docker Compose runs PostgreSQL 17 only. Keep the app and Drizzle tooling on the host. With Docker running, start the database from the project root.

```sh
cp -n .env.example .env
docker compose up -d --wait
pnpm db:migrate
```

Use the example credentials only for local development. Keep DATABASE_URL server-side. The database listens on 127.0.0.1:5432. Run `docker compose down` to stop it and keep the data in the named volume.

## Run locally

Run `pnpm dev:api` and `pnpm dev:web` in separate terminals. The root `.env` sets `API_HOST` and `API_PORT` for the backend and `APP_ORIGIN` for the browser. Use a loopback HTTP origin with an explicit port and no trailing slash. Restart both servers after changes. Set `API_PORT=3002` if another worktree uses port 3001. The web app proxies relative `/api` links to that backend. Open [Job tracker](http://127.0.0.1:5173). To try installation or offline behaviour, replace the web dev server with `pnpm build` followed by `pnpm --filter @job-hunter/web preview` and open [the built app](http://127.0.0.1:4173).

Optional `pnpm db:seed` inserts two real posting summaries from [Clio](https://www.clio.com/about/careers/job_posting-3-6783/) and [Atlassian](https://www.atlassian.com/company/careers/details/27184) into the Compose development database. Repeating it preserves existing rows. These are dated snapshots. Check availability on the employer site. To generate a migration after editing the schema, run `pnpm --filter @job-hunter/database exec drizzle-kit generate --dialect postgresql --schema ./schema.ts`, review the SQL and commit the migration.

## Verify changes

Create the isolated database once per local volume. Migrate it again whenever the schema changes. The following command reads the test connection from .env in a subshell.

```sh
docker compose exec -T db createdb -U job_hunter job_hunter_test
( . ./.env && DATABASE_URL="$TEST_DATABASE_URL" pnpm db:migrate )
pnpm exec playwright install chromium
```

Playwright starts its own API on port 3101 against the test database, so a dev API on 3001 can keep running. Stop any preview on port 4173 first. Tests use fictional data.

```sh
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm e2e
```

Run `pnpm format` to apply formatting. CI runs these checks on a clean PostgreSQL service. Dependabot checks packages and GitHub Actions weekly. Supplement axe checks with keyboard, zoom and VoiceOver testing.

- Track a mobile performance baseline on the dashboard. Target LCP ≤ 2.5 s, INP ≤ 200 ms and CLS ≤ 0.1. Use Lighthouse CI for lab regressions and measure interactions separately.
- Connect SonarQube when a server and coverage reports are available. Gate new code on maintainability, duplication and coverage.

### Inspect bundle and dependency sizes

- Run `pnpm size:bundle` and open `dist/bundle.html` for the web production bundle treemap. Switch to gzip in the report to compare estimated compressed module sizes. The API runs directly from source. [Rollup Plugin Visualizer](https://github.com/btd/rollup-plugin-visualizer)
- Run `pnpm size:modules` to inspect installed package sizes and dependency relationships for the workspace. The inspector listens on loopback and registry metadata lookups are disabled. [Node Modules Inspector](https://github.com/antfu/node-modules-inspector)

For the bytes a visitor downloads, run `pnpm build` and start the web preview. Open Chrome DevTools **Network** in a fresh private window before visiting the preview URL. Leave **Disable cache** unchecked so the service worker can reuse files from the initial page load. Wait for the offline downloads to finish, then sort by **Size** or filter by resource type. Use **Export HAR (sanitized)** to save a local capture or **Import HAR** to inspect an existing one. Keep captures out of Git. [Chrome DevTools Network reference](https://developer.chrome.com/docs/devtools/network/reference/)

The pnpm patch for `node-modules-tools@2.7.0` lets the inspector scan packages with `main: false`. Remove it when upgrading to a release with the fix.
