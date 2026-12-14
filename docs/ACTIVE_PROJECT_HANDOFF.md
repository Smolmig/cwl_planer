# Aktiver Projektstand – 14.12.2026

Diese Datei ist eine kurze, fortzuschreibende Übergabe, keine zweite Roadmap. **Vor jeder Aufgabe** AGENTS.md, START_HERE.md, [#121](https://github.com/Smolmig/cwl_planer/issues/121) und betroffene Issues samt Kommentaren lesen; tatsächlichen Stand erneut abgleichen. Nach jeder Aufgabe hier und im zuständigen Issue/PR dokumentieren, auch wenn nur analysiert oder ein Blocker gefunden wurde.

## Verifizierter Ausgangsstand der Bereinigung

- Offizieller GitHub-Release [v1.71.1](https://github.com/Smolmig/cwl_planer/releases/tag/v1.71.1), veröffentlicht 13.12.2026. Main unmittelbar vor diesem Doku-PR: [ca86b17](https://github.com/Smolmig/cwl_planer/commit/ca86b17fe2a2d46beba98130c26dd7e8c51416f0) (#481 Spielertags); #479 und #481 gemergt. Merge ist kein Beweis für Veröffentlichung oder produktive Migration.
- [#480](https://github.com/Smolmig/cwl_planer/pull/480) v1.72.0 Grind-Endansicht/Gewinnübergabe: Head 9cc33e5477f1d5498d3b8dc6644c41d9d551d1a1, 10/10 beobachtete PR-Workflows erfolgreich; vor Freigabe erneut prüfen, aktuellen main integrieren, Backup/Migration/Deploy/Release/Live-Gates separat prüfen. Nicht als gemergt oder live ausgeben.
- Weihnachts-Grind Ende 28.12.2026 20:00 MEZ; aktuelles Event nicht durch Entwicklung beenden/ziehen/löschen.
- Projektbereinigung: 55→47 offene Issues, 43→5 fachliche offene PRs (vor Doku-PR). #49/#437 abgeschlossen; #114/#205/#377/#392/#394/#396 konsolidiert. 38 alte PRs geschlossen mit Nachfolgerhinweis, kein Merge/Branch-Löschen. Keine Produktionsdaten/App-Version verändert.
- Verbleibende fachliche PRs: #480 aktueller Kandidat; #445 Retention zurückgestellt, nicht aktivieren; #404/#400 Forschung, kein Release; #365 alter Paket-6-Entwurf, nur nach aktuellem Diff-Abgleich weiterverfolgen. Der Doku-PR ist separat.

## Nächste Aufgaben (Reihenfolge verbindlich über #121)

1. #480/#436: aktuellen Release-Kandidaten sauber freigeben, falls alle Gates erfüllt; keine echte Ziehung/Gewinnübergabe aus Tests.
2. #431: Grind-Korrekturen – ehemalige Teilnehmer behalten Fortschritt und Teilnahme, neutrale Mitgliedschaftsanzeige/optional Filter, stabiler Name/Identität, responsive kompakter persönlicher Bereich, Zahlenumbrüche und Tag-Abstände. Keine neue Teilnahme-/Losregel. #366 für Rejoin/Tracking.
3. #110: Statistik 2.0 Polishing, bestehendes zentriertes Layout beibehalten, Ranked-Überblick pro tatsächlich exakter Liga (AG/DEF, n, Kontext), bessere Matrix/Ranked-Duelle, iOS-Auswahl, Profil-/Tabellenkorrekturen, leichtgewichtige Frischeprüfung und globales Ladefeedback. #403 als akzeptierte Ranked-Referenz. Keine Solveränderung.
4. #468/#269/#268: belegbare historische Kriegsergebnisse und Datenqualität. Unbekannt nicht als laufend oder Null werten. Sterne → Zerstörung → Gleichstand; zwei unterschiedliche Juni-2026-CWL-Durchgänge nicht verschmelzen. Keine geratenen Ergebnisse/ungefragte Importe.
5. #407 P0 vor nächster Januar-CWL (bei Zeitkonflikt vorziehen): festgelegte Aufstellung stabil, Notfalltausch, Latenz, echte Vorschlagsannahme, Saison-/Rechte-/Format-Gates; danach taktische Toggles und Replays. #406/#385/#399/#412 bereits integrierte Teile.
6. 28.12 Eventabschluss praktisch abnehmen (#436/#430/#351/#366/#448/#466/#428). Danach #469 öffentlicher Clan-Hub/Archiv, Retention erst nach separater Datenentscheidung; keine automatische Löschung. Restliche Themen und Reihenfolge vollständig in #121.

## Dokumentenlandkarte

| Quelle | Rolle |
| --- | --- |
| [#121](https://github.com/Smolmig/cwl_planer/issues/121) | Einzige lebende Prioritätenliste, vollständiger Themenindex |
| AGENTS.md / START_HERE.md | Verbindlicher Start- und Abschlussablauf |
| ACTIVE_PROJECT_HANDOFF.md | Geprüfter Stand, letzter Arbeitsblock, offene Gates, nächster Schritt |
| VERSIONING.md / CHANGELOG.md / Release-Historie / PR-CI | Versionierung und tatsächliche Veröffentlichungsnachweise |
| UX_DESIGN_PRINCIPLES.md / COPY_STYLE_GUIDE.md | UX-/Text-Verträge; neueste konkrete Nutzeranforderungen im Issue berücksichtigen |
| RANKED_SNAPSHOT_CONTRACT.md / STATS_DATA_QUALITY_2026-12-12.md | Ranked-/Statistikdaten-Verträge und Nachweise |
| CROSS_CLAN_PLAYER_DATA_ARCHITECTURE.md | Mandanten-/Daten-Grenzen |
| GRIND-Dokumente / docs/design/grind-obsidian-v4.1-reference.html | Fachverträge/Design; dated Pilot- und Release-Dokumente als Nachweis, aktuelle Regeln in #351/#431/#436 |
| NEXT_CHAT_HANDOFF.md / ältere ROADMAP-Dateien / DEVELOPMENT_CHECKPOINT.md | Historische Quellen, keine konkurrierende Aufgabenliste |
| #213 | Manuelle Endabnahme; echte iPhone-/Android-/Live-CWL-Praxis separat von CI |

## Letzter Arbeitsblock – GitHub-Organisation

79 Markdown-Dateien unter docs/ und die Grind-Designreferenz nach Zweck/Stand geprüft; aktuelle Schlüsselverträge vertieft. Keine pauschale Neuvalidierung aller historischen technischen Behauptungen. Relevante Issues aktualisiert (#431 #110 #468 #388 #407 #436 #96 #46 #424 #430 #104 #180 #227 #269 #351 #366 #448 sowie #121). Veraltete Einstiegspunkte deutlich markiert; ursprüngliche Langübergabe und alter START_HERE sind bytegleich archiviert. Reine Dokumentation/Organisation, kein App-Release, keine produktiven DB-Änderungen. Aktuellen Doku-PR/CI bei Start prüfen.

## 14.12.2026 · [PR #484](https://github.com/Smolmig/cwl_planer/pull/484) · Review

**Review-Nachtrag #110 · 79a4f01.** Gemeinsamer manueller Ladestatus bis zu Saison und Detail, Teilfehler und veraltete Antworten, Ansichtserhalt und reduzierte Bewegung. 47/47 gezielte Tests inklusive Chromium. [CI am PR](https://github.com/Smolmig/cwl_planer/pull/484/checks). Offen bleiben Geräte, echte Daten, revisionssichere automatische Prüfung und Integration nach #480. Kein Merge oder Release.


#110 · d9bb479 bis f957d88. MINOR wegen Ranked je Liga. 80/80 lokale Zwischenprüfung mit node --test tests/stats-*.test.cjs tests/cloud-stats*.test.cjs tests/clashperk-upload-browser.test.cjs. 52 Spieler in Chromium. [CI mit WebKit](https://github.com/Smolmig/cwl_planer/pull/484/checks) am finalen Stand prüfen. iPhone-Repro offen, Hintergrundprüfung nur Testvertrag bis zum revisionssicheren Backend. Kein Merge, Release oder Deploy. Nach #480 und #483 Übergaben integrieren und Versionspflege vornehmen. Nächster Schritt #468.

Nachtrag zu #484 · [WebKit](https://github.com/Smolmig/cwl_planer/actions/runs/49371984530) erfolgreich. [Regression](https://github.com/Smolmig/cwl_planer/actions/runs/49371984578) fand zwei verletzte Namensverträge der Lademeldungen. Gemeinsame notice-Funktion wiederhergestellt, Importmeldung separat. 55/55 lokale Nachtests mit cloud-december-integration, cloud-nonblocking-loading, stats-analysis und stats-integration. Neuen PR-Lauf prüfen.

## Historische Nachweise

- [Langübergabe bis 13.12.2026 (bytegleich)](archive/ACTIVE_PROJECT_HANDOFF_through_2026-12-13.md), alternativ [unveränderlicher Git-Stand](https://github.com/Smolmig/cwl_planer/blob/ca86b17fe2a2d46beba98130c26dd7e8c51416f0/docs/ACTIVE_PROJECT_HANDOFF.md).
- [Alter START_HERE (bytegleich)](archive/START_HERE_through_2026-12-10.md).
- Bei neuen Arbeiten kompakte Einträge mit Datum, Issue, PR, Commit, Tests, Release-/DB-/Live-Status, offenen Gates und nächster Aufgabe ergänzen. Große alte Blöcke nach Bedarf archivieren, nicht löschen.
