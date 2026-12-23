# TEST-Labor (#494) – Betriebsanleitung

Nur GitHub-TEST (`cwl-planer-test.github.io`) und Test-Supabase `pstthfgrkoklqstyftnx`. Nie LIVE. Das Labor ist **nicht** im Quell-Root und in keiner Migration; `scripts/staging/build.cjs` fügt es nur dem Staging-Bundle hinzu (`tests/staging-lab.test.cjs` sichert das).

## Installation (Test-DB, einmalig/idempotent)
`scripts/staging/lab/lab.sql` + `practice-user.sql` per SQL-Editor/MCP im Test-Projekt. Jede Funktion bricht ohne Staging-Marker ab. Funktionsprobe mit Rollback: `scripts/staging/lab/probe.sql`.

## Praxis-Zugang
Testadmin ist ausschließlich `praxis@cwl.example.invalid` (nicht die synthetischen Owner). Kennwort setzen/rotieren im **Supabase-SQL-Editor des Testprojekts**: `select * from cwl_staging_pstthfgrkoklqstyftnx.rotate_practice_login();` – nie im Chat, in CI oder Repo. Die Ausgabe steht nur im Editor.

## Nutzung
Anmelden als Praxis-Zugang → Mehr → **TEST-Labor**. Praxisclan mit echtem Clan-Tag anlegen (max. 3), normal im Clanwechsel wählen, Originale im Backup-&-Import-Bereich importieren.
Reset: Datensätze wählen (Import, Statistik/API, Planung, Grind/Event, Clanverwaltung) → Vorschau (Zeilen je Tabelle, Digest) → Clannamen eintippen → Zurücksetzen. Der Server prüft Berechtigung, Praxisclan-Zugehörigkeit, Digest (Daten seit Vorschau unverändert), Namen, Advisory-Lock, sichert vorher einen Snapshot (letzte 3) und verifiziert danach leer. Konten, Mitgliedschaften, Einladungen, Blockaden und die Clan-Zeile bleiben. Wiederherstellung aus Snapshot im selben Bereich. Rollen: `vize`/`beobachter` dem Praxisclan zuordnen, danach regulär einloggen.
Synthetische Clans Aurora/Borealis gehören CI (`scripts/staging/reset.sql`) und sind für das Labor gesperrt; Praxisclans werden von `reset.sql` nie erfasst.

