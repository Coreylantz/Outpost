# Employer service V1 · In review

I want to see who is hiring, prioritize employers I like and avoid employers or broad industries I exclude.

## Agent handoff

Implement JH-23 through JH-26 in order. Follow [AGENTS.md](../AGENTS.md), the [decision log](decisions.md) and each ticket below. Start by checking [integration capabilities](integrations.md) against available structured provider fields and fixtures. Record which fields have reliable identity evidence, source links and usable logos. The existing job mapping supplies a company name alone for employer identity. Report gaps and continue independent work. Never invent missing provider support.

1. [JH-23 · Link employers and industries](features/JH-23-employers.md)
2. [JH-24 · Enrich employer profiles](features/JH-24-employer-enrichment.md)
3. [JH-25 · Set employer and industry preferences](features/JH-25-employer-preferences.md)
4. [JH-26 · Review employers in discovery](features/JH-26-employer-discovery.md)

```mermaid
flowchart LR
    D[Discovery] -->|Search jobs| P[Enabled free providers]
    D -->|Resolve locally and check preferences| E[Employer service]
    E -->|Enrich on request| P
    E --> A[(Employers)]
    A <-->|Employer industries| I[(Industries)]
    D --> O[(Opportunities)]
    O -->|Optional employer ID| A
    O -->|Optional job ID| J[(Tracked jobs)]
```

## Provider capabilities · 2026-12-18

Checked against the [FreeHire OpenAPI schema](https://freehire.me/openapi.yaml) and one live OpenTable record. JSearch cannot be enabled.

| Evidence                                    | Where FreeHire supplies it                    | Use                                                    |
| ------------------------------------------- | --------------------------------------------- | ------------------------------------------------------ |
| Company name and `company_slug`             | Every search result                           | Local resolution and the provider record to enrich     |
| `via_recruiter`                             | Search results, only when the posting says so | Leave the role unresolved. Absence proves nothing.     |
| Website, tagline, industries, company types | Company lookup by slug                        | Profile values sourced to that lookup                  |
| Logo                                        | Job lookup only, through `logo.freehire.me`   | One bounded WebP, PNG, JPEG or GIF cached per employer |

Employers do not depend on FreeHire. Each provider’s own employer ID is stored as an alias such as `FreeHire:opentable`, so another provider can name the same employer differently. A provider adapter maps its records to neutral facts: website, overview, types, industries and a suggested logo. The employer service validates and stores them with their source. Adding a provider means adding one adapter. Search results carry no website or logo, so the FreeHire adapter makes a company lookup and a job lookup. FreeHire industries are already a flat list, for example `software-development` and `defense`. Its company website is the provider's record, not proof of ownership. Manually saved roles have no provider slug, so they cannot be enriched until a search finds the same employer.

Keep the service inside the Node API. Share validated contracts with the web app and MCP. Use three new tables and the existing opportunity-to-job link. Keep industries broad and flat. A Defence exclusion applies to known classifications. It cannot establish whether a software firm has defence contracts. Leave unknowns visible for personal research.

Run `pnpm db:migrate` after pulling. On its next start the API links existing roles to employers and turns name exclusions for known employers into employer exclusions.

Use fixtures and prove each test fails for the intended reason before implementing. Run the repository checks in AGENTS.md, including migration and browser coverage where relevant. Update tickets with verified results and outstanding checks. Record consequential decisions separately. No website crawling, AI, scheduled enrichment or new infrastructure.
