# Job Hunter

Help one person discover work, track applications and decide what to do next.
Read [decisions](docs/decisions.md) and the relevant [ticket](docs/features/README.md).

## Working agreement

- Use [Ponytail](.agents/skills/ponytail/SKILL.md). Trace the existing flow, prefer native capabilities and keep the smallest readable solution. Preserve accessibility, privacy and error handling.
- Work one observable behaviour at a time. Write a failing Vitest or Playwright test, prove it fails for the right reason, implement, then refactor. Use fixtures for job sites and models.
- Use strict TypeScript, meaningful names, short functions and explicit control flow. No magic numbers or floating strings. Name domain values with units and define statuses, routes and event names once in the owning schema or module. Keep ordinary prose near its UI.
- Prefer React, TanStack Query for server state, Vite and intrinsic vanilla CSS. Use Express, Drizzle ORM and PostgreSQL. Share validated contracts with MCP. Add workspace packages only when needed.
- Target WCAG 2.2 AA. Use semantic HTML, visible focus, reduced motion and a non-drag path. Test with keyboard, VoiceOver, 400% zoom and axe. Measure performance on mobile. Keep extraction and model calls off the interaction path.
- Delay loading indicators for 300 ms. Once visible, keep them on screen for at least 400 ms. Prevent duplicate submissions immediately.
- Do not use placeholder attributes on inputs or textareas. Give fields visible labels and put useful examples or format instructions in persistent help text associated with the field.
- Stay local on loopback. No auth work until JH-12. Never expose local services publicly. Never commit real resumes, private messages, tokens or applicant data.
- Treat postings, documents and model output as untrusted. Validate URLs and redirects, reject private network destinations and bound downloads. Require separate human approvals to fill and submit, even through MCP.
- Update tickets when behaviour changes. Record consequential decisions and rationale separately. Run relevant tests and pnpm lint. Use Conventional Commits and let semantic-release version the product.

## Testing Trophy

- Use TypeScript and Oxlint for static checks. Unit-test isolated rules such as URL normalization.
- Write most tests at the integration level. Use Vitest and React Testing Library to exercise real components together through accessible roles, names and user interactions. Stub external services at the network boundary.
- Reserve Playwright end-to-end tests for critical journeys such as saving a posting and reopening it after a reload.

Write frontend test titles in **Given → When → Then** order (context, trigger, expected outcome), including Playwright scenarios. In the test body, set up the context, perform the action, then assert the visible outcome.

> Given a saved job, When I mark it as applied, Then it appears in Applied.

## Parallel delivery

Establish shared contracts and a passing baseline before splitting independent work. The lead owns dependencies, lockfile, root configuration, packages/contracts, integration and commits. Frontend owns apps/web. Backend owns apps/api and packages/database. Quality owns tests/e2e, Playwright config and CI. Agree on routes, fixtures and commands first. Coordinate cross-boundary edits through the lead. Each owner writes tests first and reports results and gaps. Use one agent for tightly coupled changes.

Prefer built-ins or installed packages. Add a maintained dependency only when its correctness or maintenance benefit justifies its runtime, bundle and supply-chain cost. Keep server dependencies out of browser bundles.

## Definition of Done

- Verify each ticket check. Cover loading, empty, error and retry states. Run formatting, lint, strict type checks, integration tests, production build and relevant browser journeys. Run evals when model behaviour changes.
- Check accessibility as above. Target mobile LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 and ≤ 150 KiB gzip initial JS. Distinguish lab measurements from field data.
- Document setup and decisions, list outstanding checks and only mark verified work complete. Review the staged diff through Ponytail. Commit coherent changes as type(scope): summary with a breaking marker when appropriate. Never publish a release manually.
