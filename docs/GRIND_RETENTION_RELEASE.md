# Grind temporary retention — release gate (#428 / PR #445)

## Verified and proposed scope
- Productive read-only preflight: 3 campaigns, 3 published links, digest 7b344dfb3fc9907d2fc9cea03d053575, handover/retention not installed, no retention cron, fast roster active.
- 10 Dec 21:52 UTC: preview 940 donation samples, 484 battle polls, 456 response records; zero eligible. No mutation.
- Last measured one-hour volume: 564 donation samples + 288 polls (852 parents/hour); child metadata is not an independent batch unit.
- Previous 100/hour was insufficient. Candidate: one maximum 500-parent batch every five minutes (4,9,...59 UTC minutes), theoretically 144,000 parents/day, less with contention. Parent+child count may exceed 500 actual rows. 72-hour minimum grace is unchanged.
- Dry runs and nonempty destructive batches are audited, scheduled no-op runs don't create audit rows. Cron's existing logs are separate.
- Temporary evidence tables only. Shared donation intervals, actual battle variants (including HOME_VILLAGE), roster, ranked, legend, CW/CWL, frozen official receipts, public results and review audit untouched. HOME_VILLAGE compaction, orphan policy, temporary end-value minimization and ranked fact separation remain separate #428 follow-ups; do not mark whole issue complete.

## Release gate
1. Latest HEAD must pass SQL, UI/regression and other triggered workflows, including encrypted restore, exact combined migration execution and disabled scheduler. Prior successful runs are not acceptance of new HEAD. The synthetic encrypted restore passed at b050268a; the subsequent schedule test exposed a variable/column ambiguity which was corrected.
2. Check most recent encrypted production backup includes private/public data, with fingerprint/restore contract. At preflight the last visible successful backup run was 48598411439. Verify again before installation, and again before any future activation. Never use synthetic archive as production backup.
3. Use exactly the tested, CLI-named migration artifact. If live schema differs or wrapper anchor count is not exactly one, abort. Check initial digest / link count, function ACLs and RLS; keep config disabled. No actual event edit, draw, handover, delete, or collector changes for release verification.
4. Only after migration is installed, install the separately tested inactive scheduler. Confirm cron.active=false AND config.enabled=false, tick returns disabled, read-only preview still agrees, all existing jobs unchanged. Verify UI delivery and owner capability; no live handover test.
5. Enable only in a distinct reviewed operational step after a fresh backup, exact read-only preview of eligible events, capacity check and review of current unresolved events. Explicitly protect active/overlapping events; monitor contention and growth. Emergency stop disables both the job and config; neither switch is set by the installation scripts.
6. Finalize PR/merge and release metadata according to existing repo conventions; record actual applied migration history and postflight in handoff. No claim that a draft PR is deployed.

## Verification notes
- Backup recovery checked actual deletion of 3 synthetic records, byte-equal restoration, unchanged frozen campaign and public replay, not an actual production restore.
- A DELETE does not imply immediate physical database shrink; no VACUUM FULL and no broad game-data deletion.
- Do not use blanket deletion for orphaned rows (e.g. deleted campaigns). Their attribution and safe policy need separate review.

## 11 Dec integration candidate
Transferred the reviewed #445 changes to v1.63.0 main without replacing newer public organizer, report intake, report retention or notification code. Previous seven successful workflows do not certify this new candidate. Re-run all gates; no production installation or deletion in this integration PR.