## Rückfall
Testrepo-Commit `0f58efd` (#492-Kandidat `4c2fec6`) per Revert/Neu-Deployment wiederherstellen. Lab-Tabellen sind rein additiv.

## Simulation (Etappe C, Engine)
`scripts/staging/lab/sim/cwl-lab-sim.mjs`: deterministische Szenarien (Seed, Start/Pause/Schritt/Reset/Restore), Quelle immer gekennzeichnet (`synthetic`/`recorded`/`live`, nie vermischt). Antworten sind Clash-förmig und laufen durch die echte `buildWarSnapshot`-Fachlogik; laufender Krieg wird nie final, Missed-Log nur bei vollständigem Endstand, unvollständige Daten werden abgewiesen, API-Fehler (401/403/429/5xx/Timeout/404) erzeugen keine Daten. Szenarien: `cw-lifecycle`, `api-errors`, `partial-roster`, `late-and-repeat`, `cwl-7-days` (7 Tage, Ausfall an Tag 3, Tag 7 laufend), `roster-join-leave` (Austritt, Wiedereintritt, Neuer, unbekannte Spenden = null, abgeschnittene Seite abgewiesen). Im Labor (Mehr → TEST-Labor → Simulation) schritt-/blockweise abspielbar, Seed einstellbar, nur Anzeige: es wird nichts in die DB geschrieben. Tests: `tests/staging-lab-sim.test.cjs`. **Noch offen:** Schreiben in einen Simulationsclan, Raid-Wochenende, Ranked-Wochenwechsel, Grind-Szenarien (Quellen/Collector-Logik dafür nur über Server-RPCs).

## Aktuelle Clash-Daten beim Benutzen (23.12., Olivers Entscheidung „Beim Benutzen und befristet weiter“)
Ziel: Die Test-App ist mit dem eigenen Clan parallel zu LIVE nutzbar, ohne LIVE zu lesen oder zu verändern.

- **Auslöser:** Wer den eigenen Praxis-/Spiegelclan in der Test-App öffnet oder darin tippt, verlängert die Frist auf 72 Stunden (`cwl-lab-feed.mjs` → `coc-lab-feed` → `cwl_lab_feed_touch`). Ein liegengelassener Tab, der Abruf selbst und der Zeitplan verlängern **nie**. Ohne Frist ruht alles.
- **Sammeln:** unveränderter regulärer Collector (Kriege, CWL, Mitglieder, Saisonwechsel, Raid-Stand) und Ranked-Collector. Einzige Abweichung ist die Clanliste `cwl_lab_feed_clans` (nur Clans mit Frist). Höchstens ein Lauf gleichzeitig, Abstand mindestens 4 Minuten, Kriege/Mitglieder alle 25 Minuten. Zeitplan alle 10 Minuten (rund 430 Aufrufe je 72 Stunden, Freikontingent 500.000 je Monat).
- **Keine konkurrierenden Quellen:** Kriege haben denselben Schlüssel wie auf LIVE; gespiegelte abgeschlossene Kriege bleiben (`already_final`). Je Clash-Tag sammelt nur der zuletzt benutzte TEST-Clan.
- **Schalter:** TEST-Labor → LIVE-Spiegel bzw. Echter Clan: „Abruf ausschalten“ (bleibt aus, auch bei Benutzung) und „Gesammeltes entfernen“ (löscht nur, was TEST seit der ersten Benutzung selbst geholt hat; Spiegel, Importe und Planung bleiben). Über 300 MB Datenbankgröße wird nicht mehr gesammelt.
- **Anzeige:** oben „TEST · Clash-Stand …“ oder „Kopie vom …“; ein Hinweis erscheint nur bei Fehler oder ausgeschaltetem Abruf.
- **Bewusst nicht enthalten:** Grind-Kampflog alle paar Minuten (eigener LIVE-Zeitplan) und Kriege, die zwischen Spiegelung und erster Benutzung oder nach Ablauf der Frist begonnen **und** beendet wurden. CWL-Tage der laufenden Gruppe holt Clash nach.
- **Functions:** `scripts/staging/functions/build.cjs` erzeugt die Quellen aus den Produktdateien (nur Testadresse, kein LIVE-Bezug), `sync-to-testrepo.sh` legt sie ins Testrepo (`functions/`). In Supabase liegt je Function eine Zeile, die auf den exakten Testrepo-Commit zeigt (`entry()`). Prüfung: `tests/staging-lab-feed.test.cjs`, `tests/staging-lab-db-feed.test.cjs`.
- **Abschalten von außen:** `select cron.unschedule('cwl-test-feed');` im Test-Projekt oder Function `coc-lab-feed` löschen.

## Clash-API-Sync (Etappe B, manuell; Verbindungsprüfung)
Edge Function `coc-lab-sync` (Quelle: `scripts/staging/lab/functions/coc-lab-sync/`, nur Test-Supabase; die beiden `collector-*.mjs` werden beim Deployment aus `supabase/functions/coc-stats-collector` kopiert). SQL: `scripts/staging/lab/lab-sync.sql`. Ablauf: Mehr → TEST-Labor → „Jetzt synchronisieren“. Server prüft Nutzer-JWT (Testadmin), Praxisclan, Rate-Limit 60 s; liest über den RoyaleAPI-Proxy nur `members` und `currentwar` mit `COC_API_KEY` (Secret nur serverseitig), validiert mit der Collector-Logik (`rosterEvidence`, `buildWarSnapshot`) und schreibt über die bestehenden service-only RPCs. Laufender Krieg bleibt nicht final; Missed nur bei vollständigem Endstand. Nicht unterstützt und ausgewiesen: CWL-Gruppe, Raid, Ranked, Kriegslog. Scheduler: bewusst nicht aktiv (nur manuell). Abschalten/Rückfall: Funktion im Test-Dashboard löschen oder Secret entfernen.

## Qualitätssicherung
`tests/staging-lab*.test.cjs` (Quellpfad-Ausschluss, Bundle, SQL-Guards, Simulation, Browser), Workflow `staging-lab-browser.yml` (Chromium + WebKit, synthetisch, ohne Netz/Secrets). DB-Negativ-/Funktionsprobe mit Rollback: `scripts/staging/lab/probe.sql` (anon, vize/beobachter, service-only, synthetische Clans, Rate-Limit; am 17.12.2026 im Test-Supabase bestanden). **Nicht** abgedeckt: Anmeldung als Praxis-Konto in externer Browser-UAT (Kennwort bewusst kein CI-Secret), echte Geräte, PWA-Update.

## Ausstehende Test-DB-Installation (eine Bestätigung)
`scripts/staging/lab/install-pending.sql` (erzeugt via `bundle-pending.sh` aus `lab-sim.sql` + `probe-sim.sql`) enthält in **einer** Transaktion: Simulationsclan-Funktionen, `scope`-Spalte, CI-Testidentität `labci` und die Rollback-Probe (Sentinel `PROBE_OK`). Schlägt irgendetwas fehl, bleibt die DB unverändert. Nur Test-Supabase `pstthfgrkoklqstyftnx`; Fail-closed über den Staging-Marker. Danach einmalig im Test-SQL-Editor `select * from cwl_staging_pstthfgrkoklqstyftnx.rotate_ci_login();` und Kennwort als Secret `CWL_STAGING_UAT_LABCI` ablegen. **Status: vorbereitet, nicht installiert, lokal nicht gegen Postgres ausgeführt** (kein Supabase-Schema im Container).

## Untersuchung: TEST-Migrationen ohne wiederholte Tool-Bestätigung
Anforderung: nur Test-Projekt, Produktion unverändert, keine Umgehung der Freigaben.
| Option | Zugang | Bewertung |
|---|---|---|
| A. Supabase-Access-Token (Management-API/CLI) im Workflow | Personal Access Token ist kontoweit, nicht projektgebunden | **Abgelehnt**: würde auch Produktion erreichbar machen |
| B. Direkte Test-DB-Verbindung (Test-DB-Kennwort, Pooler-URL) als Secret in einer geschützten GitHub-Environment `staging-test` | projektgebunden, kein Zugriff auf Produktion | **Empfohlen, einfachste Variante**: Workflow nur `workflow_dispatch` auf `main`, führt ausschließlich Dateien aus `scripts/staging/migrations/` aus, prüft Marker `rotate_logins()` und Projekt-Ref, Prüfsummen-Tabelle, jede Migration in einer Transaktion, Environment mit Pflicht-Reviewer |
| C. Edge Function `staging-migrate` im Test-Projekt, Authentisierung per GitHub-OIDC (Repo, Ref `main`, Environment, Audience), SQL aus dem Repo-Commit | kein dauerhaftes Secret | Sicherste Variante, aber mehr Code (JWKS-Prüfung, Allowlist, Hash); einmalige Installation wieder mit Tool-Bestätigung |
| D. Weiter per MCP | Bestätigung je Schreibaufruf | Gewollte Schutzschranke, bleibt Standard für Produktion und für Neues |

**Entscheidung 17.12.: Option B**, umgesetzt über das Testrepo. Details, Schutzmechanismen und deine einmaligen Schritte: [TEST_MIGRATIONS.md](TEST_MIGRATIONS.md).

## Architektur und Abnahmematrix
Siehe [TEST_ENVIRONMENT_ARCHITECTURE.md](TEST_ENVIRONMENT_ARCHITECTURE.md) (Parity-Nachweis, Datenmodi, Abdeckungsmatrix, Zeitnaht-Befund, Live-Spiegel, offene Freigabekriterien).

## Bekannte Grenzen und Gates (unabhängiges Review 18.12.)
- **Vor jedem Collector-/Ranked-Deployment in TEST** Simulationsclans ausschließen: ihre Tags (`#2PP…`) und synthetische Spieler-Tags (z. B. `#LLLL…`) dürfen nicht im globalen Ranked-Claim oder in einem Scheduler landen. Heute läuft in TEST nur `coc-lab-sync` (manuell), kein pg_cron.
- Die Szenario-Daten sind fest (T0 = 2026-12-01, Raid ab 2026-12-04); der Roster-Pfad lehnt Verschiebungen über 400 Tage ab, Raid-Schritte nach etwa April 2027 laufen aus dem 120-Tage-Fenster. Bei Bedarf neue Szenariodaten wählen.
- Migration 0001 ist nicht wiederholbar (die Probe legt einen Simulationsclan an, `install-pending.sql` ist nicht idempotent); der Runner wendet jede Migration nur einmal an.
- 0006 erweitert nur Kampagnen mit dem Titel „SIM Raid-Test“; andere Simulationskampagnen werden nicht verändert.
- `scripts/staging/**` liegt im Quellrepo und würde nach einem späteren Merge auch unter der LIVE-Pages-Quelle öffentlich abrufbar sein, sofern diese nicht eingeschränkt wird (nur Quelltext, keine Secrets; vor dem Merge bewusst entscheiden).
- Browser-Pfade für Ranked und Grind-Kampflog sind zurückgestellt (Entscheidung 18.12.); beide sind nur über lokale Tests mit den echten Collector-Funktionen abgedeckt.

## CWL-Gesamtszenario und Goldpass-Testziehung (Simulationsclan)
Voraussetzung: Migrationen 0008 und 0009 in TEST angewendet (0009 lockert die Staging-Sperre `staging_no_draw` ausschließlich für Simulationsclans). Labor → Simulation → Szenario „Komplette CWL …“, Haken „Ergebnisse in der App sichtbar machen“, „Alle Schritte“ (oder Schritt für Schritt). Je Tag werden der Krieg über den regulären Speicherweg und das Gruppen-/Aufstellungsarchiv des Simulationsclans geschrieben; Tag 7 läuft erst und endet im letzten Schritt. Danach im Simulationsclan (Clanwechsel) die CWL-Gruppe und unter Mehr → Goldpass die Regeln prüfen, speichern und ziehen. Erwartung: Vor dem Ende von Tag 7 ist die Beweislage „unvollständig“ und eine Ziehung wird abgelehnt; danach sind 15 Spieler mit 104 Angriffen (ein vergessener Angriff an Tag 3) und Losen nach Regel (Standard: 1 + 2 je Dreifach-Stern) sichtbar; die Ziehung ist einmalig und unveränderlich. „Gespeicherte Simulationsdaten löschen“ räumt alles ab (auch Goldpass-Ergebnis). Nachgewiesen ist das auf Datenbankebene (lokale Produktschema-DB, echte Goldpass-Funktion); die Darstellung in der App-Oberfläche (Gruppenansicht, Goldpass-Maske) ist **noch nicht** per Browser-UAT belegt und gehört zur Praxisabnahme. Die Ziehung bleibt im Simulationsclan: kein Bezug zu Livedaten, keine externe Aktion. Die echte Kampagnen-/Grind-Auslosung (Games Champion) ist hier **nicht** abgedeckt.

## Aktueller Status 21.12. – begrenzte Wiederöffnung für die Abnahme

Das Labor war nach erfolgreicher Abnahme von ba0824a5 eingefroren (Migrationen 0001–0010, alte externe Import-/Labor-UAT grün). Der gemeinsame Shell-Kandidat 84e52305 ist veröffentlicht, jedoch nach erster Nutzersichtung nicht praxisabgenommen (#46). **Neue Priorität #494:** private, aktuelle und temporäre Live-Spiegelclans im normalen App-Workflow zuerst; bestehende Simulationen sekundär. Einmalige bzw. kontrolliert aktualisierte Spiegelung bereits von LIVE gesammelter API-/Statistikdaten, keine zweite dauerhafte Sammlung. Details/Freigaben in [Architektur §5](TEST_ENVIRONMENT_ARCHITECTURE.md). Spiegel noch nicht implementiert oder freigegeben. Keine Test-Daten in LIVE oder öffentliche private Daten. Labor im neuen Shell-Menü mit echter Praxisrolle und DB-Situationen tatsächlich prüfen. Frühere Browser-UAT ist kein Nachweis für neue reguläre Shell-Ansichten. Simulationsumfang nur nach konkretem Bedarf erweitern. Praxislogin, Reset/Restore und Rollenregeln bleiben.

## Simulierte Clash-Antworten für den Simulationsclan (22.12.)
Die TEST-Seite sperrt alle Edge Functions. Für Clans mit Simulationstag (`#2PP…`) beantwortet `scripts/staging/lab/sim/cwl-lab-clash.mjs` deshalb `coc-cwl-status`, `coc-cwl-strategy-beta` und `coc-clan-members` im Browser aus den gespeicherten Daten des Simulationsclans. Andere Clans und LIVE sind nicht betroffen, es gibt keinen echten Clash-Aufruf. Erwartung nach Szenario „CWL mitten drin“: Plan zeigt den laufenden Kriegstag mit Angriffsstatus, die strategische Vorschau rechnet.

## CWL mitten drin: Planer-Ansichten mit Daten (19.12.)
Voraussetzung: Migrationen 0008–0010 in TEST. Übersicht → Szenario „CWL mitten drin“ → „Aufbauen“. Im Simulationsclan entstehen vier Kriegsstände (Tag 1–3 beendet, Tag 4 läuft mit 60 % der Angriffe), das Gruppen-/Aufstellungsarchiv **und** ein Planerprofil mit 20 Mitgliedern (15 im Krieg, 5 Reserve): Tag 1–3 sind gesperrt, die Aufstellungen sind exakt die Spieler der jeweiligen Kriege (so auch im Archiv der Datenbank; Test vergleicht beides). Danach im Simulationsclan Plan, Rotation und Zusammenfassung ansehen: Erwartung ist, dass die Reserve für die offenen Tage nachrückt und die gesperrten Tage unverändert bleiben. Das ist eine **Datengrundlage**; ob die Plan-/Solver-Ansichten sie richtig darstellen, ist ein Punkt der Abnahme-Checkliste, nicht durch Automatik belegt. Ohne laufende Clash-API (Statusdienst nicht in TEST) gibt es keine Live-CWL-Anzeige (`cwlLive`).

## Übersicht, Abnahme-Checkliste und Einbindung (19.12.)
Das Labor öffnet auf der **Übersicht**: Statuskarten (Praxisclan, Simulationsclan), Szenarien mit „Aufbauen“ (ersetzt die Simulationsdaten und schreibt den Ablauf in einem Zug; „Schrittweise“ führt in den Reiter Simulation) und je Szenario ein Satz „Danach ansehen“ mit den erwarteten Zahlen. Reine Anzeige-Szenarien (API-Fehler, unvollständiger Kader, Ranked, Grind-Kampflog) sind eingeklappt und haben kein „Aufbauen“. Darunter die **Abnahme-Checkliste** (9 Punkte, im Browser je App-Stand gespeichert, „Protokoll kopieren“ erzeugt Text für das Übergabeprotokoll); sie ersetzt keine automatische Prüfung.
**Einbindung in die neue Oberfläche:** Das Labor exportiert `mountTestLab(container, ctx)` und registriert sich, wenn `window.CWLShellExtensions.register` existiert, als Eintrag „TEST-Labor“ (Gruppe „more“, Kennzeichen „TEST“) und setzt dann **keine** eigene Kachel; ohne Register (heutige App) bleibt die Kachel unter Mehr mit Vollbild-Ansicht. Im eingebetteten Modus wird nur in den Container gerendert (Farben über `--pl-*`-Tokens mit Rückfallwerten, kein Vollbild, kein Schließen-Knopf) und beim Verlassen aufgeräumt. Der Shell-Quelltext enthält keine Labor-Begriffe (Absprache mit #496, Test `live-source-has-no-test-lab` dort). Gegen die echte Shell noch **nicht** getestet (Vorschau-Push von #496 steht aus).
