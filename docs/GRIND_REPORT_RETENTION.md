# Grind problem report lifecycle (proposal)
Private report data is separate from tracking evidence, qualification, draws, player decisions and public snapshots. v1.61.0 does not delete reports on a schedule.
- Resolved: eligible 14 days after event end and at least 7 days after resolution.
- Open: eligible 30 days after event end and at least 14 days after submission.
- Active event reports never expire. Exact event end is used; legacy dates include the final Vienna day.
- Preview by default, administrator-only, at most 250 rows per execution, no user text in the result. Nothing scheduled or deployed by this PR.
- Before enabling: review policy with owner, test isolated fixtures, inspect production preview, mirror migration, separately activate daily cron and check job logs. Scope excludes all other tables. Deletion affects the private reports and their receipt lookup, not previously retained backup copies.
## GitHub handoff
The repository is public. Do not copy raw player names, descriptions, tags, event IDs, receipts, timestamps or public dashboard URLs into issues automatically. A safe next step is owner-reviewed sanitized reproduction text, then a link to a GitHub draft or a server-only integration restricted to issue creation. Never place a write token in client code. An unattended relay needs a dedicated credential and approved public payload; no such integration is enabled here.
