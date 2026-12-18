# JH-25 · Set employer and industry preferences · In review

I can set or clear a private preference for an employer or a broad industry.

- [x] Persist blocked, interested or neutral separately on employers and industries. Derive the effective result and its reason locally. Any block wins, then any interest, otherwise neutral.
- [x] An employer classified under both Software and Defence is blocked if Defence is blocked, even when I marked the employer interested. Clearing the industry block restores the underlying preference.
- [x] Preserve [JH-18](JH-18-company-exclusions.md) exclusions and undo behaviour. Migrate reliable matches to employer blocks and retain unresolved name exclusions without forcing identity matches. Never send preferences to providers.

Exclusions now list name exclusions and blocked employers together. Excluding a known employer blocks it. Undoing clears that block. A name exclusion blocks every employer with that name. When the API starts, after linking roles, a name exclusion that matches exactly one employer becomes that employer’s block. Others stay name exclusions. Choosing a preference on an employer’s page replaces the name exclusion. Roles with a known employer follow that employer’s choices. Roles without one are checked only against name exclusions, never another employer’s choices.
