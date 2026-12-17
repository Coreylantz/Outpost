# Job Hunter

A planned single-owner job search PWA. This repository currently contains project conventions, tickets and developer tooling. There is no runnable application yet.

[Agent guide](AGENTS.md) · [Decisions](docs/decisions.md) · [Backlog](docs/features/README.md) · [Ideas](docs/ideas.md) · [AI evaluations](docs/evals.md)

## Development

Use Node 26 (see .nvmrc), pnpm pinned in package.json, Git and an authenticated Codex CLI.

```sh
pnpm install --frozen-lockfile
pnpm hooks:install
pnpm lint
```

Hook setup is local to each clone. lint-staged formats supported files with Oxfmt and runs Oxlint on staged JS/TS. The pre-commit hook uses [Ponytail](https://github.com/starquant/ponytail-skill/tree/14a0d79548d4de8fc2de95c1b94bb0de63a739d3/skills/ponytail) for a read-only Codex review of staged source, styles, SQL and shell changes. The CLI receives the patch and skill, ignores user config and may send them to a hosted model, consuming tokens. Keep sensitive content out of patches. Review findings or CLI errors block the commit. Documentation alone skips model review.

commitlint checks Conventional Commits locally and on pull requests. On GitHub, pushes to main that pass lint trigger semantic-release. Use fix for patches, feat for minor changes and a breaking change marker for major changes. One tag and GitHub release cover the workspace. No npm publication. Add test jobs before shipping application code.

## Local database

Docker Compose runs PostgreSQL 17 only. Keep the app and Drizzle tooling on the host. With Docker running, start the database from the project root.

```sh
cp -n .env.example .env
docker compose up -d --wait
```

Use the example credentials only for local development. Keep DATABASE_URL server-side. The database listens on 127.0.0.1:5432. Run `docker compose down` to stop it and keep the data in the named volume.

## Developer workflow

- Use pnpm format to apply formatting. Run pnpm format:check and pnpm lint to reproduce CI checks. Dependabot is configured for weekly package and GitHub Actions updates.
- With the first database change, commit generated SQL migrations, test them against an empty PostgreSQL database and add a repeatable fictional seed dataset. Use a separate disposable test database.
- With the first app slice, require strict type checks, Vitest integration tests and Playwright with axe in CI. Check keyboard operation and VoiceOver manually.
- Track a mobile performance baseline on the dashboard. Target LCP ≤ 2.5 s, INP ≤ 200 ms and CLS ≤ 0.1. Use Lighthouse CI for lab regressions and measure interactions separately.
- Connect SonarQube when a server and coverage reports are available. Gate new code on maintainability, duplication and coverage.
