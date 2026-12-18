# JH-24 · Enrich employer profiles · In review

I can request a sourced employer profile without slowing down discovery.

- [x] Reuse structured evidence already received. Only contact enabled free providers on request. Map reliable matches to name, official domain, website, overview, logo, broad industries and employer type. Keep employer type separate from industry.
- [x] Retain a source URL and retrieval time per supplied value. Keep unknowns empty. Fill gaps without overwriting stronger evidence. A failed refresh preserves prior data and allows retry.
- [x] Validate and bound logo downloads, reject private destinations and unsafe redirects, and cache one safe image locally per employer. Viewing a profile never contacts the provider. Use initials when unavailable.

Refresh reads the FreeHire company record by the slug a search supplied, then one of its jobs for the logo. FreeHire industries are kept as its flat list, written as words. Company types become the employer type. A provider website sets the employer domain only when no other employer claims it. Logos come only from `logo.freehire.me` over HTTPS, without redirects, as WebP, PNG, JPEG or GIF up to 100 KB. FreeHire is the only source today, so a refresh replaces its own earlier values and never erases a value it no longer returns.

Outstanding: manually saved employers without a FreeHire slug cannot be enriched. The page cannot yet show initials until JH-26.
