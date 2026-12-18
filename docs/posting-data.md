# What we learned from 20 postings

On 2026-12-18 we checked the first 20 of 47 results for “Senior React Frontend Engineer Toronto” using [FreeHire](https://freehire.me/openapi.yaml). We limited the sample to senior frontend roles in Canada from employers and their hiring platforms. A Canadian match alone does not establish Toronto eligibility.

**The saved summary lost useful evidence.** Fourteen postings mentioned both React and TypeScript in their skill tags. Only three retained both after saving. A missing detail should stay unknown.

| Field                                  | Provider coverage | Saved during the check                       |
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

Counts measure field presence, not accuracy. A missing tag is unknown. Provider tags can include incidental mentions. The constructed links were not all verified. At the time, saving pasted text also required a URL.

## One employer check

The [OpenTable posting](https://job-boards.greenhouse.io/opentable/jobs/8769525002) and its [Greenhouse record](https://boards-api.greenhouse.io/v1/boards/opentable/jobs/8769525002?pay_transparency=true) supplied the board posting ID, requisition ID, destination, publication and update times. FreeHire supplied the skill tags and classifications. The [sample record](examples/opentable.json) illustrates the facts we want to keep.

FreeHire reported CAD 145,000–165,000 per year. The employer’s written posting gave CAD 140,000–160,000 including variable pay. The difference matters when comparing base pay with total compensation. Keep the source and what the range covers.

See the [discovery plan](discovery.md) for how these findings affect recommendations.
