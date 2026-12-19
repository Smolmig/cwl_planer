# Paritätsmatrix und Fachregelinventar (Phase 0, Stand 18.12.2026)

Gehört zu [APP_SHELL_INTEGRATION_PLAN.md](APP_SHELL_INTEGRATION_PLAN.md). Zweck: Nichts aus dem Live-Planer (v1.74.0, `main` `f334b9b3`) geht bei der Ablösung der monolithischen Oberfläche verloren. **Status: Stufe 1 (alle Bereiche, aus Quelltext/Modul-/Testnamen) und Stufe 2 für Planung/Sperren/Snapshots/API-Planungssperren (Regeltext gelesen, Sollwerte per Test). `cloud-app.html` ist unverändert; keine Integration, keine Produktänderung.**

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
| Snapshot-Felder, Normalisierung (RH 3–20, Tag, Stärke inkl. `verylow`) | `playerSnapshot`, `normalizeSnapshot(s)` | C, T | `cwl-plan-rules-parity` gegen Originalfunktionen | **Eine Implementierung** in `cwl-plan-rules.js`; Shell nutzt sie | `cloud-app.html` ruft nach Basis-Pinning dieselben Funktionen auf (Phase 3) |
| Historische Anzeige `lineupPlayer` (gesperrter Tag zeigt Snapshot; ausgetretene Spieler lösbar) | `cloud-app.html:5484` | C, T | `cwl-plan-rules-parity` | wie oben | wie oben |
| Gespielter Präfix, letzter entsperrbarer Tag, „in gesperrtem Tag benutzt“, Anzahl | `5536–5539` | C, T | `cwl-plan-rules-parity` (8 Layouts × 2 Tagezahlen) | wie oben | wie oben |
| Tag bestätigen: nur nächster spielbarer Tag, gespielte Tage bearbeitbar („Gespielte Aufstellung ändern“), genau `slots` Spieler, Snapshots bleiben beim Bearbeiten erhalten, laufender API-Krieg nicht manuell bestätigbar, Vize bei freigegebenem Plan gesperrt | Tageskarte `5822`, `openLineupModal 6621`, `modalSave 8036` | C, T | `cwl-plan-rules-parity` (unabhängige Sollwerte), Shell-Browsertest (Dialog 14/15 gesperrt, 15/15 speicherbar) | wie oben; **Fund behoben:** Shell hatte weder Aufstellungs-Dialog noch Bearbeiten gespielter Tage | Phase 3 |
| Entsperren: nur letzter bestätigter Tag, Bestätigungsdialog (Line-up wird entfernt, spätere offene Tage neu berechnet), Vize-Sperre | `unlockDay 6763`, `reviewLockedForVize 6225` | C, T | `cwl-plan-rules-parity`, Shell-Browsertest | wie oben | Phase 3 |
| API-bestätigte Aufstellung (laufender/beendeter Krieg, nur lesende Planungssperre, Saison-Fenster 0–1 Monat, Größe/Duplikate/unbekannte Tags) | `confirmedCwlPlanningLocks 5550` | C, T | `cwl-plan-rules-parity` (9 Fälle + Randfälle gegen Originalcode) | Regel im Modul; Shell zeigt den Zustand „in Clash fix“ **noch nicht** | Phase 3 (braucht `cwlLive` aus `CWLCloud`) |
| Freigabe Plan (`planIsLocked`: `planReview.locked` und Saison aktuell) | `cloud-sync.mjs:128` | C | `cloud-plan-review*`, `cwl-plan-approval-validation` | Proto (Flag) | Quelle bleibt `CWLCloud`; Shell liest nur |
| Plan-Review/Vorschläge (Vize schlägt vor, Owner entscheidet; Drei-Wege, Server-CAS, Offseason) | RPCs `cwl_*_plan_suggestion_checked`, `cwl_set_plan_lock_checked` | C+T (Client-Gates; Server-RPC nur gelesen) | `cloud-plan-suggestion-three-way`, `cloud-plan-review-server-cycle-cas-v11672`, `cloud-plan-review-role-ux`, `cloud-plan-review-offseason-v11671` | – | Phase 3, Server-Verträge nicht anfassen |
| Roster-Regeln (API-verwaltete Mitglieder, Rejoin, Austritt, Race, Upstream-Guard) | `apiManagedRosterMember`, `cloud-member-rule-*`, Edge `coc-member-rule-commit` | C/N | `cloud-roster-*`, `cloud-member-rule-*`, `cwl-planner-roster-integration` | Proto (Kader editierbar nur lokal) | Phase 3; Server-Merge/Retry unverändert |
| Strategischer Plan / Pilot / Solver | `cwl-strategic-*.mjs`, Edge `coc-cwl-strategy-beta`, `coc-cwl-status` | N | ~25 Dateien `cwl-strategic-*`, `cloud-strategic-*` | – | **keine zweite Implementierung**; Anzeige nur über bestehende Views |
| Einsätze/Vorbereitung/Zwei-Seiten-Krieg/Rotation/Tausch | `cwl-live*.mjs`, `cwl-current-war.mjs` | C+T (Rotation/Verfügbarkeit; Live-Teil `cwl-live*` nicht gelesen) | `cwl-preparation-*`, `cwl-two-sided-war-ui`, `cwl-plan-swap-popover-contract`, `cwl-live*` | Proto (Einsätze als Liste) | Phase 3 |
| Postseason / Saisonwechsel / Archiv-Übergang | `cwl-season-lifecycle.mjs`, `cwl-season-core.mjs` | N | `cwl-postseason-*`, `cwl-collector-season-rollover`, `cwl-api-auto-season-rollover` | – | wichtig für Versionswechsel (7.) |
| Manuelle/Offline-Eingabe | `index.html`, `cwl_planer_mobile_v9` | N | `offline-arena-default`, `layout-browser` | Altdatenerkennung (Parität nur Detektion) | Offline-App bleibt bis Phase 8 |

