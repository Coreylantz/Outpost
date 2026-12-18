# Decision log

These choices guide the [discovery plan](discovery.md). The [feature tickets](features/README.md) show what works today. Keep older decisions for context when a choice changes.

## Discovery and tracking

| ID  | Decision                                                              | Why                                                                                                                                           |
| --- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| D23 | Discovery uses free sources only. Supersedes D20 and D22.             | Running a search automatically or on demand must never create a bill.                                                                         |
| D24 | Scheduled and manual searches use the same saved preferences.         | I can check for jobs early without retyping keywords or changing tomorrow’s search.                                                           |
| D25 | Keep company exclusions private and apply them to discovery only.     | I can avoid an employer without sharing my exclusion list, losing history or blocking intentional imports.                                    |
| D26 | One opportunity can have several sources and an optional application. | A new listing of the same role should respect my decision. A closed listing doesn’t mean my application was rejected.                         |
| D27 | Separate local review from permission to open a link. Clarifies D23.  | I can assess a credible match while verification is uncertain. Only a verified, active employer or approved hiring platform posting may open. |
| D28 | Validate saved searches before scheduling them.                       | A repeated search should explain empty results, respect exclusions and surface no duplicates. A resume and AI are optional.                   |
| D29 | Check individual destinations when requested.                         | Avoid contacting every employer on every run. A matching active listing and a reachable destination without redirects are both required.      |

| D30 | Identify an employer from a sourced domain, then a provider’s own ID, then a name that fits exactly one employer. Otherwise leave the role unresolved. | Domains from profiles and structured posting data are evidence, not proof of ownership, and posting URLs prove nothing. Conflicting domains or IDs mean different employers, ambiguity stays unresolved, and a new employer starts neutral, so one employer’s choices never reach another through a shared name. |

| D31 | Keep FreeHire’s flat industry list instead of a local taxonomy. | It already separates Software development from Defense. A second taxonomy would need upkeep and could misclassify. |
| D32 | Cache one logo in PostgreSQL and serve it from the API. | Viewing a profile never contacts a third party, and no file storage or new service is needed. |

| D33 | Keep employers independent of any provider. Supersedes the FreeHire-only details in D30 and D32. | Providers name the same employer differently and may be replaced. Each keeps its own ID as an alias, values cite their source, and logos from any source pass the guarded downloader. |

D26–D33 were recorded on 2026-12-18.

## Earlier decisions

| ID  | Decision                                                                                      | Why                                                                                                            |
| --- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| D01 | The React app and MCP assistants share the Node API’s rules.                                  | My data and approvals should be respected wherever I work.                                                     |
| D02 | Keep job records in PostgreSQL.                                                               | I want to keep my history when moving from my Mac to private hosting. D11 replaced the original Prisma choice. |
| D03 | Stay local and private until owner-only access is ready.                                      | No one else should be able to read my applications or files.                                                   |
| D04 | Offer a board and an ordered list.                                                            | I can choose how to work without losing my place.                                                              |
| D05 | Use intrinsic layouts with vanilla CSS.                                                       | Content stays readable on small screens and at high zoom.                                                      |
| D06 | Matching works without AI.                                                                    | I can understand why a job qualifies and keep personal information private.                                    |
| D07 | Use Oxlint, lint-staged and Ponytail before committing.                                       | Catch avoidable mistakes while changes are small.                                                              |
| D08 | Use Conventional Commits and one version managed by semantic-release.                         | The workspace ships together with one history of changes.                                                      |
| D09 | Require separate approval to fill and submit an application.                                  | Filling a form can expose data. Changed answers need fresh approval.                                           |
| D10 | Use the Testing Trophy and Given, When, Then frontend tests.                                  | Check complete user outcomes across features.                                                                  |
| D11 | Choose Drizzle over Prisma for PostgreSQL.                                                    | Database changes should be easy to review.                                                                     |
| D12 | Use Docker Compose for local PostgreSQL.                                                      | Keep setup consistent with one database service. This replaces D11’s native setup.                             |
| D13 | Start with public postings and manual entry.                                                  | A blocked page should never stop me saving a role. D18 extends this choice.                                    |
| D14 | Keep private records out of offline storage.                                                  | The app can open offline without leaving another copy of my documents.                                         |
| D15 | Group tracked roles by application stage.                                                     | I can see progress and correct a mistaken move without losing history.                                         |
| D16 | Remember the resume version at each stage.                                                    | I can reconstruct what I shared, even before resume uploads are available.                                     |
| D17 | Use midnight indigo and vanilla cream in light and dark modes.                                | Respect my theme preference and keep meaning clear without relying on colour.                                  |
| D18 | Support moved postings and pasted text.                                                       | I can recover a blocked listing without sharing its contents with another service.                             |
| D19 | I choose which sources may be contacted.                                                      | Importing a link never gives permission to share my profile elsewhere.                                         |
| D20 | Earlier searches tried FreeHire before JSearch. Superseded by D23.                            | This reduced paid requests but still allowed charges.                                                          |
| D21 | Keep concise role facts and their source.                                                     | I can compare opportunities and check conflicting information against the employer.                            |
| D22 | Earlier searches looked for an employer link when a result opened. Superseded by D23 and D27. | This sometimes recovered a direct link but left intermediary links available.                                  |
