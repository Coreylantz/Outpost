# JH-26 · Review employers in discovery · In review

I can review an employer and understand how my preferences affect recommendations.

- [x] Show the profile, sources, related roles, tracked jobs and refresh action. Reuse the logo or initials on profiles, discovery results and the board. Show missing classifications as unknown.
- [x] Let me edit employer and industry preferences and distinguish my direct choice from inherited effects. Reconsider known recommendations when preferences or classifications change without resetting review history.
- [x] Manual and scheduled searches skip known exclusions before follow-up requests. Prioritize preferred employers among eligible matches. Preserve intentional imports, tracked applications and posting verification rules.
- [x] Test keyboard access, loading, empty, error and retry states. Verify that an exclusion survives reload and can be undone.

Each employer has a page at `/employers/<id>`, linked from board cards and discovery results. Recommendations are filtered and ranked when read, so an exclusion or preference applies at once and review history is untouched. Roles skipped while excluded return on the next search after the exclusion is cleared.

Verified with Vitest, React Testing Library and a Playwright keyboard journey with axe at 320 px. Outstanding: VoiceOver and 400% zoom by hand, and mobile performance in the field. The opportunity inbox has no page yet, so preferred ranking is checked through the API.
