# Ideas for later review

These are candidates for future [tickets](features/README.md). Promote one when a concrete need emerges.

| Idea                                | What it would help me do                                                                                  |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Saved searches, sorting and filters | Return to a shortlist across sessions.                                                                    |
| Interview preparation               | Keep practice questions and interview notes with the posting.                                             |
| Companies and recruiters            | See previous conversations before contacting someone.                                                     |
| Application analytics               | Compare response rates across sources and resume versions.                                                |
| Data portability                    | Export, restore or erase my records and attachments. Review before importing real resumes.                |
| Preferences                         | Manage defaults for currency, timezone and appearance.                                                    |
| Browser extension                   | Review selected text from a permitted page before saving it. Defer until paste and share have been tried. |
| AI usage dashboard                  | Compare provider costs and change model preferences.                                                      |
| Calendar integration                | Keep interviews and reminders in sync.                                                                    |
| Dismissal feedback                  | Suppress repeated listings and refine future matches.                                                     |

## Getting postings when a link fails

These are options for review. The current importer reads public JobPosting JSON-LD and falls back to manual entry.

1. **Paste a posting.** Keep the original URL and accept selected text in one field. Suggest title, employer and description locally. Let the user correct them before saving. A model is optional.
2. **Find the employer copy.** Use a public search result or the employer’s careers index. Compare title, level, location and requisition ID when available. Show the source and ask before merging uncertain matches. Indexed copies can be stale.
3. **Read published feeds.** Use documented job board APIs where permitted. [Greenhouse](https://docs.greenhouse.io/job-board.html), [Lever](https://github.com/lever/postings-api) and [Ashby](https://developers.ashbyhq.com/docs/public-job-posting-api) are candidates. Coverage depends on the employer.
4. **Import alerts.** Start with forwarded or exported [LinkedIn job alerts](https://www.linkedin.com/help/linkedin/answer/a508396). Treat a preview as a lead. Preserve the posting ID and fetch the full description only from an available source.
5. **Receive shared text.** Try the installed [PWA share target](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/share_target) on supported devices. Sharing a URL alone still requires extraction.

### Example checked on 2026-12-17

[LinkedIn 4437940223](https://www.linkedin.com/jobs/view/4437940223/) closely matches Clio’s [Software Developer](https://www.clio.com/about/careers/job_posting-3-6520/) by title, Toronto location, description and pay. The [Senior Software Developer](https://www.clio.com/about/careers/job_posting-3-6783/) is a separate vacancy. Public search exposed the details while direct requests returned 999 from LinkedIn, 403 from Clio’s senior posting and 429 from its Workday destination. Preserve the link and offer paste when access fails.
