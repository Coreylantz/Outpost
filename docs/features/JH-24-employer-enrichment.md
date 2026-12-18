# JH-24 · Enrich employer profiles · In review

I can request a sourced employer profile without slowing down discovery.

- [x] Reuse structured evidence already received. Only contact enabled free providers on request. Map reliable matches to name, official domain, website, overview, logo, broad industries and employer type. Keep employer type separate from industry.
- [x] Retain a source URL and retrieval time per supplied value. Keep unknowns empty. Fill gaps without overwriting stronger evidence. A failed refresh preserves prior data and allows retry.
- [x] Validate and bound logo downloads, reject private destinations and unsafe redirects, and cache one safe image locally per employer. Viewing a profile never contacts the provider. Use initials when unavailable.

Refresh asks the first enabled source that holds an alias for the employer. FreeHire is the only adapter today. It reads the company record, then one job for a suggested logo. Its industries are kept as its flat list, written as words, and company types become the employer type. A source website fills the employer domain as sourced evidence, even when another employer reports the same domain. Logos from any source are downloaded through the same guard as direct imports: public addresses only, checked redirects, WebP, PNG, JPEG or GIF up to 100 KB. A refresh replaces values from the same lookup and never erases a value it no longer returns.

Outstanding: an employer with no provider alias, such as one only saved manually, cannot be enriched until a search finds it.
