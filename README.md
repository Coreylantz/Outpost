# Job Hunter

A local job search PWA. Save a posting from its public URL, then open the saved role summary even if the original disappears. Pages with JobPosting JSON-LD can import automatically. The importer also checks safe redirects and marked HTML descriptions. For blocked pages, use **Add job → Paste text**. Enter the title, company and description on separate lines, review the fields and supply the original link.

Open a job title to edit its stage, resume version label, notes and follow-up date. Due follow-ups appear on the local calendar day. Each stage change records the current resume label. Resume file uploads are planned separately.

Search by title or company and switch between List and Board. Drag a card to a stage or use its stage menu by keyboard or touch. Undo reverses the last move and keeps both changes in the history. The board has labelled pan, zoom, fit and reset controls.

The app has no authentication. Keep it on loopback. The offline shell lets you retry a connection. Saved jobs require the local API.

[Agent guide](AGENTS.md) · [Decisions](docs/decisions.md) · [Backlog](docs/features/README.md) · [Ideas](docs/ideas.md) · [AI evaluations](docs/evals.md)

## Search integrations

Open **Settings → Integrations** to control direct page downloads, FreeHire and JSearch independently. Direct import starts on. Search providers start off. Enable FreeHire, open **Discover**, and search for `Clio software developer in Toronto`. Expand a result to review it before saving. Search uses Canada as the country filter. The server tries FreeHire first and uses enabled, configured JSearch only if FreeHire is off, fails or returns no results.

JSearch is optional. Set `JSEARCH_API_KEY` in the server's ignored .env file with an OpenWeb Ninja key, restart the API and enable JSearch under Settings → Integrations. Queries can spend provider credits. See the [integration plan, security controls and live checks](docs/integrations.md).

## Development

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

Run `pnpm dev:api` and `pnpm dev:web` in separate terminals. Open [Job tracker](http://127.0.0.1:5173). To try installation or offline behaviour, replace the web dev server with `pnpm build` followed by `pnpm --filter @job-hunter/web preview` and open [the built app](http://127.0.0.1:4173).

Optional `pnpm db:seed` inserts two real posting summaries from [Clio](https://www.clio.com/about/careers/job_posting-3-6783/) and [Atlassian](https://www.atlassian.com/company/careers/details/27184) into the Compose development database. Repeating it preserves existing rows. These are dated snapshots. Check availability on the employer site. To generate a migration after editing the schema, run `pnpm --filter @job-hunter/database exec drizzle-kit generate --dialect postgresql --schema ./schema.ts`, review the SQL and commit the migration.

## Verify changes

Create the isolated database once per local volume. Migrate it again whenever the schema changes. The following command reads the test connection from .env in a subshell.

```sh
docker compose exec -T db createdb -U job_hunter job_hunter_test
( . ./.env && DATABASE_URL="$TEST_DATABASE_URL" pnpm db:migrate )
pnpm exec playwright install chromium
```

Stop local servers on ports 3001 and 4173 before Playwright starts its own. Tests use fictional data.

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
