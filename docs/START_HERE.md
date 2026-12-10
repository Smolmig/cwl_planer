> Latest 10.12.2026 22:21 CET: #433 4/4 CI, merged fbdb982c, migration 20261210212059 installed. #432 included, #435 replaced by 72h absence hint, no hiding. 3 real projections/150 rows intact. Do not reapply. Next launch delivery check, #428 retention preview and #436 evaluation. See GRIND_PILOT_RELEASE.md.

> Latest 10.12.2026 22:09 CET: #444 7/7 CI, migration 20261210210919 installed, merged 32017c9e. No actual review or draw. Next consolidate launch UI and retention. #436 automated negative scoring remains open. See GRIND_PILOT_RELEASE.md.

> Latest 10.12.2026 21:43 CET: #443 5/5 CI, migration 20261210204348 installed, merged 5300b54f. Actual pilot: 50 missing donation baselines; 47 observed log chains/3 no polls; 50 still unknown, no tickets. Do not reapply. Owner UI delivery unverified. #436 policy/evaluation remains open. See GRIND_PILOT_RELEASE.md.

> Latest 10.12.2026 21:17 CET: #441 live 47 donation samples/28 polls; #442 7/7 CI, migration 20261210201650 installed, collector v28 deployed, merged 026afafd. First raw metadata write pending. Do not reapply SQL. #436 coverage evaluation remains open; see GRIND_PILOT_RELEASE.md.

> Latest 10.12.2026 21:11 CET: #441 coverage observations productive (migration 20261210201108), merged 45de6c77. First real battle polls captured; #442 raw metadata pending CI. No automatic negative scoring yet. See final section of GRIND_PILOT_RELEASE.md.

> Latest 10.12.2026 20:56 CET: v1.58.0 #440 merged main 4d169f44 (8/8 CI). Production migration 20261210195603 installed and verified, do not reapply. Existing 3 campaigns and links unchanged. Pages publication not yet verified. #436 evidence completeness remains open. See final section of GRIND_PILOT_RELEASE.md.

> Latest 10.12.2026 20:48 CET: #440 is combined v1.58.0 candidate, including #439 and zero-ticket closure. SQL UAT passed on previous head (684 parity cases). Latest candidate tests pending. Fast roster is productive and confirmed at 20:41/20:44; do not reapply migration. #436 evidence completeness still open, pilot unchanged. See final section of GRIND_PILOT_RELEASE.md.

> Latest 10.12.2026 20:34 CET: #427 merged main dcca90ae, production SQL installed and collector v27 deployed; fast flag still false pending normal writer verification. Combined candidate #439 includes #426/#434/#438 and per-goal policies; CI pending. Do not reapply installed migration. See last section of GRIND_PILOT_RELEASE.md.

> Latest: #426 v1.58.0 prepared, functional acc987f0 all nine CI green; final versioned CI pending. #427 fast roster 014ab185 all seven workflows green, separate rollout. #428 three-day post-handover cleanup accepted, #429 loyalty redesign deferred. No new production migration or deletion yet. See latest GRIND_PILOT_RELEASE.md.

> Latest: winner review candidate fixed after static SQL review; use feature/grind-winner-review-fixed only. Earlier branches incomplete or malformed. PR/CI blocked by connector errors; no production installation. v1.57.0 live.

> Latest: v1.57.0 Pages success, deletion migration already installed. Winner review branch feature/grind-winner-review-uat adds separate post-draw confirmation status and public generic handover status. Not installed. Read latest GRIND_PILOT_RELEASE.md. No replacement policy yet. Earlier winner review branches incomplete; use current PR.

> Latest: #425 v1.57.0 all eight versioned workflows green; production deletion migration 20261210165642 installed and verified, existing event/link unchanged. Do NOT reapply. Website release pending merge/Pages. Next Discord winner workflow. See last section of GRIND_PILOT_RELEASE.md.

> Latest: #425 v1.57.0 deletion candidate. Isolated deletion SQL + backup/replay tests green, versioned CI pending. No new production migration yet. v1.56.0 deployed. See last section of GRIND_PILOT_RELEASE.md.

> Latest: #423 v1.56.0 merged e2971f6e, Pages pending at checkpoint; #424 follow-up branch feature/grind-delete-undrawn implements deletion candidate, not installed. Ranked/home goals active; no need to wait for Legend-1. Read latest GRIND_PILOT_RELEASE.md. Never reapply previous migrations.