## 2. Statistik (CW/CWL, Ranked, Raid, Aktivität)

| Funktion | Quelle | Beleg | Tests | Shell | Weg |
|---|---|---|---|---|---|
| Kriegsstatistik, Form (V2), Trends, Duelle, TH-Vergleich, Zeitleiste | `cwl-stats-core.mjs` (`computeWarStats`, `computeMemberFormV2`, `computeStatsTimeline`, `computePlayerDuel`, …) | C (Exports) | `cwl-stats*`, `stats-*`, `player-form-*`, `cloud-statistics-v1160-separate-scopes` | Proto: nutzt `buildOverview` (Adapter) | direkt wiederverwenden; Ergebnis je Fixture gegen Alt-Anzeige |
| Statistik-Workspace (4 Reiter, Scope, Datenstand) | `cwl-stats-workspace.mjs/.css`, `cwl-stats.mjs` | C+T (Anzeigeregeln; Workspace-Layout nicht) | `stats-workspace*`, `cloud-stats-*` | Proto | Phase 4 |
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
| Automatischer Roster-Abgleich (Alt-App) | `cloud-sync.mjs` `maybeAutoRoster`, `isAutoRosterEnabled`, Intervall 15 min | C+T | `planner-ui-core` „auto roster policy behaves like the executed old maybeAutoRoster“: **führt die Originalfunktion aus** und vergleicht 65536 Zustände (Klan, Anmeldung, Cloud aktiv, API-Clan, manueller Notfall, Rolle, Aus-Schalter, online, versteckt, beschäftigt, gesperrt, ungespeichert, speichert, Drossel, force) mit der Policy; späte Antworten nur bei gleichem Clan/Epoche/Rolle; Mutationen erkannt | `autoRosterPolicy` (fail-closed: fehlende Werte ⇒ kein Lauf), `createAutoRosterChecks` (Drossel je Clan), `sameAutoRosterScope` in `planner-ui/data-status.mjs`; Shell-`refresh()` mit **Inflight-Guard** je Modus/Clan-Kontext und Scope-Prüfung (Browser-Test, Mutationen erkannt) | Regeln gleich; Anbindung erst Phase 3. Manueller Abgleich der Alt-App hat **keine** Client-Sperre; Shell-Schutz 30 s/10 s ist reiner Doppelklickschutz und **kein** Nachweis gegen parallele Aufrufe (dafür der Inflight-Guard) |
| Datenfrische/Quellen | `cwl-stats-source-reconciliation.mjs`, `collector-health-freshness` | N | `collector-health-freshness`, `cloud-stats-load-status` | Proto (simuliert, gekennzeichnet) | echte Quelle nur über bestehende Frischefelder; nie simuliert als echt anzeigen |

## 4. Clanverwaltung, Rollen, Konto

