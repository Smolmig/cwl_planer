# Paritätsmatrix und Fachregelinventar (Phase 0, Stand 18.12.2026)

Gehört zu [APP_SHELL_INTEGRATION_PLAN.md](APP_SHELL_INTEGRATION_PLAN.md). Zweck: Nichts aus dem Live-Planer (v1.74.0, `main` `f334b9b3`) geht bei der Ablösung der monolithischen Oberfläche verloren. **Status: Inventar Stufe 1, aus Quelltext, Modul-/Testnamen und Verträgen belegt. Keine Integration, keine Produktänderung.**

**Beleg-Legende:** `C` = Quelltext dieser Zeile gelesen und verifiziert; `N` = aus Modul-, RPC-, Tabellen- oder Testnamen abgeleitet, Regeltext **noch nicht** gelesen (Stufe 2 liest ihn vor der jeweiligen Phase und trägt Sollwerte ein); `T` = durch automatisierten Test in diesem Repo gesichert.
**Shell heute:** `–` nicht vorhanden, `Proto` Prototyp mit Fixtures (kein echter Datenpfad), `Parität` durch Test gegen den Altcode gesichert.

## 0. Bauform des Bestands (C)

- `cloud-app.html` (8205 Zeilen, **188** Funktionen im Inline-Script) mit globalem `state`; `cloud-sync.mjs` (3394 Zeilen, **136** Funktionen) exportiert `window.CWLCloud` (Zeile 1322). Die meiste Planungs-/Sperrlogik ist **inline und nicht als Modul wiederverwendbar**; reine Kerne existieren als Module (`cwl-planning-core.js` `planCwl`, `cwl-stats-core.mjs`, `cwl-goldpass-core.mjs`, `cwl-live-core.mjs`, `cwl-season-core.mjs`, `cwl-group-core.mjs`, `cwl-unified-archive-core.mjs`, `cloud-portable-backup-core.mjs`, `clan-management-core.js`, `cwl-activity-raffle-core.mjs`, `cwl-notification-core.mjs`, `cwl-grind-qualification.mjs`, `cwl-medal-goals.mjs`).
- **Folge für die Integration:** Wiederverwendbare Kerne werden unverändert importiert. Inline-Regeln (Sperren, Snapshots, Entsperren, Roster-Verwaltung, Vorschläge) müssen vor dem Ersatz der Oberfläche in **ein** gemeinsames Modul extrahiert werden, das alte und neue Oberfläche gleichermaßen nutzen (Charakterisierungstest zuerst). Eine zweite Nachbildung im Shell-Paket ist nur für den Prototyp zulässig (siehe 1.).
- Datenwege (C, per Suche belegt): RPCs `cwl_set_plan_lock_checked`, `cwl_submit/preview/resolve/withdraw_plan_suggestion_checked`, `cwl_set_my_alias`, `cwl_touch_presence`, `cwl_*_invite`, `cwl_unblock_clan_member`, `cwl_goldpass_manage`, `cwl_activity_member_manage`, `cwl_grind_*`, `cwl_clan_loyalty_evidence`, `cwl_promotion_attack_evidence`, `cwl_apply_verified_missed_pause`, `cwl_ranked_overview`/`cwl_ranked_player`, Backup-/Restore-RPCs (`cwl_export_owned_backup`, `cwl_restore_*`, `cwl_import_clashperk_enriched_atomic`, …); Tabellen u. a. `cwl_cloud_profiles`, `cwl_clans`, `cwl_clan_memberships`, `cwl_plan_review_state`, `cwl_plan_suggestions`, `cwl_stat_wars`, `cwl_stat_missed`, `cwl_group_archives`, `cwl_goldpass_raffles`, `cwl_clan_management_rules`; Edge Functions `coc-clan-members`, `coc-cwl-status`, `coc-cwl-strategy-beta`, `coc-member-rule-commit`, `coc-player-profile` (Collector: `coc-stats-collector`, `coc-ranked-collector`, `coc-grind-exception`).
- Lokale Schlüssel des Bestands (C): `cwl_planer_mobile_v9` (Offline/Gast-Altdaten), `cwl_planer_ui_v1` (Theme), Auth `sb-<projekt>-auth-token`, `cwl_desktop_sidebar_collapsed`, `cwl_auto_roster_*`, `cwl-member-sort/metric:*`, `cwl-plan-metric:*`. Die Shell nutzt zusätzlich `cwl_planer_ui_v2` und `cwl_planer_guest_v1`.