> Latest: #423 v1.56.0 candidate, functional commit 9d83fc2c passed all five CI workflows. Public official replay, planner-origin-only return and hidden dirty picker complete; versioned CI and Pages release next. No DB migration required. See GRIND_PILOT_RELEASE.md last section.

> Latest: v1.55.1 deployed (a7461021, Pages 48584916522), independent source migration 20261210154759 already installed; Multiplayer goals enabled, other new modes disabled. Current work public replay branch. See latest section GRIND_PILOT_RELEASE.md.

> Latest 10.12.2026: #422 mobile timed form non-overlap UAT passed Chromium/WebKit at eight widths; final refinement adds grouped date/time, primary save and actual screenshot artifacts. Production still v1.55.0. Latest CI, versioned release, SQL deployment and mode enable pending; see GRIND_PILOT_RELEASE.md.

> Latest 10.12.2026 16:28 CET: v1.55.0 deployed (Pages 48580495731); active work independent goal readiness branch feature/grind-independent-source-readiness. No repeat time migration. See last section of GRIND_PILOT_RELEASE.md.

> Latest 10.12.2026 16:15 CET: exact-time production migration 20261210151543 applied and verified, legacy event unchanged. All eight functional CI workflows green. #421 v1.55.0 website release pending final versioned CI. DO NOT apply SQL again. Read GRIND_PILOT_RELEASE.md last section.

> Latest checkpoint 10.12.2026 16:13 CET: #421 exact-time SQL + owner and public browser UAT green, v1.55.0 candidate metadata prepared; full regression and production install/release pending. Real post-creation multiplayer confirmed, ranked still pending. Read last section of GRIND_PILOT_RELEASE.md.

> Latest: real pilot created, v1.54.0 live, first battle observations recorded. Current owner usability and exact event time follow-up in PR for feature/grind-owner-compact-and-time; see final section of GRIND_PILOT_RELEASE.md. Do not restart or reapply backend.

# START HERE — current project handoff
Updated 10 December 2026, 15:00 CET. This is a pointer to live repo and documented decisions, not a substitute for checking GitHub/Supabase state.

## Active work: Goldpass Grind
- Repository Smolmig/cwl_planer, active release PR [#417](https://github.com/Smolmig/cwl_planer/pull/417), feature/351-grind-battle-evidence. Read PR head and current CI before making changes.
- [Pilot release checklist](GRIND_PILOT_RELEASE.md) is the authoritative chronological handoff: installed migrations, collector version, schedule, gates, next concrete action. Backend already installed; don't repeat migrations.
- [Accepted design](GRIND_OBSIDIAN_ACCEPTANCE.md): Obsidian Gold V4.1 approved, exact reference HTML stored under docs/design. Responsive top desktop / fixed mobile navigation, pointer spotlight, blur dialog, full category progress, no slogans. Do not redesign now.
- [Public progress](GRIND_PUBLIC_PROGRESS_ACCEPTANCE.md) and [tracking acceptance](GRIND_TRACKING_ACCEPTANCE.md) describe scope, coverage, public link and source limitations. No CWL or capital gold in new Grind; count complete raid weekends, all available attacks 5/5 or 6/6. Keep accumulated progress across reset/leave/rejoin; tolerate small unobserved short visits, no manual adjudication of ordinary ambiguous attacks. Flexible category qualification and optional bonus tickets. No synthetic data for real event test.
- User wants real pilot on 10 Dec, official launch 11 Dec if tracking works. Test duration chosen by user; no automatic draw or event creation by assistant. No claim all categories ready until actual source evidence. Current next action CI then UI release; new-source eligibility gates remain disabled until live validation.

## Later, not now
See [Cloud UX architecture roadmap](CLOUD_UX_ARCHITECTURE_ROADMAP.md). Intelligent planner highest functional priority after Grind; coherent CWL UI later, incremental extraction instead of deleting existing UI. Targeted UI fixes, clan management, help, language switching, eventual Cloud-only transition. Preserve existing behavior and data. Avoid storage/security overhauls unrelated to launch.

## Continuation protocol
When a new chat starts: read this file from current PR or main if merged, inspect latest branch head, CI, and actual Supabase state. Read relevant acceptance docs and existing implementation before modifying. Record every substantive commit/deployment, current blocker, test outcome, and next executable action in the pilot checklist or successor handoff. Never assume that old chat status equals deployment status.
