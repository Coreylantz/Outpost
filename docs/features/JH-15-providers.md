# JH-15 · Search job providers · In progress

I can search by keywords alone, review a Canadian posting and save it with attribution.

- [x] The server skips disabled services and only calls JSearch when FreeHire is off, unavailable or empty.
- [x] FreeHire returns Clio’s senior role and a senior frontend software engineer role at a different employer.
- [ ] Verify JSearch with an authorized live key. Fixture tests cover mapping and missing credentials.
- [x] Prefer employer posting URLs from supported requisition IDs and direct links. Retain a provider link when no better destination is known.
- [x] On expansion, resolve intermediary links through enabled FreeHire. Use a unique employer match for viewing and saving, or label the fallback as a provider listing.