## 1. Planung, Kader, Einsätze, Sperren (Kern)

| Funktion / Fachregel | Quelle | Beleg | Tests (Auswahl) | Shell heute | Weg / Gate |
|---|---|---|---|---|---|
| Planberechnung `planCwl` | `cwl-planning-core.js` | C | `cwl-planning-core`, `plan-regression`, `cwl-plan-whatif`, `cwl-tactical-rotation-compensation` | Parität (unverändert importiert) | direkt wiederverwenden; Ergebnisgleichheit je Fixture testen |
| Spieler-Snapshot (`playerSnapshot`) | `cloud-app.html:5481` | C, T | `planner-ui-legacy-parity` | Parität | in gemeinsames Modul extrahieren |
| Historische Anzeige (`lineupPlayer`, inkl. archivierter Spieler) | `cloud-app.html:5484` | C, T | `planner-ui-legacy-parity` (Abweichung gefunden und behoben: Shell fand ausgetretene Spieler nicht) | Parität | wie oben |
| Gespielter Präfix, letzter entsperrbarer Tag, „in gesperrtem Tag benutzt“ | `5537–5539` | C, T | `planner-ui-legacy-parity` | Parität | wie oben |
| Entsperren nur letzter Tag, Bestätigung, Vize-Sperre (`unlockDay`, `reviewLockedForVize`) | `6763`, `6225` | C | in Shell-Tests nachgebaut, **kein** Test gegen Altcode | Proto | Charakterisierungstest gegen Alt-Code vor Phase 3 |
| Snapshot-Normalisierung (`normalizeSnapshot`: RH 3–20, Tag normalisiert, Dreisterne-Wert geprüft) | `cloud-app.html` (nahe 5482) | C | – | – (Shell übernimmt ungeprüft) | **Lücke**: bei Extraktion übernehmen |
| Freigabe Plan (`planIsLocked`: `planReview.locked` und Saison aktuell) | `cloud-sync.mjs:128` | C | `cloud-plan-review*`, `cwl-plan-approval-validation` | Proto (Flag) | Quelle bleibt `CWLCloud`; Shell liest nur |
| Plan-Review/Vorschläge (Vize schlägt vor, Owner entscheidet; Drei-Wege, Server-CAS, Offseason) | RPCs `cwl_*_plan_suggestion_checked`, `cwl_set_plan_lock_checked` | N | `cloud-plan-suggestion-three-way`, `cloud-plan-review-server-cycle-cas-v11672`, `cloud-plan-review-role-ux`, `cloud-plan-review-offseason-v11671` | – | Phase 3, Server-Verträge nicht anfassen |
| Lineup speichern (volle Größe, API-bestätigte Aufstellung, Clash übernimmt nach Kriegsende) | `cloud-app.html` Lineup-Modal | C (Größenregel) | `cwl-preparation-lineup`, `cwl-own-lineup-archive`, `cwl-final-round-recovery` | Proto | Phase 3 |
| Roster-Regeln (API-verwaltete Mitglieder, Rejoin, Austritt, Race, Upstream-Guard) | `apiManagedRosterMember`, `cloud-member-rule-*`, Edge `coc-member-rule-commit` | C/N | `cloud-roster-*`, `cloud-member-rule-*`, `cwl-planner-roster-integration` | Proto (Kader editierbar nur lokal) | Phase 3; Server-Merge/Retry unverändert |
| Strategischer Plan / Pilot / Solver | `cwl-strategic-*.mjs`, Edge `coc-cwl-strategy-beta`, `coc-cwl-status` | N | ~25 Dateien `cwl-strategic-*`, `cloud-strategic-*` | – | **keine zweite Implementierung**; Anzeige nur über bestehende Views |
| Einsätze/Vorbereitung/Zwei-Seiten-Krieg/Rotation/Tausch | `cwl-live*.mjs`, `cwl-current-war.mjs` | N | `cwl-preparation-*`, `cwl-two-sided-war-ui`, `cwl-plan-swap-popover-contract`, `cwl-live*` | Proto (Einsätze als Liste) | Phase 3 |
| Postseason / Saisonwechsel / Archiv-Übergang | `cwl-season-lifecycle.mjs`, `cwl-season-core.mjs` | N | `cwl-postseason-*`, `cwl-collector-season-rollover`, `cwl-api-auto-season-rollover` | – | wichtig für Versionswechsel (7.) |
| Manuelle/Offline-Eingabe | `index.html`, `cwl_planer_mobile_v9` | N | `offline-arena-default`, `layout-browser` | Altdatenerkennung (Parität nur Detektion) | Offline-App bleibt bis Phase 8 |

