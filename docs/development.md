# Development

Follow [Getting started](../README.md#getting-started) to run the app. Keep the development servers on loopback because they have no sign-in.

Run `pnpm db:seed` to try Outpost with two fictional jobs. Running it again preserves your edits.

## Following an API request

Start in [apps/api/src](../apps/api/src). `server.ts` connects to PostgreSQL and starts the scheduler. `app.ts` registers the request safeguards, routes and error handler.

To follow `POST /api/jobs`, search for `jobs.` in your editor’s file picker.

1. [jobs.routes.ts](../apps/api/src/routes/jobs.routes.ts) maps the method and path to `controller.save`. Paths and input schemas live in [contracts](../packages/contracts/index.ts).
2. [jobs.controller.ts](../apps/api/src/controllers/jobs.controller.ts) validates the request and maps the result to an HTTP response.
3. [jobs.service.ts](../apps/api/src/services/jobs.service.ts) checks for a duplicate, handles a saved opportunity or imports a posting when permitted.
4. [jobs.repository.ts](../apps/api/src/repositories/jobs.repository.ts) uses Drizzle to save the job and link the opportunity in one transaction.

Keep standalone rules such as [matching](../apps/api/src/domain/jobMatching.ts) in `domain/`. Put external calls in `integrations/` and reusable technical helpers in `utils/`. Services coordinate operations across resources. A service can expose a simple repository read directly.

Database tests in `src/tests/*.db.test.ts` run serially against `outpost_test`. Isolated tests live beside the code they exercise. Run `pnpm test apps/api` for both.

## Testing

Create a separate test database and install Chromium once.

```sh
docker compose exec -T db createdb -U outpost outpost_test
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

## Dependency updates

Routine updates wait seven days. Dependabot can propose security fixes sooner, but pnpm still checks the release age. For an urgent fix, review the release and add only the exact package version to `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`. Remove the exception once the version is seven days old.

Dependabot npm patches and minor updates can merge after CI and dependency review pass. Review major versions and GitHub Actions updates manually. If a check fails because a release is too new, rerun it after the waiting period.

## Commits and releases

Use Conventional Commits. GitHub checks pull requests and pushes to `main`. Releases stay off unless `RELEASE_ENABLED` is set to `true`. When enabled, semantic-release determines the next version from commits that pass CI on `main`.
