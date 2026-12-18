# TEST-Umgebung: Architektur, Datenmodi, Abnahmematrix (#494, Stand 18.12.2026)

Dauerhafte Regeln stehen in AGENTS.md; Betrieb in [TEST_LAB.md](TEST_LAB.md), Migrationen in [TEST_MIGRATIONS.md](TEST_MIGRATIONS.md). Dieses Dokument hält Architekturgrundsatz, Nachweise und **offene Freigabekriterien** fest. Geprüft ≠ freigegeben.

## 1. Grundsatz: TEST und LIVE sind dieselbe Anwendung
TEST = identische Produktdateien des Quellstands + Umgebungswerte + separat eingebundenes Labor. Keine zweite Implementierung von Collector, Solver, Import, Statistik oder Grind; das Labor importiert die Collector-Module als Kopie desselben Git-Blobs (`candidate.sh`) und die App-Module unverändert.

**Nachweis (maschinell, `scripts/staging/parity.cjs`, Test `tests/staging-parity.test.cjs`, in `candidate.sh` vor jedem Kandidaten):** Jede Datei des TEST-Bundles ist byte-identisch zur Quelle (88 von 105 Dateien, u. a. `cwl-stats-core`, `cwl-goldpass-core`, `cwl-grind-battle-evidence`, `cloud-backups`) oder weicht nur in einer ausdrücklich erlaubten Zeilenliste ab; alles andere bricht ab.

| Erlaubte Abweichung | Dateien |
|---|---|
| Projekt-URL/Key, Auth-Speicherschlüssel, `detectSessionInUrl:false`, gesperrte Registrierung/Passwort-Reset/Profiländerung, Testadress-Wächter | `cloud-sync.mjs`, `grind-public-app.mjs` |
| TEST-Titel/Wasserzeichen, CSP, noindex, Auth-Key-Name, Labor-Skript, SW-Registrierung | `cloud-app.html`, `cloud-manifest.webmanifest` |
| Nur TEST: Staging-Prüfseite, Fixture, Labor/Simulation und Collector-Kopien | `check.*`, `Aurora.zip`, `cwl-test-lab.mjs`, `cwl-lab-*.mjs` |

**Bewusste Abweichungen mit Risiko (im Parity-Bericht als ⚠):** `service-worker.js` (TEST ohne Cache) und `index.html` (Weiterleitung). Wichtig: **LIVE registriert auf `cloud-app.html` keinen Service Worker** (`…endsWith("/cloud-app.html")) return`); nur der Offline-Planer `index.html` registriert den SW, der dann den Scope mit abdeckt. Die TEST-Standardvariante registriert dagegen einen eigenen SW auf `cloud-app.html`. → **PWA-Prüfmodus** (Abschn. 4a). Der E-Mail-Link-Login (`detectSessionInUrl:false`, Registrierung/Reset/Profiländerung gesperrt) ist in TEST abgeschaltet (Abschn. 4b).

Nicht in LIVE: Lab-RPCs/Schema liegen nur im Test-Supabase (Marker-Schutz, Test `staging-lab.test.cjs` prüft, dass weder Quellpfad noch Migrationen sie enthalten). Getrennt sind Datenbanken, API-Schlüssel (`COC_API_KEY` nur Test-Supabase-Secret), Collector-Instanzen und Berechtigungen.

