# Scheduled discovery · Proposed

Use one saved preference profile for scheduled and manually triggered runs. Keep intentional imports independent. See the [live data investigation and proposed run contract](posting-data.md). These changes are planned.

## Delivery order

1. [Remember postings](features/JH-16-posting-identity.md). Backfill identities from tracked jobs before the first run. Route pasted text, links and scheduled matches through one deduplication step.
2. [Verify destinations](features/JH-17-employer-links.md). Exclude provider redirects from outbound URLs. Separate the source label from the verified outbound URL.
3. [Schedule free discovery](features/JH-15-providers.md). Start with one approved preference profile. Keep paid and metered integrations out of the flow.
4. [Review matches](features/JH-06-discover-jobs.md). Keep discovery state separate from application tracking. Save links an opportunity to the tracker. Dismiss keeps its identity. Neither action starts an application.

## Minimal index

Use the existing PostgreSQL database. Keep an opportunity record with a stable ID, normalized role facts, first and last seen times, optional employer publication time, review state and optional tracked job reference. Store alternate identifiers as unique keys pointing to that record. Index review state and first seen time for the inbox.

- Prefer issuer, employer board and requisition ID together. Also match normalized, job-specific employer URLs. Preserve identifying query parameters.
- For missing IDs, compare normalized company, role, location and substantive text locally. Use similarity only to flag possible duplicates. Never merge by title or a truncated overview. Keep conflicting IDs separate.
- Update last seen and changed facts on repeat sightings. Preserve notes, history and review state. New means first discovered and unread. Display publication age separately. A repost with a changed ID and identical content needs review before resurfacing.
- Insert aliases and update state atomically. Test a repeated run, a concurrent import, a dismissed match, a tracked job, two distinct openings and a pasted listing later matched to an employer ID.

## Operating rules

Use the existing Node backend. Propose 08:00 Toronto time, optionally 16:00 too. Persist the last successful run and claim each due slot in PostgreSQL. On startup or wake, catch up once. Bound pages and retries, overlap the last successful window for late arrivals and retain progress on failure. No separate worker or queue.

Use FreeHire's [source filters](https://freehire.me/openapi.yaml) for ATS and company origins plus explicit role and seniority preferences. Check location locally. Send only approved filters. Never send resumes or pasted text. Skip unrecognized sources. No employer-by-employer crawl. Filter and deduplicate before any verification requests. A known ATS identifier yields a candidate URL, not proof that the role is still available.

Validate HTTPS destinations using the existing bounded public-address checks. Require an approved employer domain or known ATS board, the correct employer and a specific matching posting. Check each redirect before requesting it. Reject ambiguous or unverifiable destinations. Recheck on open and fail closed. A third-party site can change after verification, so local reading is the only guaranteed way to avoid external redirects.

## Company exclusions · Implemented

`GET /api/discover/exclusions` lists excluded companies. Send `PATCH /api/discover/exclusions` with JSON `{"company":"Example Studio","excluded":true}` to exclude or change the flag to `false` to restore. Both operations are idempotent. Apply this same local filter to future scheduled runs before matching or verification. Never send the exclusion list to a provider. Parent companies, subsidiaries and aliases need separate entries.

## Availability · Proposed

Track availability independently from application stage and review state. Keep the last check time and evidence. For new recommendations, prefer a verified accepting posting on an approved employer or ATS site. A successful HTTP response alone cannot establish whether applications are open.

- **Open** means the specific vacancy is accepting applications.
- **Closed** means the employer explicitly ended applications or the authoritative deadline passed. Suppress new recommendations but retain the record, dismissal and application history.
- **Unknown** includes a missing search result, broken link, access challenge or timeout. Withhold the unverified link and retry later. Never infer a rejection or reset first seen.

Limit checks to eligible matches after exclusions and deduplication, then recheck on open. Do not poll historical applications.