| Funktion | Quelle | Beleg | Tests | Shell | Weg |
|---|---|---|---|---|---|
| Rollen Owner/Vize(Editor)/Beobachter, RLS, Clangrenzen | Server (RLS), `cloud-sync.mjs` | N | `supabase-privileged-rpc-contract`, `cloud-empty-account-isolation`, `restore-auth-schema-compat` | Proto (Rollenmodell lokal, deny-by-default) | Rolle nur aus `CWLCloud`; Shell trifft keine Rechteentscheidung |
| Clanwechsel, mehrere Clans, Einladungen (kopierbar, wiederverwendbar), Block/Unblock | RPC `cwl_*invite*`, `cwl_unblock_clan_member`, `cwl_clan_memberships` | C+T (Einladungs-Gates; Clanwechsel-Ladeschutz nicht) | `cloud-clan-switch-loading-guard`, `cloud-invite-*`, `cloud-switch-postseason-ux-20261112` | Proto (Wechsel als Einheit) | Phase 6 |
| Clanverwaltung (Loyalität, Beförderungen, CW-Missed, Review-Entscheidungen, Tenure) | `clan-management-*`, RPCs `cwl_clan_loyalty_evidence`, `cwl_promotion_attack_evidence` | C+T (Anzeigeregeln; Bewertung im Kernmodul) | `clan-management-*` (~17 Dateien) | – (Link/Brücke) | Phase 5; Wiederkehrer-Rang nur aktuell aus API |
| Konto/Alias/Anwesenheit, Abmelden | RPC `cwl_set_my_alias`, `cwl_touch_presence` | N | `cloud-account-audit-workspace`, `cloud-logout-and-account-menu` | Proto | Phase 6 |
| Cross-Clan-Spielerdaten (global vs. tenantprivat) | [CROSS_CLAN_PLAYER_DATA_ARCHITECTURE.md](CROSS_CLAN_PLAYER_DATA_ARCHITECTURE.md) | N | – | – | Vertrag lesen vor jedem Datenzugriff; nie fremde Rohstatistik per RLS öffnen |

## 5. Goldpass- und Grind-Events (Schutzbereich)

| Funktion | Quelle | Beleg | Tests | Shell | Weg |
|---|---|---|---|---|---|
| Goldpass/Auslosung (Regeln, Tickets, Preview, Reveal) | `cwl-goldpass-core.mjs` (`raffleTicketBreakdown`, `rafflePreview`, `sampleRaffle`, …), `cwl-goldpass-view.mjs`, `cwl-raffle-reveal.mjs`, RPC `cwl_goldpass_manage` | C (Exports) | `cwl-goldpass-*`, `cwl-raffle-*` | – (Brücke) | Phase 5; isolierte Testziehung nur TEST |
| Aktivitäts-Kampagne/Qualifikation | `cwl-activity-*`, `cwl-grind-qualification.mjs`, `cwl-medal-goals.mjs` | C (Exports) | `cwl-activity-*`, `cwl-grind-qualification`, `cwl-medal-goals` | – | Phase 5 |
| Grind-Berechnung/Evidenz (Battle, Raid, Spenden), Öffentliche Seite | `cwl-grind-*.mjs`, `grind-obsidian-*`, `grind-public-*`, `grind.html` | C (nur Qualifikations-Engine gelesen) | `cwl-grind-*`, `grind-public-*`, `grind-obsidian-model` | – | **unverändert**; Grind-Seite bleibt eigenständig; Designquelle der Shell |
| Event-Ende | 28.12.2026 20:00 MEZ (Nutzerangabe) | – | – | – | Release-Sperre siehe 7. |

## 6. Backup, Restore, Import, Altdaten

| Funktion | Quelle | Beleg | Tests | Shell | Weg |
|---|---|---|---|---|---|
| Portabler Cloud-Export/Restore (Vertrag, Zeilen-/Byte-Limits, Witness, Multi-Clan, Plan-Recovery) | `cloud-portable-backup-*.mjs`, [CLOUD_PORTABLE_BACKUP_CONTRACT.md](CLOUD_PORTABLE_BACKUP_CONTRACT.md) | C (Exports) | `cloud-portable-*`, `cloud-pristine-*`, `cloud-witnessed-missing-history`, `backup-dump-validation`, `encrypted-backup-*` | – (Brücke) | Phase 5; Vertrag unverändert |
| Notfall-/Profil-Backup | `cloud-backups.mjs` | C (Quelltext `cloud-backups.mjs` gelesen) | `cloud-emergency-backup`, `cloud-backup-central-entry` | – | Phase 5 |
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

## 8a. Stufe 2c – Regeln aus Altcode gelesen (18.12., Teilreview-Auftrag)

Neu belegt (C) und, wo ausführbar, per Test gegen die **ausgeführten** Originalfunktionen gesichert (T). Keine zweite Implementierung von Serverlogik.

