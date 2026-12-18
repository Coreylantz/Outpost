# Discovery plan

Find relevant work once, remember my decisions and keep unsafe links out. This is the backend roadmap. [Company exclusions](features/JH-18-company-exclusions.md) already work. Scheduled discovery is planned.

## Delivery order

1. **Store opportunities.** [Define the record](features/JH-19-opportunities.md) in PostgreSQL, preserve existing applications and [recognize repeat postings](features/JH-16-posting-identity.md). Test imports and repeat runs before adding live sources.
2. **Match my preferences.** [Save my criteria](features/JH-20-preferences.md) and apply them to complete role facts. A resume is optional. Check company exclusions before doing further work.
3. **Check the evidence.** Use [enabled free sources](features/JH-13-integrations.md) with employer or applicant tracking system (ATS) origins. Assess [availability](features/JH-21-availability.md) separately from [link safety](features/JH-17-employer-links.md). Test [review decisions](features/JH-06-discover-jobs.md) on stored examples.
4. **Run on demand.** [Run the saved search](features/JH-15-providers.md) and check the [discovery evaluations](evals.md). Explain empty results, including failed sources and excluded matches. Repeat the run and confirm zero duplicate recommendations.
5. **Automate last.** [Schedule that same run](features/JH-22-schedule.md) once or twice daily. Check pause, overlap and missed runs.

## What counts as new?

One opportunity can have several sources and an optional linked application. Keep the employer’s publication date separate from when we first and last saw the role. Count it as new once, when it first qualifies for review. An unread match can stay available without being counted again.

| Evidence                                                                | Review                                    | External link                   |
| ----------------------------------------------------------------------- | ----------------------------------------- | ------------------------------- |
| Relevant employer or approved ATS posting, availability open or unknown | Keep locally with its availability        | Only a verified, active posting |
| Aggregator copy alone or uncertain duplicate                            | Withhold pending better evidence          | None                            |
| Confirmed closed                                                        | Keep history and suppress recommendations | None                            |

A [pasted listing or URL](features/JH-14-import.md) is an intentional import. Keep it readable locally even without a verified destination. Imports share duplicate checks and never change preferences. Saving or dismissing a role never submits an application.

See the [data investigation](posting-data.md) for measured gaps and the [decision log](decisions.md) for rationale.
