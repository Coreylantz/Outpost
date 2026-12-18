# Posting data · Backend investigation

[Sample normalized record](examples/opentable.json) · [Discovery plan](discovery.md)

## What survived the pipeline

On 2026-12-18 I sampled the first 20 of 47 hits for “Senior React Frontend Engineer Toronto” with the existing FreeHire adapter. For this experiment only, the outgoing request included the following [FreeHire filters](https://freehire.me/openapi.yaml).

```text
countries=CA&category=frontend&seniority=senior&source_type=ats&source_type=company
```

These are example parameters. There is no saved discovery profile in the current database. The country filter does not guarantee Toronto eligibility. The sample contains 20 distinct source IDs. All 20 passed normalization, a Drizzle insert in the test database and the job response schema. The transaction was rolled back.

| Field                                  | Provider coverage | Current saved record                         |
| -------------------------------------- | ----------------: | -------------------------------------------- |
| Company, title, description            |             20/20 | Names and bounded overview                   |
| Board, external ID, posted date        |             20/20 | Lost. Source only says FreeHire.             |
| Category and seniority                 |             20/20 | Lost                                         |
| Location and work mode                 |         19 and 12 | 19 and 12                                    |
| Skill tags                             |             20/20 | 20, capped at 12 tags each                   |
| Both React and TypeScript tags         |             14/20 | 3/20                                         |
| Structured requirements                |             13/20 | 14 after text extraction                     |
| Minimum years of experience            |             11/20 | Lost as a number                             |
| Employment type and compensation range |            4 each | Neither mapped from FreeHire                 |
| Employer URL in provider URL field     |              0/20 | 7 constructed links and 13 intermediary URLs |

Counts measure field presence, not accuracy. A missing tag is unknown. Provider tags can include incidental mentions. The constructed links were not all verified. The existing schema requires a URL even when only pasted text is available.

## One employer check

The [OpenTable posting](https://job-boards.greenhouse.io/opentable/jobs/8769525002) and its [Greenhouse record](https://boards-api.greenhouse.io/v1/boards/opentable/jobs/8769525002?pay_transparency=true) supplied the board posting ID, requisition ID, destination, publication and update times. FreeHire supplied the skill tags and classifications. The sample JSON is a proposed projection, excluding local state and description text. It is not the current API response.

FreeHire reported CAD 145,000–165,000 per year. Greenhouse returned an empty structured pay array, yet the employer text gave CAD 140,000–160,000 including variable pay. Use the employer figure with its basis. Do not label this base salary or infer a pay period. Treat provider-only values as unverified and keep unknowns out of hard rejection rules.

## What to keep

- **Identity.** Unique origin system + board + posting ID, with a separate employer requisition ID and source aliases. Match imports against those keys. Never use a changing redirect as the identity. A pasted record can start with only a local ID.
- **Role facts.** Keep the validated, deduplicated set of skill tags before limiting text highlights. Match preferences against the full set. Preserve a concise overview, responsibilities and requirements. Keep optional fields absent when unknown. Derive a content fingerprint before truncation and discard the raw body.
- **Freshness.** Keep employer publication and update times distinct from local first seen and last seen. A provider crawl timestamp cannot mark a role new. Set first seen once, advance last seen on repeat sightings and retain review state across both triggers.
- **Destination.** Keep a nullable verified URL and its verification time. Source metadata can remain internal. Return no outbound URL for an unresolved import. Exclude unresolved discoveries from eligible results.
- **Run output.** Record trigger, preference revision, start, completion, outcome and counts for fetched, new, already known, excluded and unresolved. A second identical run should report zero new. Compute matched keywords against the active preferences rather than storing a permanent score.

## Run contract · Proposed

One backend operation reads the latest approved preferences and keywords at run start. The scheduler and a manual trigger call it with identical selection, verification and deduplication rules. The trigger only changes the audit record.

- `POST /api/discovery/runs` accepts an empty body. Reject inline keywords, provider selection and filters. Return the active run ID if one is in progress.
- With no approved profile or enabled free source, return a configuration error before sending any requests. Manual execution does not change the next scheduled time.
- Keep explicit URL and text ingestion separate. An import bypasses preference filtering, shares posting identity checks and never changes the saved search.