| Bereich | Sollwerte aus dem Altcode | Gemeinsames Modul / Port | Test |
|---|---|---|---|
| Vorschläge/Freigabe (Client) | Freigeben/Wieder öffnen nur Owner (`togglePlanLock`); Vorschlag einreichen nur Vize, nur bei freigegebenem Plan und offenem Entwurf (`submitPlanSuggestion`); Zurückziehen Owner+Vize, Übernehmen/Ablehnen nur Owner (`decidePlanSuggestion`); in der Pause nach bestätigter CWL gesperrt („Diese CWL ist beendet…“); Fehlertexte je RPC-Code (`reviewRpcError`) | `cwl-plan-rules.js`: `approveGate`, `submitSuggestionGate`, `decideSuggestionGate`, `reviewErrorMessage`; unbekannter Zustand = gesperrt (fail-closed) | `tests/cwl-review-rules-parity.test.cjs` (führt die Originalfunktionen mit Stubs aus; Mutation erkannt) |
| Vorschläge (Server) | Drei-Wege-Merge `base/draft/live`, Konflikt `suggestion_field_conflict`, Basisverlust `suggestion_base_unavailable`, geschützte Historie `played_days_changed` (locks/archives/archivedMembers), strategische Pläne `suggestion_strategic_outdated`, Zyklus/Saison `stale_plan_cycle`/`cwl_season_finished`, Vorschau Pflicht vor Übernahme | **bleibt in den RPCs** (Migration `20261208225208_plan_suggestion_three_way.sql`); Shell ruft nur die bestehenden `*_checked`-RPCs mit Zykluspaket (`p_expected_cycle`, `p_expected_season`) und `p_expected_profile` nach Vorschau | Test stellt sicher, dass das Modul keine Merge-/CAS-Logik enthält; DB-Verhalten nicht in diesem Paket geprüft |
| Roster (Client) | API-Clan ⇒ Kader von Clash verwaltet (`manualRosterRestricted`), nur Notfallbearbeitung hebt das auf; Mitglieder mit Tag + `cocOrder` und nicht `former` sind API-verwaltet (nicht löschbar); 3★ nur ohne API-Clan manuell; Entfernen: Sammelsperre bei API-Mitglied oder gesperrtem Plan (Vize), sonst Archivierung bei Einsatz in gespieltem Tag, sonst Löschen | `cwl-plan-rules.js`: `manualRosterRestricted`, `apiManagedRosterMember`, `manualStrengthAllowed`, `removeMembers` (rein, mutiert nicht) | `tests/cwl-roster-rules-parity.test.cjs` (führt die Originale aus, alle Rollen-/Zustandskombinationen) |
| Datenstand/Auto-Abgleich | siehe Abschnitt 3 | `planner-ui/data-status.mjs` | `planner-ui-core` (Zustandsmatrix 65536 gegen ausgeführtes `maybeAutoRoster`) |
| Backup (Cloud-Sicherungspunkte) | letzte 5 `cwl_profile_snapshots` je Clan; Download für alle mit Zugriff, **Wiederherstellen nur Owner**; vor Restore `ensureSaved`, zweistufige Bestätigung inkl. exakter Clanname, Scope-/Revisionsprüfung, RPC `cwl_restore_profile_snapshot` mit `p_expected_revision`; gültig nur mit `members`, `locks`, `archives`; Sicherung enthält nur den Planstand (keine Statistik, keine Zugänge) | Port bleibt `cloud-backups.mjs` (nicht duplizieren) | noch kein Shell-Anschluss; vorhandene Tests `cloud-emergency-backup`, `cloud-backup-central-entry` |
| Grind-Qualifikation | `evaluateGrindQualification` (`cwl-grind-qualification.mjs`): Kategorien je Domäne, Pflicht-/Mindestanzahl optionaler Kategorien, Bonus nur mit expliziter, begrenzter Policy (1–20 Lose, Obergrenze, keine Standardwerte), fehlende Belege = „unbekannt“ (nie als erfüllt/nicht erfüllt gezählt), manuelle Marken Discord/Abstimmung | Shell importiert das Modul; **keine** eigene Auswertung | vorhandene `cwl-grind-*`-Tests; Shell-Anschluss Phase 5 |

## 8b. Stufe 2d – Einsätze/Rotation, Statistik-Darstellung, Clanverwaltung, Goldpass (18.12., Koordinatorauftrag)

Regeln aus `cloud-app.html` ins gemeinsame Modul `cwl-plan-rules.js` übernommen (rein, ohne Mutation) und jeweils gegen die **ausgeführten** Originalfunktionen getestet; Mutationen wurden erkannt. `cloud-app.html` bleibt unverändert (Delegation erst nach Basis-Pinning).

