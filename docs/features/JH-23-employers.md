# JH-23 · Link employers and industries · In review

I can recognize the same employer across opportunities and tracked jobs.

- [x] Add employers, industries and employer_industries with unique employer–industry pairs and classification sources. Give employers local IDs and opportunities a nullable employerId.
- [x] Reuse a confirmed official domain when it unambiguously identifies one employer. A similar name, hiring platform domain or agency posting alone cannot identify the actual employer.
- [x] Discovered and manually saved roles use the same local resolution rules. Unresolved roles remain usable. Preserve original names, exclusions and application history through migration.

Resolution uses a domain from structured employer data first, then a provider’s own employer ID, then the exact normalized name used by exclusions when it fits exactly one employer. Domains come from employer profiles and a posting’s `hiringOrganization` data. They are sourced evidence, not proof of ownership. A posting URL alone never identifies an employer, and hiring platform domains are ignored. A domain shared by several employers, or a domain and ID pointing to different employers, leaves a role unresolved. So do a name shared by several fitting employers and recruiter postings. Same-name employers with conflicting domains or provider IDs become separate, neutral employers. A resolved employer keeps the role’s sourced domain when it has none, and the provider ID unless another employer holds it. A role seen again keeps its employer unless a domain or provider ID decides otherwise, or its evidence no longer fits. This splits employers merged by name before provider IDs were kept. The original keeps its preference. Existing roles are linked when the API starts.
