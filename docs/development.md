# Development

Follow the [setup instructions](../README.md#setup) first. The development servers have no authentication. Keep them on loopback. To try the tracker with two fictional jobs, run `pnpm db:seed`. Running it again preserves your edits.

## Local services

PostgreSQL runs in Docker on 127.0.0.1:5432. Run `docker compose down` to stop it and keep the data. Keep `DATABASE_URL` server-side and use the example credentials only for local development.

The root `.env` sets `API_HOST`, `API_PORT` and `APP_ORIGIN`. Use a loopback HTTP origin with an explicit port and no trailing slash. Set `API_PORT=3002` if another worktree uses port 3001. Restart both servers after changes.

To try installation or offline behaviour, stop the web dev server, run `pnpm build` and then `pnpm --filter @job-hunter/web preview`. Open [the built app](http://127.0.0.1:4173).

To generate a migration after editing the schema, run `pnpm --filter @job-hunter/database exec drizzle-kit generate --dialect postgresql --schema ./schema.ts`, review the SQL and commit the migration.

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

## Commits and releases

Run `pnpm hooks:install` once per clone if you want the Git hooks. They format and lint staged changes and check Conventional Commits. For code changes, [Ponytail](https://github.com/starquant/ponytail-skill/tree/14a0d79548d4de8fc2de95c1b94bb0de63a739d3/skills/ponytail) review requires an authenticated Codex CLI. It can send the staged patch to a hosted model and consume tokens. Keep private data out of patches.

GitHub checks pushes to `main` and pull requests. Pull requests also run commitlint. Releases stay off until the repository variable `RELEASE_ENABLED` is set to `true`. After that, semantic-release evaluates each push to main that passes all checks. Use `fix` for patches, `feat` for minor changes and a breaking change marker for major changes. A release creates one tag and GitHub release for the workspace.

## Inspect bundle and dependency sizes

- Run `pnpm size:bundle` and open `dist/bundle.html` for the web production bundle treemap. Switch to gzip in the report to compare estimated compressed module sizes. The API runs directly from source. [Rollup Plugin Visualizer](https://github.com/btd/rollup-plugin-visualizer)
- Run `pnpm size:modules` to inspect installed package sizes and dependency relationships for the workspace. The inspector listens on loopback and registry metadata lookups are disabled. [Node Modules Inspector](https://github.com/antfu/node-modules-inspector)

The pnpm patch for `node-modules-tools@2.7.0` lets the inspector scan packages with `main: false`. Remove it when upgrading to a release with the fix.
