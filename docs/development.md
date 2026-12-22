# Development

Follow [Getting started](../README.md#getting-started) to run the app. Keep the development servers on loopback because they have no sign-in.

Run `pnpm db:seed` to try Outpost with two fictional jobs. Running it again preserves your edits.

## Testing

Create a separate test database and install Chromium once.

```sh
docker compose exec -T db createdb -U job_hunter job_hunter_test
pnpm exec playwright install chromium
```

Apply migrations before the first test run and after schema changes.

```sh
( . ./.env && DATABASE_URL="$TEST_DATABASE_URL" pnpm db:migrate )
```

Run the test suite, then build the app for the browser tests.

```sh
pnpm test
pnpm build
pnpm e2e
```

## Code quality

Run `pnpm format:check`, `pnpm lint` and `pnpm typecheck` before pushing. Check keyboard navigation, VoiceOver and zoom when changing the interface.

Optional Git hooks (`pnpm hooks:install`) can send staged code to a hosted Codex model for review. Keep sensitive data out of commits.

## Commits and releases

Use Conventional Commits. GitHub checks pull requests and pushes to `main`. Releases stay off unless `RELEASE_ENABLED` is set to `true`. When enabled, semantic-release determines the next version from commits that pass CI on `main`.