| Bereich | Übernommene Regeln | Modul | Test (gegen Originale ausgeführt) |
|---|---|---|---|
| Einsätze/Rotation/Verfügbarkeit | `effectiveStatus`, Restverfügbarkeit (`futureEligibilityCount`), Fairness-Score, Rotationsspanne (`rotationStats`, `null` ohne rotierende Spieler), Gewichtungs- und Zieltage-Label, Erst-ab/Raus-ab-Validierung samt Status-Reset (bis Tag 7, wie Alt-App), Duplikatnamen mit Tag, stabile Sortierung inkl. Archiv | `cwl-plan-rules.js` | `tests/cwl-rotation-rules-parity.test.cjs` (5/7 Tage, 4×4×10 Verfügbarkeitskombinationen, beide Setter) |
| Statistik-Darstellung (unbekannt ≠ 0) | Metrikwahl (`memberMetric`, `memberFormMode`), Metrikwert nie 0 bei fehlender/historischer/niedrigstufiger Evidenz, 3★-Quote nur aus belegten Angriffen, CWL-Fortschritt je Spieler (ausgeführt/offen/**ungeklärt**/verpasst nur bei beendetem Krieg, nicht eindeutige Tags nicht zuordenbar) | `cwl-plan-rules.js` (Berechnung selbst bleibt `cwl-stats-core.mjs`, wird unverändert importiert) | `tests/cwl-stats-display-rules-parity.test.cjs` (400 zufällige CWL-Zustände, gesicherte Fälle ungeklärt/verpasst/Duplikat-Tag) |
| Clanverwaltung (Anzeige-Regeln) | offene Fälle (nicht quittiert/ausgenommen) und Zeilenzusammenfassung (Rang unklar, Nachweise offen, Kriterien nicht erreicht, keine Empfehlung ohne Beleg) | `cwl-plan-rules.js`; Beförderungs-/Loyalitätsbewertung bleibt `clan-management-core.js` (nicht kopiert) | `tests/cwl-clan-goldpass-rules-parity.test.cjs` (>1000 Zustände, mind. 10 verschiedene Ergebnisse) |
| Goldpass/Aktivitätsauslosung | Zugriff nur Owner **mit** API-Clan, sonst `null` (fail-closed bei unbekanntem Zustand); Tickets/Vorschau/Ziehung bleiben in `cwl-goldpass-core.mjs` (Mindestleistung, Discord, Veranstalter, vergessene Angriffe, Gesamtsterne-Konsistenz, ungleichverteilungsfreie Zufallsziehung) | `cwl-plan-rules.js` (`goldpassAccess`) | derselbe Test; Test stellt sicher, dass kein Ticket-/Ziehungscode kopiert wird |

