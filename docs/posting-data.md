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

## Implications

Keep full skill tags for matching. Preserve the original posting ID, employer dates and source evidence before shortening text. The sample demonstrates why compensation needs a source and why a missing URL must be allowed. See the [discovery plan](discovery.md) for the current rules.