## 2. Datenmodi
| Modus | Clan-Art | Schreibweg | Reset | Schutz |
|---|---|---|---|---|
| **Praxis** (dein Konto, `scope=practice`) | echte Clan-Tags, max. 3 | reguläre Wege: Import im Browser, Edge-Sync (`members`+`currentwar`, Collector-Logik) | je Datenbereich mit Vorschau, Digest, Namensbestätigung, Snapshot (3), Restore | CI-Identität (`scope=ci`) kann Praxisfunktionen und Praxisclans technisch nicht aufrufen (Negativprobe `probe-sim.sql`) |
| **Simulation** (`kind=sim`, Tag `#2PP…`) | synthetisch, je Identität ein Clan | Krieg: Browser erzeugt Clash-förmige Antwort → echte `buildWarSnapshot` → `cwl_lab_sim_record` → echte `cwl_record_api_stat_war` | `cwl_lab_sim_reset` | nie echte Tags, nie Vermischung mit Praxis; Quelle bleibt gekennzeichnet |
| **Live-Spiegel** | separate private TEST-Clans | Backup-/Restore-Vertrag (#178) | eigener Lebenszyklus | siehe Abschnitt 5; **nicht aktiv, nicht freigegeben** |

## 3. Abdeckungsmatrix – ehrlich
| Bereich | Reale Quelle (Edge-Sync) | Simulation bis in DB/App | Stand |
|---|---|---|---|
| Normaler Clankrieg | ja (`currentwar`) | **ja** (Schreibpfad `cwl_record_api_stat_war`) | umgesetzt; echter Lauf **offen** (Klick des Praxisnutzers) |
| CWL-Tage | nein (Gruppe/Runden nicht angebunden) | Kriegssnapshots je Tag ja, Einstieg an Tag 3 = Vorspulen mit Schreibmodus | Gruppenstand/Aufstellung/Gegnerangriffe nicht über Produktpfad belegt |
| Mitglieder/Roster/Spenden | ja (`members`) | **ja, über regulären Collector-Pfad mit simulierter Zeit (Migration 0002)** | lokal gegen Sollwerte bewiesen; UI-Anbindung und echte Test-DB offen |
| Raid | nein | Anzeige **und** DB-Schreibweg (Migration 0005, reguläre Collector-Funktion, lokal mit Sollwerten bewiesen; Test-DB-Ausführung nach Freigabe) | Anwendung in Test-DB + Anzeige der Grind-Fortschrittswerte offen |
| Ranked, Grind-Kampflog, Aktivität | nein | **nur Anzeige** (Normalizer laufen, DB-Schreibweg fehlt: Claim-/Token-Ablauf `cwl_grind_battle_*`) | offen |
| Goldpass-/Grind-Auslosung | – | – | offen: isolierte Testziehung ohne externe Aktion |
| Import (ClashPerk) | – | – | #492, mit API im Praxisclan quellenbewusst (Regeln dort) |

Maschinell geprüft mit **unabhängig von Hand festgelegten Sollwerten** (`tests/staging-golden-e2e.test.cjs`): Rohantwort → `buildWarSnapshot` → `computeWarStats` (Trefferquote 67 %, Ø 2,67 Sterne, 3 von 6 möglichen Angriffen, je Spieler; unbekannte Missed bleiben unbekannt, nicht 0; laufender Krieg nie final; unvollständiges Roster abgewiesen; Wiederholung identisch). **Nicht** geprüft: DB-Speicherung dieser Kette, tatsächlich gerenderte UI-Werte, Weihnachts-Grind, Raid/Ranked in der App.

## 4. Simulationszeit (Variante A, freigegeben 18.12.) – umgesetzt für Roster
Produktive SQL-Zeitprüfungen und Sicherheitsregeln bleiben **unverändert**. Migration `0002_sim_roster_time.sql` (nur Test-Supabase, nur Simulationsclans `#2PP…`/`SIM …`): `cwl_lab_sim_roster(clan, simulierte Zeit, Mitglieder)` verschiebt die Zeitspalten der gespeicherten Simulationszeilen (Tenure, Absence-/Donation-Observations, Grind-Roster-Punkte) so, dass der Abstand zum vorigen simulierten Schritt als realer Abstand erscheint, ruft den **regulären** `cwl_observe_clan_roster_evidence_at` (inkl. aller Trigger) über einen schmalen, service_role-eigenen Helfer auf und verschiebt zurück. Dadurch wirken 3-Stunden-Fenster, Besuchszähler, Austritts-/Rückkehr-Intervalle und Spendenereignisse wie im echten Pfad. Schritte müssen zeitlich fortschreiten, höchstens 400 Tage zurück, nie Zukunft; Reset setzt die Simulationsuhr zurück.

**Isolation (lokal bewiesen, `tests/staging-lab-db-isolation.test.cjs`):** Läuft eine Simulation (Trigger kurz aus, Zeilen verschoben), wartet ein paralleler regulärer Collector-Schreibvorgang auf dieselbe Tabelle (Sperre, kein Schreiben ohne Trigger); danach sind alle Trigger wieder aktiv, der echte Clan ist unverändert (Zeitpunkte nicht verschoben, Besuche gleich), und der Reset des Simulationsclans lässt ihn unberührt.

**Transparente Unterschiede zum regulären Collector-Pfad:** (1) Zeitstempel sind um die Aufrufdauer (< 1 s) ungenau. (2) Abfragen mit „jetzt“ (z. B. laufendes Event, Raid-Fenster `statement_timestamp()`) nutzen die echte Uhr; Grind-Kampagnen im Simulationsclan müssen daher um die echte Gegenwart liegen oder die Auswertung gilt als „nicht im Zeitfenster“. (3) Während der Verschiebung sind Trigger der betroffenen Tabellen kurz deaktiviert (nur Simulationszeilen, innerhalb der Transaktion). (4) Nicht abgedeckt: Presence (Nutzeraktivität), Raid-/Ranked-/Grind-Kampagnenpfade (eigene Zeitlogik, folgen nach gleichem Muster, **offen**).

**Nachweis (lokal, echtes Produktschema):** `scripts/staging/lab/tests/sim-roster.sql` mit von Hand festgelegten Sollwerten: Spendenzuwachs +30/+5 nur im 2-h-Schritt, kein Ereignis bei > 3 h Abstand, erste Beobachtung zählt nicht, **unbekannte Spende bleibt unbekannt (nie 0)**, Austritt +3 d / Rückkehr +5 d als genau ein Absence-Intervall, zwei Besuche, Grind-Roster-Punkte auf der Simulationsachse, Negativfälle (rückwärts, Zukunft, fremder Clan, Hilfsfunktionen für Clients gesperrt, Reset). Mutationsprüfung bestätigt, dass die Probe fehlschlägt. Lokale Testdatenbank: `scripts/staging/localdb/` (Postgres + Attrappen für Auth/Cron/Vault, alle Produktmigrationen; nur `pg_cron`-Aktivierung fehlt). CI: `staging-lab-db.yml`. **Grenze:** Attrappen ersetzen nicht Supabase; die echte Test-DB prüft die Migration erneut im Probelauf des Runners (v. a. Rechte wie `alter function … owner to service_role`).

## 4a. PWA-Prüfmodus (vorbereitet, nicht deployt)
`CWL_STAGING_PWA_MODE=live-sw candidate.sh …` baut den Kandidaten mit **unverändertem** `service-worker.js`, Offline-Planer-`index.html` (nur `og:`/`twitter:`-Zeilen mit LIVE-URL entfernt), `CWL_Mitgliederliste_Vorlage.csv`, `manifest.webmanifest` und der **originalen** Registrierungslogik von `cloud-app.html`; Supabase/Origin/Auth-Schutz bleiben TEST. `parity.cjs --pwa` verlangt dafür Byte-Gleichheit des Service Workers. `stand.json` enthält `pwaMode`. Test: `staging-parity.test.cjs`. Nur für die **abschließende** Abnahme (Caches würden Entwicklungsstände festhalten); es gibt nur eine Testseite, daher nie parallel zu Entwicklungskandidaten. Echte Geräteprüfung (iPhone/Safari, Standalone, Update-Ablauf) bleibt zusätzlich **offen**.

## 4b. E-Mail-Link-Login nur in TEST (Machbarkeit)
LIVE nutzt drei Mail-Links: Registrierungsbestätigung (`signUp`, `emailRedirectTo`), Kennwort-Reset (`resetPasswordForEmail`, `redirectTo=origin+pathname`), Kennwortsetzen (`updateUser` nach `PASSWORD_RECOVERY`). Machbar, wenn: (1) im **Test**-Supabase die Auth-URL-Konfiguration nur `https://cwl-planer-test.github.io/cloud-app.html` erlaubt (Dashboard-Einstellung, nicht über meine Werkzeuge); (2) das Testbundle `detectSessionInUrl:true` setzt und nur `resetPasswordForEmail`/`updateUser` freigibt, `signUp` gesperrt lässt (kein offenes Registrieren); (3) ein Testnutzer mit **erreichbarer** Adresse existiert – die bestehenden Testidentitäten enden auf `.invalid` und können keine Mail empfangen. Standard-SMTP des Projekts sendet nur an Team-Adressen und ist stark limitiert (reicht für Einzeltests). **Entscheidung nötig:** Soll ein Testnutzer mit einer eigenen Plus-Adresse deines Postfachs angelegt werden (du nennst die Adresse selbst; sie gehört nicht ins Repo)? Bis dahin nicht umgesetzt; Rückleitungen auf LIVE sind durch Allowlist und Origin-Wächter ausgeschlossen.

## 5. Live-Spiegelmodus (vorbereitet, nicht aktiv)
Vorgaben des Nutzers: eigene Clans (United Fighters, UF2) in **separate private TEST-Clans**, nie mit Praxis/Simulation vermischt; bestehender Backup-/Restore-Vertrag; weiterführen über echte API mit **separaten** TEST-Zugangsdaten; keine dauerhafte Produktionsverbindung, keine Auth-Identitäten/Tokens/Secrets/Invites, keine externen Aktionen, keine Rohdaten in Repo/CI.
Vorbereitet: `scripts/staging/mirror/scan.cjs` (Allowlist der Datenbereiche; blockiert E-Mail, JWT, Secrets, Einladungen, Produktionsreferenz; Ausgabe ohne Rohwerte; Test `staging-mirror-scan.test.cjs`).
Ablauf (jeder Schritt braucht Nutzerfreigabe vor Ausführung): (1) du erstellst den Live-Backupexport über die reguläre Owner-Funktion (lesend) → (2) Scan lokal bei dir/in isolierter Umgebung → (3) Vorschau mit Zählwerten je Bereich, Zielclan, Zeitstempel → (4) Auswahl der Bereiche → (5) Restore in neuen Spiegelclan (`kind=mirror`, eigene Reset-Sperre) → (6) automatisierter Vergleich Live-Zählwerte/Digests ↔ Test zum Übernahmezeitpunkt → (7) Weiterführung über TEST-Collector. Aufbewahrung: Löschfrist, Ablauf, nur Besitzer sichtbar.
**Offen/blockiert:** sicherer Transfer ohne Rohdaten im Repo/CI (Export bleibt auf deinem Gerät, Import im Browser); `kind=mirror`-SQL, Vergleichsskript und UI nicht gebaut; reale Ausführung nur nach separater Freigabe.

## 6. Freigabekriterien (offen)
1. `staging-test`-Environment + `TEST_DB_URL` → Migration `0001` real ausführen (Probelauf+Apply).
2. `CWL_STAGING_UAT_LABCI` → externe labci-UAT **tatsächlich** laufen lassen (bisher „nicht ausgeführt“, nicht bestanden).
3. Echter Clash-Sync im Praxisclan nachweisen; weitere Quellen (CWL-Gruppe, Raid, Ranked, Kriegslog) anbinden.
4. Roster-Zeitpfad in echter Test-DB bestätigen (Runner-Probelauf); danach Raid/Ranked/Grind-Schreibwege (eigene Zeitlogik, Campaign-Fenster an echter Uhr).
5. Weihnachts-Grind (Ende **28.12.2026 20:00 MEZ**) über Versionswechsel/Collector-Neustart: Regressionsvergleich mit v1.74.0 und Checkpoint-/Lückenprüfung — **nicht begonnen**.
6. Gemeinsamer Testkandidat mit #496-Shell nach gepinnten Heads, exklusiver Deployment-Slot; kein Überschreiben der Testseite durch diesen Branch.
7. Unabhängige GPT-Abnahme, echte Geräte/PWA, Nutzerabnahme (Oberfläche/Bedienung).

## 7. Weihnachts-Grind, Collector und Regression gegen v1.74.0 – Vorbereitung
Ist-Befund: Die vorhandenen SQL-Tests (`tests/sql/cwl-grind-*.sql` u. a.) sind je Workflow auf eigene Teilschema-Stände zugeschnitten (z. B. `activity_owner_only` ohne Owner-Setup, Experimental-Skripte); gegen das vollständige Migrations-HEAD lokal liefen 19 von 60 durch, 41 benötigen die Workflow-spezifische Vorbereitung. Sie sind daher **kein** Ersatz-Regressionssatz; maßgeblich bleiben die bestehenden CI-Workflows (`grind-*`, `collector-*`). Geplante Absicherung (nicht begonnen, ohne TEST-Secrets vorbereitbar): (1) Matrix aus bestehenden Workflows/Tests je Pfad (Grind-Event, CW/CWL, Raid, Ranked, Aktivität/Statistik, Checkpoint/Retry/Dedupe/Finalisierung) mit Prüfung, dass jeder am Head grün **und nicht übersprungen** ist; (2) Diff-Gate: Änderungen an Collector-/Grind-SQL/-Modulen seit v1.74.0 auflisten (`git diff v1.74.0..HEAD -- supabase/ …`) und je Änderung Test + Begründung (bewusst korrigiert vs. unverändert); (3) Golden-Vergleich Rohantwort→Statistik/Grind-Auswertung zwischen v1.74.0-Code und Kandidat auf festen Fixtures; (4) Neustart-/Versionswechsel-Szenario (Checkpoint-Lücke, doppelte Zählung) über die lokale DB; (5) lesender Live-Freshness-/Lückenabgleich vor und nach Release (nur Lesen, separate Freigabe). Ende des Weihnachts-Grinds: 28.12.2026 20:00 MEZ. Keine Zusage absoluter Lückenfreiheit ohne Messnachweis; ohne nachgewiesenen Schutz des laufenden Events bleibt ein Release blockiert.
