# Aktiver Projektstand – 14.12.2026

Diese Datei ist eine kurze, fortzuschreibende Übergabe, keine zweite Roadmap. **Vor jeder Aufgabe** AGENTS.md, START_HERE.md, [#121](https://github.com/Smolmig/cwl_planer/issues/121) und betroffene Issues samt Kommentaren lesen; tatsächlichen Stand erneut abgleichen. Nach jeder Aufgabe hier und im zuständigen Issue/PR dokumentieren, auch wenn nur analysiert oder ein Blocker gefunden wurde.

## Neuester Nachreview – Codex A/B (14.12.2026)

- #483 Head ac25be4: [1415/1415 Regression](https://github.com/Smolmig/cwl_planer/actions/runs/49384420079), 5/5 CI-Jobs. Namensauflösung und neutraler Status umgesetzt; SQL weiterhin experimental, nach #480 vollständiges Schema/Staging/Backup/ACL/Laufzeit/Rollback prüfen und kontrolliert aktivieren. Noch nicht produktiv. [Nachreview](https://github.com/Smolmig/cwl_planer/pull/483#issuecomment-7713129936).
- #484 Head 7fe8108: [1416/1416 Regression](https://github.com/Smolmig/cwl_planer/actions/runs/49385279064), 5/5 CI-Jobs. Ladefeedback/Reduced Motion und Gesamtstatus einschließlich relevanter Detailabrufe nachgebessert. 60s-Automatik weiterhin deaktiviert; reale iOS/PWA-/visuelle Abnahme offen. [Nachreview](https://github.com/Smolmig/cwl_planer/pull/484#issuecomment-7713130715).
- Beide Regressionen ohne Skip. Code-Deltas, Testcode, CI und REST-Mergeability geprüft; #483/#484/#485 einzeln clean, #480 weiterhin dirty. Keine erneute Browserausführung, keine Staging-/Live-Abnahme, kein Merge/DB-Write/Release. Offizieller Stand v1.71.1. #485 Sternvergleich-Nacharbeit weiterhin offen.
- Nächste Schritte im normalen Projektchat: #480 Konflikt auflösen, #485 Ergebnisregel korrigieren, A/B/C integrieren und vollständige Sicherheits-/Release-Gates prüfen. Keine neuen konkurrierenden Feature-PRs. Dauerhafte gemeinsame Arbeitsweise in AGENTS.md ([5251b06](https://github.com/Smolmig/cwl_planer/commit/5251b06732d5c2d563127266f1063878d0261d2b)); eigene Skills nur geplant (#121).
 
## Früherer Review-Stand – Codex A/B/C (14.12.2026; historische Nachweise)


- #483 (Grind, d6fe749), #484 (Statistik, 82117fa), #485 (Archiv, e65b003) als Draft-PRs auf eb1bf4a verifiziert. Originalregressionslogs: [1415/1415](https://github.com/Smolmig/cwl_planer/actions/runs/49370610349), [1416/1416](https://github.com/Smolmig/cwl_planer/actions/runs/49373045339), [1417/1417](https://github.com/Smolmig/cwl_planer/actions/runs/49373529656), keine übersprungenen Tests. PR-Workflows 3/3, 4/4, 3/3 erfolgreich. Main-Regression #482 ebenfalls erfolgreich. Kein Merge/Release; offizieller Stand v1.71.1. Die vorliegende Prüfung ist Code-/CI-Review, keine erneute Browser-/Geräteabnahme; Codex-Bildvergleiche fehlen in diesem Review-Chat.
- #480 bleibt nicht mergebar (Doku-Konflikt laut Codex); zuerst aktuellen main konfliktfrei integrieren und neue CI/Backup/DB-Migrations-/Release-Gates prüfen. #483–485 unabhängig auf bisherigem main, nicht als gemeinsam vollständig CI-geprüft behandeln.
- A: Layout und Maskierung umgesetzt; aktuelle Namen nur experimental SQL. Read-only Live-Abgleich 3/3 passende historische Namen unter vorgeschlagenem Clan-/Tag-Guard, Ersetzungsanker und Tag-Projektion vorhanden. Keine Migration. Namensauflösung sicher abschließen; neutraler aktueller Mitgliedschaftshinweis statt nur 72h prüfen; Mobile-Verdichtung optisch beurteilen.
- B: Liga-/Turnier-/Limittrennung, gewichtete Kennzahlen, Matrix, manueller gemeinsamer Abruf und Touch-Fokuskorrektur im Diff bestätigt. Auto-60s-Adapter noch nicht aktiv (atomarer scoped Revisionsnachweis fehlt). Ladeanimation/Gesamtstatus, Fehler-/Detail-Refresh, native iOS/PWA und reale Daten abnehmen.
- C: Archivtexte, Juni-Durchgänge und Offline-Preview umgesetzt. scoreOutcome zu streng: verlangt Zerstörung auch bei ungleichen bestätigten Sternzahlen; korrigieren/testen, Konfliktpriorität präzisieren. Read-only United Fighters: 237 finalisierte Wars ohne report, nicht automatisch 237 fehlende Ergebnisse; 0 beendete Reports mit beiden Sternwerten aber fehlendem result. Quellenrekonstruktion separat, keine geschätzten Daten.
- Review-Kommentare: [#483](https://github.com/Smolmig/cwl_planer/pull/483#issuecomment-7712557625), [#484](https://github.com/Smolmig/cwl_planer/pull/484#issuecomment-7712558458), [#485](https://github.com/Smolmig/cwl_planer/pull/485#issuecomment-7712559525), [#121](https://github.com/Smolmig/cwl_planer/issues/121#issuecomment-7712560421). Nächster Schritt: Restarbeiten und integrierte Release-Vorbereitung in vorhandenen PRs, keine konkurrierenden Zweige. Die allgemeine UX-Doku soll bei konfliktfreier Gelegenheit auf GRIND_OBSIDIAN_ACCEPTANCE und exakte V4.1-Referenz verweisen (#46).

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

## Historische Nachweise

- [Langübergabe bis 13.12.2026 (bytegleich)](archive/ACTIVE_PROJECT_HANDOFF_through_2026-12-13.md), alternativ [unveränderlicher Git-Stand](https://github.com/Smolmig/cwl_planer/blob/ca86b17fe2a2d46beba98130c26dd7e8c51416f0/docs/ACTIVE_PROJECT_HANDOFF.md).
- [Alter START_HERE (bytegleich)](archive/START_HERE_through_2026-12-10.md).
- Bei neuen Arbeiten kompakte Einträge mit Datum, Issue, PR, Commit, Tests, Release-/DB-/Live-Status, offenen Gates und nächster Aufgabe ergänzen. Große alte Blöcke nach Bedarf archivieren, nicht löschen.


## #480 – erhaltene historische Branch-Nachweise (13.–14.12.; nicht aktuelle Freigabe)

> **14.12.2026 · Grind v1.72.0 Release-Kandidat, Integration #481**. Alle vier PR- und beide Main-Workflows für Spielertags grün; Produktion 51/51 eindeutige Tags, unveränderte Revision 4 und Lostopf. Erste Raid-Abrechnung 12:07 MEZ: 33/33 Hauptclan-Teilnehmer mit je 6/6 Angriffen (198 gesamt) vollständig bestätigt, zusätzlich LordMav aus UF2; 34/51 mit 1/3, übrige 17 ohne bestätigtes Wochenende. Keine Doppelanrechnung nach Übergabe von Live auf Endstand. Warpigs-Endbericht 13.12. 22:16:09 MEZ vollständig, 29 eigene Angriffe, 28 Verteidigungen, ein verpasster Angriff, 76 Angriffssterne für 15/15 Grind-Spieler. #480: vorher 9/10 Workflows erfolgreich; zwei Assertions zur Formatierung des Versionsverlaufs korrigiert, zusammengeführt mit #481. Neue CI erforderlich; Handover-Installation weiterhin separat nach Backup-Prüfung. Keine Aufbewahrungsänderung. Dashboard/Archiv erst nach Eventende. Pages nicht direkt verifiziert.

> **13.12.2026 · Grind v1.72.0 Kandidat (MINOR)**. #479 produktiv serverseitig seit 03:00 MEZ: 205 → 150 MP-Siege, Bonus 300; 51/51 öffentliche Checks aktualisiert, Revision 4 und öffentliche Begründung. Alle fünf PR-Workflows sowie Main 49053979670 grün. 11:52 MEZ weiterhin korrekt, LordMav 129/129 Cron-Läufe, öffentliches Tracking aktualisiert. Pages-Auslieferung nicht direkt verifiziert. Neuer Branch `grind-event-finalization-view`: Endauswertung, gespeicherte Abschlussstatistik, getrennte Discord-/Übergabestatus, handover-only Migration aus #458 (SQL-Synthetic-Rollback gegen Produktionsschema erfolgreich), Tests. Keine produktive Ziehung/Übergabe oder Löschung. Vor Installation der Migration Backup- und CI-Gate prüfen; Cleanup bleibt unangetastet. #469/#428 um Dashboard/Archiv und Aufbewahrung ergänzt; Dashboard erst nach Weihnachts-Event. Reale Abschlussübergänge bleiben offen.

Abgleich mit main 76f402a557d7829c52e1dfe072454973bd282ee3: nur die Übergabedatei überschnitt sich. Alle übrigen Änderungen bleiben bytegleich zum bisherigen #480-Head. Neue CI und Sicherheits-/Release-Gates offen. Kein Produktionswrite.


## Gemeinsamer Release-Kandidat (14.12.2026)

- Integrationsbranch enthält #480 deb7f13, #483 ac25be4, #484 7fe8108, #485 7657798 als Vorfahren; Einzel-PRs unverändert erhalten. #480 10/10 neue Workflows, 1416/1416 Regression ohne Skip. #485 Sternvergleich nachgebessert (isolierter Red/Green-Test); neue vollständige CI und gemeinsame CI erforderlich.
- Bei zehn überlappenden Code-/Testdateien wurden die Einzelpatches zuvor bytegenau gegen ihre Git-Blob-SHAs rekonstruiert. Ein fachlicher Zeilenkonflikt in cwl-stats.mjs verbindet den manuellen Refresh-Kontext mit den Quellenkonflikten. Cache-Version v1.72.0 aus #480 erhalten.
- Separate Integrations-CI vor Merge; kein Produktivwrite, keine Ziehung, keine Übergabe. Lesender Preflight: erwartete Funktionsanker/ACL/RLS vorhanden, Handover-RPC noch nicht installiert, heutiges verschlüsseltes Backup vorhanden. SQL-Kandidat #483 bleibt experimental bis isolierter vollständiger Schema-/Rollen-/Rollback-/Performance-Prüfung. Kein separates Supabase-Staging-Projekt verfügbar.

- Integrierte Versionierung MINOR v1.72.0: Manifest, Update-Verlauf, Einstellungen, Hilfe und Changelog für alle Teilpakete synchronisiert. Datum vor tatsächlicher Veröffentlichung prüfen. Zusätzliche Full-Schema-CI für #483 nach #480/#481 im vorhandenen lokalen Supabase-Workflow, mit ausschließlich synthetischen Daten und Rollback; keine neue automatische Migration oder externer Dienst. CI-Ergebnis und visuelle/Live-Gates offen.

## Integrierte CI – 14.12.2026

- Head 23f1d68: 10/11 Workflows erfolgreich, [1423/1423 Regression](https://github.com/Smolmig/cwl_planer/actions/runs/49389142544), keine Skips. [Grind Full-Schema SQL](https://github.com/Smolmig/cwl_planer/actions/runs/49389142519) rot: `Unexpected projection` am absichtlich streng abgesicherten Namenspatch. Kein Merge/Release.
- Ursache durch Vergleich von CI-Aufbau und realer SQL-Definition eingegrenzt: Migrationen 20261213010000 (Spielerausnahme) und 20261213015000 (Zielhistorie) fehlen im isolierten Workflow. Produktion besitzt beide; insbesondere der geforderte `awayLong`-Ausnahme-Anker ist vorhanden. Testaufbau ergänzt, echte Migrationen vor #480, ohne Ausnahme-Cron und mit Nachweis null produktiver Ausnahme-Fälle im synthetischen Test. Kein Abschwächen der Sicherheitsanker, keine Änderung an produktiven Daten. Neue CI steht aus.

- Zusätzlicher read-only Befund: `cwl_auto_snapshot` behält produktiv nur fünf Profilsnapshots (nicht 24). Drei Ersatznamen aktuell weiterhin 3/3 belegbar; ursprünglicher Beleg ist vom 12.12. Damit reguläre Snapshotrotation bereits aufgelöste Namen nicht wieder vernichtet, Kandidat um strikt an dieselbe aktive öffentliche Event-ID, Campaign, App-Clan/Clash-Clan und PlayerTag+Ref gebundene Rückfallquelle aus dem bereits veröffentlichten Snapshot ergänzt. Aktueller belegter Name und eindeutige historische Quelle haben Vorrang; mehrdeutiger Historienbeleg bleibt unbekannt; fremde, entzogene, neu verlinkte, zukünftige oder falsche Identität nicht übernommen. Kein neuer Speicher, keine Rechteausweitung, keine Änderung der Wertung. PGlite und Full-Schema-Fixures für Snapshotrotation und negative Fälle ergänzt; volle CI erforderlich. Lokaler Chat-Container hat keinen PostgreSQL/PGlite und npm DNS-Zugriff scheitert, daher keine behauptete lokale SQL-Ausführung.


## P0 – Wiederherstellung verschlüsselter DB-Backups (14.12.2026)

- Backup-Artefakt [49348222969](https://github.com/Smolmig/cwl_planer/actions/runs/49348222969) erfolgreich, **Restore nicht erfolgreich**: [14.12.](https://github.com/Smolmig/cwl_planer/actions/runs/49348709008) und [13.12.](https://github.com/Smolmig/cwl_planer/actions/runs/49131725363), SQLSTATE 23503 auf `private.cwl_grind_exception_facts_campaign_id_fkey`. Letzter beobachteter erfolgreicher Restore [12.12.](https://github.com/Smolmig/cwl_planer/actions/runs/49000852694). Lesender Produktionscheck: keine verwaisten Fakten, FK validiert. Ursache im Restore-Aufbereitungscode: alphabetische Neusortierung der expliziten privaten COPY-Blöcke statt Original-pg_dump-Abhängigkeitsreihenfolge.
- Separater technischer Fix (#178), kein App-Release: Originalreihenfolge erhalten, unveränderte Manifest-/Zeilen-/RLS-Prüfungen und FK-Gates, synthetischer Regressionstest und echtes PostgreSQL-17-Roundtrip mit nichtdeferrierbarem Eltern/Kind-FK. CI und echter erneuter verschlüsselter Backup-/isolierter Restore-Nachweis erforderlich. Keine Datenbankmigration oder Constraint-Abschwächung.
- Gemeinsamer App-Release-Draft #486 enthält aktuelle Übergabe, bleibt bis Backup- und Staging-Gates offen. Vor Freigabe auf aktuellen main abgleichen; keine parallele Einzel-Freigabe #480/#483–485.

- #487 jetzt als bfb2ad0 auf main gemergt nach 3/3 CI und 1414/1414 Regression (49392102524). Backup-Lauf 49393134873 gestartet, echter Restore und Freigabe offen. App-Version auf main unverändert v1.71.1. #486 auf diesen Main-Stand integrieren und neue kombinierte CI prüfen.
