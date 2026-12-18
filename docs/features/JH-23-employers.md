# JH-23 · Link employers and industries · In review

I can recognize the same employer across opportunities and tracked jobs.

- [x] Add employers, industries and employer_industries with unique employer–industry pairs and classification sources. Give employers local IDs and opportunities a nullable employerId.
- [x] Reuse a confirmed official domain when it unambiguously identifies one employer. A similar name, hiring platform domain or agency posting alone cannot identify the actual employer.
- [x] Discovered and manually saved roles use the same local resolution rules. Unresolved roles remain usable. Preserve original names, exclusions and application history through migration.

Resolution uses a provider’s own employer ID first, then a single confirmed domain, then the exact normalized name used by exclusions. A name or domain never overrides a different ID from the same provider, so two employers can share a name. A name shared by several employers leaves a role unresolved, as do recruiter postings. A role seen again gains the provider ID its employer lacked. Hiring platform and job board domains never identify an employer. Existing roles are linked when the API starts.