Noch `N`: Postseason/Saisonwechsel, strategischer Plan/Solver (nur Anzeige über bestehende Views, keine Neuimplementierung), Ranked/Raid/Spielerprofil/verknüpfte Historie, ClashPerk-Import (wartet auf #492), Collector-Verhalten, Clanwechsel/Einladungen, Konto/Alias, Cross-Clan-Daten (Vertrag), Gastmodus der Alt-App, Offline-App. Für Statistik, Ranked, Raid und Goldpass gilt: Rechenlogik liegt bereits in importierbaren Modulen; die Shell darf nur diese importieren. Offene Prüfung vor Phase 4/5: Welche Anzeigefunktionen (`memberPerformance`, `memberCompactPerformance`) die Shell nachbauen muss; sie erzeugen HTML und werden nicht ins Regelmodul übernommen, sondern als Shell-Komponenten mit Sollwerten (Texte, Töne, „vorläufig“-Kennzeichnung) per Browsertest gegen die Alt-App gehalten.

Noch `N` (Regeltext nicht gelesen): Einsätze/Zwei-Seiten-Krieg/Rotation, Postseason, strategischer Plan, Statistik-Workspace/Ranked/Raid/Profil, Clan-Tools (Clanverwaltung), Clanwechsel/Einladungen, Konto, Collector-Verhalten, Gastmodus der Alt-App, Goldpass.

## 8c. Stufe 2e – Einladungen/Zugang, Ranked/Raid/Profil, Gastmodus (19.12.)

| Bereich | Befund (C) | Modul / Port | Test |
|---|---|---|---|
| Einladungen/Zugang (Clanwechsel-Teil) | Einladen nur Owner/Vize; Einmal-Link 7 Tage, Gruppenlink mit optionaler Bezeichnung (≤ 60, leer = keine); Code 12 Zeichen = benannte Einladung, 24 = Gruppenlink (`cwl_redeem_named_invite` / `cwl_redeem_reusable_invite`); Ingame-Name 1–60; Entsperren: Owner jederzeit, Vize nur die eigene Sperre eines Beobachters. **Abweichung (strenger):** ohne bekannte eigene Nutzer-ID entsperrt ein Vize nie (Altcode verglich `undefined===undefined`). Mitgliedschaft, Ablauf und Sperren entscheiden die RPCs. | `cwl-plan-rules.js`: `isInviteCode`, `createInviteGate`, `joinInviteGate`, `unblockGate` | `tests/cwl-invite-rules-parity.test.cjs` (führt `createInvite`, `joinInvite`, `unblockAccessMember` aus) |
| Ranked / Raid / Spielerprofil / verknüpfte Historie | **Keine Inline-Rechenlogik in `cloud-app.html`.** Ranked-Ansicht ist eine Fabrik `createRankedView({root, sb, context, readRanked, onProfile, onSeason})`, geladen vom Statistik-Workspace (`cwl-stats.mjs`, versionierter Import); Aktivitätsansichten sind Fabriken `createActivityMemberView/CampaignView({root, getContext, api})`. | Shell mountet die **bestehenden** Fabriken in einen eigenen Container und liefert nur die Ports (`root`, `context`, Lese-/API-Funktionen des Bestands-Clients). Keine Nachbildung. | kein Portierungstest möglich ohne Cloud-Client; Anbindung in Phase 4/5 per Browsertest gegen TEST-Daten |
| Gastmodus der Alt-App | Lokaler Planer in `cloud-app.html` (Browser-Speicher `cwl_planer_mobile_v9`); die Shell ersetzt ihn **bewusst** durch den freigegebenen Gast-Entwurf (`cwl_planer_guest_v1`, Nutzerentscheidung 18.12., keine Cloud, kein Gastbackup, keine Auto-Übernahme); Altdaten werden erkannt und per Übernahme-Dialog (nur Mitglieder) angeboten | siehe `docs/GUEST_DRAFT_CONTRACT.md` | `planner-ui-core`/`planner-ui-browser` Gast-Tests |

Noch `N`: Postseason/Saisonwechsel (`cwl-season-lifecycle.mjs`), strategischer Plan (nur Anzeige), Collector-Verhalten, ClashPerk-Import (#492), Konto/Alias (nur RPC `cwl_set_my_alias`, Name trimmen; Länge entscheidet die DB), Cross-Clan-Vertrag, Offline-App.

## 9. Ansichtsabdeckung: jede Altansicht muss in der Shell auf echten Daten landen (Gate, 19.12.2026)

Olivers Vorgabe (19.12.): vollständige Funktionsgleichheit und tatsächliche Integration **aller** bestehenden Ansichten. Am Ende bleibt keine Ansicht nur auf Fixtures oder im Altpfad. `tests/shell-view-coverage.test.cjs` erzwingt, dass jede `#view-*` aus `cloud-app.html` in dieser Tabelle steht und einen gültigen Status hat. Status: `Keine Shell-Ansicht` (nur Listeneintrag oder noch nichts), `Fixture` (Shell-Ansicht nur mit Demodaten), `Adapter` (echte Daten, Parität noch nicht belegt), `Integriert` (echte Daten, Paritätstest gegen die Altansicht grün), `Abgenommen` (Praxisabnahme durch Oliver). 

**Entscheidung 19.12. (lokales Profil, Koordinator):** Die bestehende App lässt das lokale Profil ohne Konto vollständig bearbeiten. Die Shell bildet es als Rolle `Gast` mit `localProfile: true` ab und gleicht die Rechte rein an die bestehende App an (Plan bestätigen/entsperren und Kader bearbeiten erlaubt). Die bestehende App kennt keine Cloud-Gast-Rolle (nur Eigentümer, Vize, Beobachter und das lokale Profil); ein Gast mit fremdem Clan existiert nur in der Vorschau-/Fixture-Quelle und behält dort die beschlossenen Sperren (gesperrte Statistik, kein Schreiben). Das Flag `localProfile` wirkt nur für die Rolle Gast und ist in Entwürfen immer ausdrücklich `false`; ein Gast-Entwurf wird in der angebundenen Ansicht nie über das Profil gelegt oder gespeichert. Umgesetzt in `planner-ui/permissions.mjs` (`canPlanEdit`/`planEditable`), Test `Rechte: lokales Profil …`.

**Abschlusskriterium Phase 8:** jede Zeile `Integriert` oder `Abgenommen`; Altpfad erst danach, nur auf Olivers Ja und ohne Löschen im selben Schritt.

| Altansicht | Ziel in der Shell | Status | Nächster Schritt |
|---|---|---|---|
| `view-plan` | Plan | Adapter | Belegt auf echter Seite (Chromium, TEST-Daten): die Shell zeigt den Plan der bestehenden App (`CWLLegacy.getPlan()`, keine eigene Berechnung) für 1–7 Tage, inklusive API-Krieg-Sperre und Rotation; Review-Befunde P1-1 bis P2-10 behoben. Nicht belegt: strategischer Plan, Cloud-Rollen gegen echte Cloud, echte Geräte. Schreiben:  Tag bestätigen und entsperren über `CWLLegacy.commands` mit demselben Speicherweg wie die Knöpfe (Sperre, Snapshots und Folgetage identisch), Rollen-Sperren (Beobachter, freigegebener Plan für Vize). Offen: Vorschläge/Review, Anzeigevergleich |
| `view-members` | Kader | Adapter | Lesen belegt (folgt Änderungen live); Schalter Dabei/Fix über `CWLLegacy.commands.updateMember` wie die Checkboxen (Teilnahme aus lässt Fix unverändert, wie im Altcode; Shell setzt Fix nicht mehr zurück). Offen: weitere Felder (Rotation, Zieltage, Status je Tag), API-verwaltete Mitglieder, Reihenfolge, Hinzufügen/Entfernen |
| `view-summary` | Einsätze | Adapter | Zähler aus derselben Plan-Datenstrecke; Anzeigevergleich und Aktionen offen (Regeln im Modul belegt) |
| `view-stats` | Statistik (4 Reiter) | Fixture | Adapter Statistik/Ranked/Raid/Aktivität, ClashPerk-Import (#492) |
| `view-clan-management` | Clan-Tools → Clanverwaltung | Fixture | Adapter Clanverwaltung (Zeilenregeln im Modul belegt) |
| `view-account` | Clan & Konto | Fixture | Adapter Konto, Einladungen, Rollen |
| `view-settings` | Einstellungen | Fixture | Adapter Grunddaten, Profile, Darstellung |
| `view-more-settings` | Einstellungen (Unterseiten) / Mehr → Backup | Keine Shell-Ansicht | Backup-Ansicht mit bestehenden Backup-Funktionen |
| `view-more` | Mehr | Fixture | Einträge auf echte Ansichten verdrahten |
| `view-help` | Hilfe | Fixture | Inhalte gegen die Alt-Hilfe abgleichen |
| `view-install` | Hilfe → Installation | Keine Shell-Ansicht | Installationshilfe als Hilfethema |
| `view-updates` | Mehr → Update-Verlauf | Keine Shell-Ansicht | Lazy-Load von `cloud-release-history.mjs` |
| `view-archive` | Mehr → CWL-Archiv | Keine Shell-Ansicht | Archivansicht auf echten Daten |
| `view-cwl-season` | Plan/Archiv (Saisonansicht) | Keine Shell-Ansicht | Zuordnung klären, Saisonansicht übernehmen |
| `view-goldpass` | Mehr → Goldpass | Keine Shell-Ansicht | Goldpass-Ansicht (Regeln im Modul belegt) |
| `view-activity-goldpass` | Mehr → Goldpass (Aktivität) | Keine Shell-Ansicht | zusammen mit Goldpass |

## 8. Befunde (Stand Stufe 2 Plan/Sperren)

**Delta-Review GPT 18.12. (Head `9cb2743f`) abgearbeitet:** (P1) Aufstellungs-Dialog bietet wieder den Kandidatenumfang der alten App (`renderModalList`): alle aktuellen Mitglieder auch ohne CWL-Anmeldung, archivierte Mitglieder (dedupliziert), bereits gewählte reine Snapshot-Spieler, Statuszeile und Suche; Browser-Regression mit nicht angemeldetem und archiviertem Spieler außerhalb des Presets inkl. Speichern, stabilen Snapshots und erneutem Speichern (gegen den alten Stand nachweislich rot). Die Solver-Auswahl blieb unverändert. (P2) `cwl-plan-rules.js` ist fail-closed: unbekannte/ungültige IDs, ungültige Teamgröße (nur 1–50), ungültige Tage/Tagesindex, leere Aufstellung, Entsperren eines nicht gespielten Tages werden abgelehnt; gültige Altregeln, archivierte und Snapshot-Only-Spieler des eigenen gespielten Tags bleiben zulässig; Eingabeprofil wird nie verändert (Negativtests rot gegen den alten Stand, dann grün). **Nachtrag (Review Head `e8a2268c`):** Auflösung nur über eigene, einfache Snapshot-Einträge des jeweiligen Tages; geerbte Eigenschaften (`constructor`, `toString`, `__proto__`, …) sind weder Spieler noch Snapshot, `normalizeSnapshots` legt eigene Einträge ohne Prototypänderung an (Negativtest gegen den Vorgänger-Head rot, dann grün).

Behoben im Shell-Paket (jeweils mit Test): (1) Prototyp-Nachbildung der Sperrregeln ersetzt durch das gemeinsame Modul `cwl-plan-rules.js`, gegen die Originalfunktionen aus `cloud-app.html` charakterisiert (Mutationen werden erkannt). (2) Ausgetretene Spieler wurden in gespielten Aufstellungen nicht aufgelöst. (3) Aufstellungs-Dialog („genau `slots` Spieler“) und „Gespielte Aufstellung ändern“ fehlten. (4) Die Stärke `verylow` („Normal kein 3★“) wurde im Gast-Speicher und bei der Altbackup-Übernahme stillschweigend zu `unknown` — Datenverlust, behoben. (5) Dialog-/Füll-Animationen und Eintrittsbewegung auf die Grind-Obsidian-Werte angeglichen (Test).

Offen / Gates:
1. `cloud-app.html` ruft die Regeln noch **inline** auf; Umstellung auf `cwl-plan-rules.js` (mechanische Delegation) erfolgt nach Basis-Pinning, damit keine Konflikte mit #492/#445 entstehen. Bis dahin sichert der Parity-Test, dass beide Seiten identisch bleiben.
2. Shell zeigt den Zustand „Aufstellung in Clash fix“ (API) noch nicht; Regel ist im Modul, Datenanschluss ist `cwlLive` aus `CWLCloud` (Phase 3).
3. Die Altbackup-Übernahme der Shell übernimmt nur Mitglieder (keine gespielten Tage, keine archivierten Mitglieder, keine weiteren Profile); in der Oberfläche als bewusste Grenze zu kennzeichnen und vor Phase 8 zu klären.
4. **Service-Worker-Befund (Test `cloud-sw-module-coverage`):** 15 vom Cloud-App geladene Dateien (u. a. `cwl-season-core.mjs`, `cwl-group-core.mjs`, `cwl-plan-whatif.js`, `clan-management-core.js`) fehlen in der Netzwerk-Regex des `service-worker.js`; mehrere Importe sind zudem auf alte Versionsparameter (`?v=1.18.1`) gepinnt. Das ist ein bestehendes Cache-Risiko (veraltete Dateien bei Änderung ohne neuen Parameter), kein Verhalten der Shell. Der Test hält die Liste fest, erlaubt keine neuen Lücken und verlangt `cwl-plan-rules.js` sowie künftige `shell-*`-Dateien in der Regex (beides jetzt umgesetzt). Eine Bereinigung der 15 Altfälle ist eine eigene Release-Entscheidung.
5. **LIVE ohne TEST-Labor:** Test `live-source-has-no-test-lab` prüft, dass im Produkt-Quelltext (Root, `planner-ui`, `supabase`) weder Labor-Code noch -RPCs/Schema referenziert werden (Mutation erkannt). Der Build-seitige Ausschluss liegt bei #495 (`staging-lab.test.cjs`).
6. Regeltexte der Zeilen mit `N` (Review/Vorschläge, Statistik, Clan-Tools, Goldpass/Grind, Backup) sind noch nicht auf `C` gehoben; Datenstand/Auto-Roster-Abgleich ist seit Stufe 2b `C+T` (Zeile in Abschnitt 3). Offen dort: Edge-Funktion `coc-clan-members` hat keinen gefundenen serverseitigen Rate-Limit (nur eine kurze Wiederholung bei 429/5xx), echte Limits der Clash-API-Proxys sind nicht gemessen; der alte 5-min-Platzhalter der Shell wurde auf einen Doppelklickschutz von 30 s gesenkt, da die Alt-App keine Client-Sperre kennt.
7. In TEST ersetzt `build.cjs` den Auth-Speicherschlüssel; die Start-Splash-Prüfung in `cloud-app.html` nutzt den projektbezogenen Schlüssel der Altlogik. Mögliche TEST≠LIVE-Abweichung beim Rückkehrer-Splash, in #495/#493 bestätigen.
