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

**Bewusste Abweichungen mit Risiko (im Parity-Bericht als ⚠):** `service-worker.js` (TEST ohne Cache) und `index.html` (Weiterleitung). Folge: **Cache-/Update-/Offline-Verhalten der LIVE-PWA wird in TEST nicht mitgeprüft** → eigenes Release-Gate (PWA-Update auf echtem iPhone). Ebenso fehlt in TEST der E-Mail-Link-Login (`detectSessionInUrl:false`); Anmeldung per Kennwort ist geprüft, Link-Login nicht.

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
| Mitglieder/Roster/Spenden | ja (`members`) | **nur Anzeige** | siehe Zeitnaht (Abschn. 4) |
| Raid, Ranked, Grind, Aktivität | nein | **nur Anzeige** (Normalizer laufen, DB-Schreibweg fehlt) | offen |
| Goldpass-/Grind-Auslosung | – | – | offen: isolierte Testziehung ohne externe Aktion |
| Import (ClashPerk) | – | – | #492, mit API im Praxisclan quellenbewusst (Regeln dort) |

Maschinell geprüft mit **unabhängig von Hand festgelegten Sollwerten** (`tests/staging-golden-e2e.test.cjs`): Rohantwort → `buildWarSnapshot` → `computeWarStats` (Trefferquote 67 %, Ø 2,67 Sterne, 3 von 6 möglichen Angriffen, je Spieler; unbekannte Missed bleiben unbekannt, nicht 0; laufender Krieg nie final; unvollständiges Roster abgewiesen; Wiederholung identisch). **Nicht** geprüft: DB-Speicherung dieser Kette, tatsächlich gerenderte UI-Werte, Weihnachts-Grind, Raid/Ranked in der App.

## 4. Befund: Simulationszeit und DB-Uhr (Entscheidung nötig)
Die Roster-/Tenure-/Spenden-/Presence-Schreibwege (`cwl_observe_clan_roster_evidence_at`) lehnen Zeitstempel außerhalb der letzten drei Minuten ab und rechnen mit der Datenbankuhr. **Simulierte Vergangenheit/Zukunft lässt sich dort nicht über den regulären Weg einspielen**; Kriegs-/Ranked-/Raid-Fakten tragen ihre Zeit dagegen im Payload. Optionen:
- **A (empfohlen):** Simulation nutzt für Kriege/Ranked/Raid die regulären RPCs mit simulierten Payload-Zeiten; für Roster-Verlauf nur „jetzt“-Stände (echte Uhr), Verlauf über mehrere simulierte Tage wird durch mehrere echte Schreibvorgänge plus **kennzeichnete Nachdatierung ausschließlich der Simulationsclan-Zeilen** (TEST-only, Logik läuft real, nur Zeitspalten werden verschoben).
- B: Zeitnaht (`cwl_now()`) in den Produkt-SQL-Funktionen — berührt LIVE-Migrationen, widerspricht „Test-only nie in LIVE“, nur nach Produktentscheidung.
- C: Roster-Zeitreisen nicht simulieren.
Bis zur Entscheidung wird nichts davon gebaut.

## 5. Live-Spiegelmodus (vorbereitet, nicht aktiv)
Vorgaben des Nutzers: eigene Clans (United Fighters, UF2) in **separate private TEST-Clans**, nie mit Praxis/Simulation vermischt; bestehender Backup-/Restore-Vertrag; weiterführen über echte API mit **separaten** TEST-Zugangsdaten; keine dauerhafte Produktionsverbindung, keine Auth-Identitäten/Tokens/Secrets/Invites, keine externen Aktionen, keine Rohdaten in Repo/CI.
Vorbereitet: `scripts/staging/mirror/scan.cjs` (Allowlist der Datenbereiche; blockiert E-Mail, JWT, Secrets, Einladungen, Produktionsreferenz; Ausgabe ohne Rohwerte; Test `staging-mirror-scan.test.cjs`).
Ablauf (jeder Schritt braucht Nutzerfreigabe vor Ausführung): (1) du erstellst den Live-Backupexport über die reguläre Owner-Funktion (lesend) → (2) Scan lokal bei dir/in isolierter Umgebung → (3) Vorschau mit Zählwerten je Bereich, Zielclan, Zeitstempel → (4) Auswahl der Bereiche → (5) Restore in neuen Spiegelclan (`kind=mirror`, eigene Reset-Sperre) → (6) automatisierter Vergleich Live-Zählwerte/Digests ↔ Test zum Übernahmezeitpunkt → (7) Weiterführung über TEST-Collector. Aufbewahrung: Löschfrist, Ablauf, nur Besitzer sichtbar.
**Offen/blockiert:** sicherer Transfer ohne Rohdaten im Repo/CI (Export bleibt auf deinem Gerät, Import im Browser); `kind=mirror`-SQL, Vergleichsskript und UI nicht gebaut; reale Ausführung nur nach separater Freigabe.

## 6. Freigabekriterien (offen)
1. `staging-test`-Environment + `TEST_DB_URL` → Migration `0001` real ausführen (Probelauf+Apply).
2. `CWL_STAGING_UAT_LABCI` → externe labci-UAT **tatsächlich** laufen lassen (bisher „nicht ausgeführt“, nicht bestanden).
3. Echter Clash-Sync im Praxisclan nachweisen; weitere Quellen (CWL-Gruppe, Raid, Ranked, Kriegslog) anbinden.
4. Entscheidung Zeitnaht (Abschn. 4), danach Roster/Raid/Ranked/Grind-Schreibwege.
5. Weihnachts-Grind (Ende **28.12.2026 20:00 MEZ**) über Versionswechsel/Collector-Neustart: Regressionsvergleich mit v1.74.0 und Checkpoint-/Lückenprüfung — **nicht begonnen**.
6. Gemeinsamer Testkandidat mit #496-Shell nach gepinnten Heads, exklusiver Deployment-Slot; kein Überschreiben der Testseite durch diesen Branch.
7. Unabhängige GPT-Abnahme, echte Geräte/PWA, Nutzerabnahme (Oberfläche/Bedienung).