## 2. Statistik (CW/CWL, Ranked, Raid, Aktivität)

| Funktion | Quelle | Beleg | Tests | Shell | Weg |
|---|---|---|---|---|---|
| Kriegsstatistik, Form (V2), Trends, Duelle, TH-Vergleich, Zeitleiste | `cwl-stats-core.mjs` (`computeWarStats`, `computeMemberFormV2`, `computeStatsTimeline`, `computePlayerDuel`, …) | C (Exports) | `cwl-stats*`, `stats-*`, `player-form-*`, `cloud-statistics-v1160-separate-scopes` | Proto: nutzt `buildOverview` (Adapter) | direkt wiederverwenden; Ergebnis je Fixture gegen Alt-Anzeige |
| Statistik-Workspace (4 Reiter, Scope, Datenstand) | `cwl-stats-workspace.mjs/.css`, `cwl-stats.mjs` | N | `stats-workspace*`, `cloud-stats-*` | Proto | Phase 4 |
| Unbekannt ≠ 0 (fehlende Angriffe/Missed) | `cwl-stats-core`, Collector | N (Regel in AGENTS/Verträgen) | `cwl-cwl-missed-unknown-evidence`, `cloud-stats-form-zero-history` | Proto (Lücken in Verlaufslinie) | Pflichttest in Phase 4 |
| Ranked | `cwl-ranked-view.mjs`, RPC `cwl_ranked_*` | N | `ranked-*`, `cloud-ranked-browser` | – | Phase 4 |
| Raid / Aktivität | `cwl-activity-*`, `cwl-grind-raid-*` | N | `cwl-grind-raid-*`, `cwl-activity-*` | – | Phase 4/5 |
| Spielerprofil (Edge `coc-player-profile`), verknüpfte Historie | `cwl-player-linked-history.mjs` | N | `coc-current-player-*`, `player-linked-history-*`, `linked-player-accessible-history` | – | Phase 4 |
| ClashPerk-Import (xlsx/enriched, Quellenabgleich) | `cwl-clashperk-*.mjs` (#492 ändert) | N | `clashperk-*` | – | **erst nach #492**, Statistik-Importtext in `cloud-app.html` (~4858) betroffen |

## 3. Collector, Scheduler, Datenfrische (Schutzbereich)

| Funktion | Quelle | Beleg | Tests | Shell | Weg |
|---|---|---|---|---|---|
| Collector (Krieg/CWL/Roster/Spenden/Ranked/Raid), Rollover, Reconciliation, Checkpoints | Edge `coc-stats-collector`, `coc-ranked-collector`, `coc-grind-exception` (`collector-*.mjs`) | N | `collector-*` (~17 Dateien), `cwl-collector-*` | – (Shell zeigt nur Frische) | **nicht verändern**; Versionswechsel-Nachweis siehe 7. |
| Scheduler | GitHub-Cron `17,47 * * * *` (`collect-war-stats.yml`, `grind-report-notify.yml`), `pg_cron` (`cwl-grind-battle-fast`, `-player-exception`, `-public-refresh`) | C | `collector-independent-cron`, `collector-schedule-roster-health` | – | unverändert; Gesundheitsprüfung vor/nach Release |
| Datenfrische/Quellen | `cwl-stats-source-reconciliation.mjs`, `collector-health-freshness` | N | `collector-health-freshness`, `cloud-stats-load-status` | Proto (simuliert, gekennzeichnet) | echte Quelle nur über bestehende Frischefelder; nie simuliert als echt anzeigen |

## 4. Clanverwaltung, Rollen, Konto

| Funktion | Quelle | Beleg | Tests | Shell | Weg |
|---|---|---|---|---|---|
| Rollen Owner/Vize(Editor)/Beobachter, RLS, Clangrenzen | Server (RLS), `cloud-sync.mjs` | N | `supabase-privileged-rpc-contract`, `cloud-empty-account-isolation`, `restore-auth-schema-compat` | Proto (Rollenmodell lokal, deny-by-default) | Rolle nur aus `CWLCloud`; Shell trifft keine Rechteentscheidung |
| Clanwechsel, mehrere Clans, Einladungen (kopierbar, wiederverwendbar), Block/Unblock | RPC `cwl_*invite*`, `cwl_unblock_clan_member`, `cwl_clan_memberships` | N | `cloud-clan-switch-loading-guard`, `cloud-invite-*`, `cloud-switch-postseason-ux-20261112` | Proto (Wechsel als Einheit) | Phase 6 |
| Clanverwaltung (Loyalität, Beförderungen, CW-Missed, Review-Entscheidungen, Tenure) | `clan-management-*`, RPCs `cwl_clan_loyalty_evidence`, `cwl_promotion_attack_evidence` | N | `clan-management-*` (~17 Dateien) | – (Link/Brücke) | Phase 5; Wiederkehrer-Rang nur aktuell aus API |
| Konto/Alias/Anwesenheit, Abmelden | RPC `cwl_set_my_alias`, `cwl_touch_presence` | N | `cloud-account-audit-workspace`, `cloud-logout-and-account-menu` | Proto | Phase 6 |
| Cross-Clan-Spielerdaten (global vs. tenantprivat) | [CROSS_CLAN_PLAYER_DATA_ARCHITECTURE.md](CROSS_CLAN_PLAYER_DATA_ARCHITECTURE.md) | N | – | – | Vertrag lesen vor jedem Datenzugriff; nie fremde Rohstatistik per RLS öffnen |

## 5. Goldpass- und Grind-Events (Schutzbereich)

| Funktion | Quelle | Beleg | Tests | Shell | Weg |
|---|---|---|---|---|---|
| Goldpass/Auslosung (Regeln, Tickets, Preview, Reveal) | `cwl-goldpass-core.mjs` (`raffleTicketBreakdown`, `rafflePreview`, `sampleRaffle`, …), `cwl-goldpass-view.mjs`, `cwl-raffle-reveal.mjs`, RPC `cwl_goldpass_manage` | C (Exports) | `cwl-goldpass-*`, `cwl-raffle-*` | – (Brücke) | Phase 5; isolierte Testziehung nur TEST |
| Aktivitäts-Kampagne/Qualifikation | `cwl-activity-*`, `cwl-grind-qualification.mjs`, `cwl-medal-goals.mjs` | C (Exports) | `cwl-activity-*`, `cwl-grind-qualification`, `cwl-medal-goals` | – | Phase 5 |
| Grind-Berechnung/Evidenz (Battle, Raid, Spenden), Öffentliche Seite | `cwl-grind-*.mjs`, `grind-obsidian-*`, `grind-public-*`, `grind.html` | N | `cwl-grind-*`, `grind-public-*`, `grind-obsidian-model` | – | **unverändert**; Grind-Seite bleibt eigenständig; Designquelle der Shell |
| Event-Ende | 28.12.2026 20:00 MEZ (Nutzerangabe) | – | – | – | Release-Sperre siehe 7. |

## 6. Backup, Restore, Import, Altdaten

| Funktion | Quelle | Beleg | Tests | Shell | Weg |
|---|---|---|---|---|---|
| Portabler Cloud-Export/Restore (Vertrag, Zeilen-/Byte-Limits, Witness, Multi-Clan, Plan-Recovery) | `cloud-portable-backup-*.mjs`, [CLOUD_PORTABLE_BACKUP_CONTRACT.md](CLOUD_PORTABLE_BACKUP_CONTRACT.md) | C (Exports) | `cloud-portable-*`, `cloud-pristine-*`, `cloud-witnessed-missing-history`, `backup-dump-validation`, `encrypted-backup-*` | – (Brücke) | Phase 5; Vertrag unverändert |
| Notfall-/Profil-Backup | `cloud-backups.mjs` | N | `cloud-emergency-backup`, `cloud-backup-central-entry` | – | Phase 5 |
| Offline-Altdatenübernahme | `cwl_planer_mobile_v9` | C | `planner-ui-*` (Detektion, Übernahme per Klick, Byte-Gleichheit) | Parität (Proto) | bleibt Phase 8 vor Abschaltung der Offline-App |
| Gast-Entwurf | `planner-ui/guest-store.mjs` | C, T | `planner-ui-*` | umgesetzt (Vertrag) | – |

## 7. Gastmodus, Hilfe, Einstellungen, PWA, Updates

| Funktion | Quelle | Beleg | Tests | Shell | Weg |
|---|---|---|---|---|---|
| Gast (heute: lokaler Planer in `cloud-app.html`) | Inline | N | `cloud-startup-gate`, `cloud-empty-account-isolation` | Proto (Gast-Entwurf, Tag-Lookup per Fixture) | echter Roster-Proxy fehlt (#356) |
| Hilfe, Installationsanleitung, Update-Verlauf, Einstellungen/Themes | `view-help/install/updates/settings/more-settings`, `cloud-release-history.mjs` | C (Views) | `cloud-more-help-subpage`, `cloud-install-guide`, `cloud-public-update-history`, `cloud-theme-default-browser` | Proto (neue Hilfe, Themes) | Phase 6; Update-Verlauf muss vollständig bleiben |
| Service Worker/Cache | `service-worker.js` | C | `cloud-pwa-install` | – | **Pflicht**: neue Shell-Module in die `cloudModule`-Netzwerkliste (Regex, sonst Cache-First = veraltete Module) |
| Modul-Cache-Busting | `?v=1.74.0` an Importen (`cloud-app.html`, `cloud-sync.mjs`) | C | `versioning`, `cloud-semver-policy` | – | Shell-Module gleich behandeln |
| TEST≠LIVE-Abweichungen | `scripts/staging/parity.cjs` (#495) | N | `staging-parity` | – | Shell-Dateien müssen byte-identisch in TEST/LIVE sein; keine Umgebungskonstanten |

## 8. Offene Befunde dieser Stufe

1. Prototyp-Nachbildung der Sperrregeln ist **doppelt** zum Altcode: Parität jetzt per Quelltext-Test gesichert, Ablösung durch gemeinsames Modul ist Gate für Phase 3.
2. Snapshot-Normalisierung des Altcodes fehlt in der Shell (Gate Phase 3).
3. `unlockDay`/Vize-Sperre: Regel im Altcode gelesen, aber (noch) kein Test gegen den Altcode.
4. Regeltexte der Zeilen mit `N` sind **nicht** gelesen; vor jeder Phase wird die zugehörige Zeile auf `C` gehoben und um unabhängig definierte Sollwerte ergänzt.
5. In TEST ersetzt `build.cjs` den Auth-Speicherschlüssel; die Start-Splash-Prüfung in `cloud-app.html` nutzt den projektbezogenen Schlüssel der Altlogik. Mögliche TEST≠LIVE-Abweichung beim Rückkehrer-Splash, in #495/#493 bestätigen.
