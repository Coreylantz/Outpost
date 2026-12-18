# JH-25 · Set employer and industry preferences · In review

I can set or clear a private preference for an employer or a broad industry.

- [x] Persist excluded, preferred or neutral separately on employers and industries. Derive the effective result and its reason locally. Any exclusion wins, then any preference, otherwise neutral.
- [x] An employer classified under both Software and Defence is excluded if Defence is excluded, even when I marked the employer preferred. Clearing the industry exclusion restores the underlying preference.
- [x] Preserve [JH-18](JH-18-company-exclusions.md) exclusions and undo behaviour. Migrate reliable matches to employer exclusions and retain unresolved name exclusions without forcing identity matches. Never send preferences to providers.

Exclusions now list name exclusions and excluded employers together. Excluding a known employer sets its preference to excluded. Undoing clears it. A name exclusion excludes every employer with that name. When the API starts, after linking roles, a name exclusion that matches exactly one employer becomes that employer’s exclusion. Others stay name exclusions. Choosing a preference on an employer’s page replaces the name exclusion. Roles with a known employer follow that employer’s choices. Roles without one are checked only against name exclusions, never another employer’s choices.
