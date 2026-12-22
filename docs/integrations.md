# Integration safeguards

[What leaves your computer](../README.md#what-leaves-your-computer) describes each source. The [discovery plan](discovery.md) explains when a match can be opened.

- Imports follow at most three redirects within eight seconds and two million bytes. Check each destination at connection time. Reject private addresses, credentials, nonstandard ports and HTTPS downgrades. Parse pages without executing scripts.
- FreeHire requests refuse redirects and allow ten seconds and two million decoded bytes per response. Discovery allows ten manual runs per rolling minute. Run history in PostgreSQL survives restarts.
- A matching title and employer can still describe two vacancies. Keep distinct posting IDs and [verify the destination](features/JH-17-employer-links.md) before opening it.

If a source behaves unexpectedly, turn it off and use manual entry. Keep request bodies, full posting links, credentials and upstream responses out of logs.
