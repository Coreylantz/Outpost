# Development

Follow [Getting started](../README.md#getting-started) to run the app. Keep the development servers on loopback because they have no sign-in.

Run `pnpm db:seed` to try Outpost with two fictional jobs. Running it again preserves your edits.

## Upgrade an existing database

These steps apply to the original Docker Compose setup. Run them against the same Compose project and volume that hold your data. If you moved the checkout, pass the original project name to Docker Compose. Stop the API, any discovery workers, and test runners before starting. Keep the database container running and close other database connections.

Back up the cluster first. The dump can contain private application data and role credentials. Store it outside the repository with restricted permissions.

```sh
( umask 077 && set -C && docker compose exec -T db pg_dumpall -U job_hunter > ../job-hunter-backup.sql )
```

After the backup succeeds, rename the databases and login in place. The original Compose setup uses a SCRAM password, which survives the role rename. PostgreSQL requires a different login to rename the old role, so the script creates a temporary maintenance role over the container's Unix socket and removes it at the end. The test database is renamed if it exists.

```sh
docker compose exec -T db psql -X -v ON_ERROR_STOP=1 -U job_hunter -d postgres <<'SQL'
CREATE ROLE outpost_rename_admin LOGIN SUPERUSER;
\connect postgres outpost_rename_admin
BEGIN;
ALTER DATABASE job_hunter RENAME TO outpost;
SELECT 'ALTER DATABASE job_hunter_test RENAME TO outpost_test'
WHERE EXISTS (SELECT FROM pg_database WHERE datname = 'job_hunter_test')
\gexec
ALTER ROLE job_hunter RENAME TO outpost;
COMMIT;
\connect postgres outpost
DROP ROLE outpost_rename_admin;
SQL
```

If a rename fails, the transaction rolls back. Resolve the reported error, then drop the temporary role as `job_hunter` from the `postgres` database before retrying. If the rename committed and only cleanup failed, drop it as `outpost`.

In your existing `.env`, set the user in both connection URLs to `outpost`. Set the database names to `outpost` and `outpost_test`, respectively. Keep your existing password and connection settings. Recreate the service with `docker compose up -d --wait`, run `pnpm db:migrate`, and open the tracker to check that your existing records are present.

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
