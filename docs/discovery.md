# Discovery plan

I want to spend my time reviewing relevant jobs. Job Hunter should find them for free, remember what I’ve already considered and let me decide when to apply.

The [local API](#local-api) supports saved discovery, [company exclusions](features/JH-18-company-exclusions.md), scheduling and review. The computer, API and database must be available to search.

FreeHire supplies candidates from employers and hiring platforms. Job Hunter checks individual destinations on request. Greenhouse, Lever and Ashby are supported. Other matches remain readable locally. A changed title, translation or new posting ID can still make a repost hard to recognize.

## Priorities, in order

1. **Remember each opportunity.** Keep [one readable summary](features/JH-19-opportunities.md) across sources. [Recognize repeats](features/JH-16-posting-identity.md) without losing application history or hiding distinct openings.
2. **Respect my preferences.** Use my [saved criteria](features/JH-20-preferences.md) and exclusions. I can start without a resume.
3. **Help me judge each match.** Tell me where it came from, [whether it’s still open](features/JH-21-availability.md) and [whether I can visit it safely](features/JH-17-employer-links.md).
4. **Prove the search is useful.** I can [run my saved search](features/JH-15-providers.md) at any time using only [free sources I’ve enabled](features/JH-13-integrations.md). I can tell why a search found nothing. Check [discovery quality](evals.md) before scheduling.
5. **Find work for me.** Run the same search [once or twice daily](features/JH-22-schedule.md). I can pause it or run it early without changing the schedule.

## What deserves my attention?

A role counts as [new](features/JH-06-discover-jobs.md) once, when it first qualifies. I can leave it unread without receiving it as a new match tomorrow. A later repost respects my earlier decision.

| What we know                                                              | What I can do                                                                 |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| The employer or its approved hiring platform confirms the vacancy is open | Review it locally and open the verified posting.                              |
| The source is credible but the link or availability is uncertain          | Read the summary locally. The external link stays unavailable until verified. |
| Only a third-party copy exists, or the role may be a duplicate            | Keep it out of new matches until there’s stronger evidence.                   |
| The vacancy has closed                                                    | Keep my history. Closing a listing never changes my application stage.        |

I can also [bring my own listing](features/JH-14-import.md), even from an excluded company. It stays readable without a trusted link and never changes my preferences. Saving a role never sends an application.

[Feature backlog](features/README.md) · [Decisions](decisions.md) · [Posting research](posting-data.md)

## Local API

Save the full profile with `PUT /api/discovery/preferences`. Read it with `GET` before changing it.

```json
{
  "roles": ["frontend"],
  "seniority": ["senior"],
  "locations": ["Toronto"],
  "remoteCanada": true,
  "keywords": ["React", "TypeScript"],
  "schedule": "twice"
}
```

Preferred keywords raise a match’s rank. Use `requiredKeywords` or `excludedKeywords` for hard filters. Optional `workModes` and `minimumAnnualCad` filter known values. To rank by a criterion without requiring it, add a `preferred` object with any of `roles`, `seniority`, `locations`, `workModes` or `minimumAnnualCad`.

- `daily` runs at 8 am Toronto time. `twice` adds 4 pm. `paused` stops automatic runs. The API catches up the latest missed slot on restart.
- [Run history](http://127.0.0.1:3001/api/discovery/runs) shows the last 50 attempts. POST an empty request to the same address to run early. Each run reads up to three pages of 20.
- [Unread opportunities](http://127.0.0.1:3001/api/opportunities) remain available across runs. [All records](http://127.0.0.1:3001/api/opportunities?all=true) include tracked, dismissed and filtered roles.
- Send JSON to `POST /api/discovery/imports` with `url` or `text` or both. Put title, company and description on separate lines. Blocked sites may require pasted text.
- Send `{"review":"reviewed"}`, `{"review":"dismissed"}` or `{"review":"saved"}` to `PATCH /api/opportunities/:id`. Saving creates one tracker entry. `{"review":"unread"}` undoes any other decision.
- Send `{}` to `POST /api/opportunities/:id/verify`. Only verified roles have a local link that rechecks the destination before opening it.

[Company exclusions](features/JH-18-company-exclusions.md) apply to discovery. Existing records and deliberate imports remain available.

Use `GET /api/discover/exclusions` to list excluded companies. Send `PATCH /api/discover/exclusions` with `{"company":"Example Studio","excluded":true}` to exclude a company or `false` to restore it.
