# What leaves your computer

Your local database holds your jobs, notes, resume labels and exclusions. Search providers never receive your notes, resume labels or exclusions. Dismissing a match keeps its record so it won’t be recommended again. The tracker puts your search text in the page address, which can appear in browser history.

Choose sources in **Settings → Integrations**. Turning a source off keeps saved records. With both sources off you can still enter jobs manually.

- **Direct** starts on. Importing a URL contacts the posting site. Checking or opening a posting contacts the hiring platform and may contact the destination site. Pasting text alone stays local.
- **FreeHire** starts off. Manual and scheduled searches send roles, keywords and seniority for Canadian jobs. Refreshing an employer can request its company record, a job and a logo from the image host. Viewing a saved profile uses the local copy.
- **JSearch** is unavailable. Discovery uses free sources only. See [FreeHire’s terms for personal use](https://freehire.me/terms).

## Integration safeguards

- Imports follow at most three redirects within eight seconds and two million bytes. Check each destination at connection time. Reject private addresses, credentials, nonstandard ports and HTTPS downgrades. Parse pages without executing scripts.
- FreeHire requests refuse redirects and allow ten seconds and two million decoded bytes per response. Discovery allows ten manual runs per rolling minute. Run history in PostgreSQL survives restarts.
- A matching title and employer can still describe two vacancies. Keep distinct posting IDs and [verify the destination](features/JH-17-employer-links.md) before opening it.

If a source behaves unexpectedly, turn it off and use manual entry. Keep request bodies, full posting links, credentials and upstream responses out of logs.
