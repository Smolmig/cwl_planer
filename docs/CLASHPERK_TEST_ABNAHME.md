# ClashPerk-Import – kompakte Nutzerabnahme auf der TEST-Seite

Stand 18.12.2026, Draft [#492](https://github.com/Smolmig/cwl_planer/pull/492). Gilt nur für die TEST-Seite
(`cwl-planer-test.github.io`, Supabase `pstthfgrkoklqstyftnx`). Kein Produktionszugriff, nichts davon ist eine Freigabe.
**Du musst nichts nachrechnen:** Zahlen kommen aus einem unabhängigen Zählskript über deine Originaldateien und werden
mit dem Importergebnis verglichen. Private Originale bleiben lokal, sie gehören weder in GitHub noch in CI.

## Was bereits automatisch bewiesen ist (synthetische Daten)

| Nachweis | Wo |
| --- | --- |
| Export → gespeicherte Fakten → Spielerstatistik mit unabhängig definierten Sollwerten, Reihenfolge, Wiederholung, Konflikt, echter API-Krieg, laufender Krieg, Fremdclan | `tests/clashperk-oracle.test.cjs` |
| Zählskript liefert für die synthetische Aurora-Fixture exakt die Fixture-Definition | `tests/clashperk-inventory.test.cjs` |
| Echte Testseite, Chromium + WebKit: Abbruch, Tabwechsel, Erst-/Wiederholungs-/umgekehrter Import, Teillieferung, Einzel-Raid, Beobachter, Clan B, PWA-Basis; Zeilen-Digests statt nur Zählungen | `scripts/staging-uat/authenticated.cjs` (manueller Workflow `staging-authenticated-uat.yml`) |
| Import ändert keine anderen Clans, API-Kriege oder Clan-Tabellen | `tests/sql/clashperk-isolation-check.sql` |
| Mehrdeutige CWL-Gruppe: Import-RPC und signierter Restore lehnen atomar ab | `tests/sql/clashperk-cwl-ambiguity-check.sql`, `tests/sql/clashperk-portable-check.sql` |

## Deine Schritte (ca. 10 Minuten, ohne SQL und ohne Rechnen)

1. **Lokal prüfen, nichts hochladen.** Einmalig im Repo-Ordner `npm install --no-save jsdom`, dann
   `node scripts/clashperk/verify-originals.mjs '#DEINCLANTAG' <Ordner-oder-ZIP-mit-deinen-Exporten>`
   Das Skript zählt unabhängig in den Dateien (Python, kein App-Code) die **belegten Sollmengen für genau diesen Clan**
   (Kriege, eigene Angriffe, Angriffsbelege, Missed-Einträge/-Summe). Legitim ausgeschlossen sind nur Zeilen anderer Clans
   und Kriege, die jünger als 3 Tage sind; beides wird mit Anzahl ausgewiesen. Danach läuft die echte Importpipeline darüber.
   Zusätzlich vergleicht das Skript **Werte**: unabhängig aus den Rohzellen berechnete Digests (eigene Angriffe mit Sternen, gerundeter Zerstörung, Ziel, Rathaus; Angriffsbelege beider Seiten mit exakter Zerstörung; Missed-Anzahl) mit dem, was die Importpipeline speichern würde. Gleiche Anzahl bei anderen Werten ist FAIL (Mutationstest: Sterne minus 1 und halbe Zerstörung).
   Bewertung je Zeile: **PASS** nur bei exakter Übereinstimmung, **FAIL** bei mehr als belegt oder bei 0 trotz geeigneter Daten,
   **MANUELL** bei weniger als belegt (ungeklärt, nie PASS). Ohne geeignete Daten (falscher Clan-Tag?) ebenfalls MANUELL.
   Ausgabe nur Zahlen und Gründe (Fehlermeldungen sind generisch; Details mit Blatt-/Clannamen nur lokal mit `--details`), Exit-Code 0 = PASS, 1 = FAIL, 3 = MANUELL, 2 = nicht lesbar. Referenz der Inventur 15.12.2026:
   200 War-IDs, 8.033 eindeutige Angriffsschlüssel (4.161 eigene, 3.872 gegnerische), 296 Missed-Einträge, Summe 378.
2. **Anmelden** als Owner auf der gemeinsamen TEST-Seite (Stand aus dem koordinierten Kandidaten), Clan wählen,
   **Statistik → Import**, **alle Dateien gemeinsam** wählen. Es gibt keine Frage nach Zeitraum, Modus oder Exportdatum.
3. **Vorschau lesen** (bei einem Clan ohne bereits vorhandene Importe entsprechen die Zahlen „Import nimmt“ aus dem Skript; sonst nennt die Vorschau zusätzlich „identisch/bereits vorhanden“), **Übernehmen**. Abbrechen ändert nichts.
4. **Dieselben Dateien erneut wählen** → „keine neuen Daten“. Beobachter sehen keinen Import.
5. Wenn eine Zeile FAIL zeigt oder die App andere Zahlen nennt als das Skript: Ausgabe von Schritt 1 und Vorschau-Meldung melden.

Optional für Prüfer mit DB-Zugriff: `scripts/staging-uat/reconcile.sql` (nur lesend) vergleicht die gespeicherten Zahlen
mit denselben Werten. Das ist nicht nötig für deine Abnahme.

## Grenzen (ehrlich offen)

* Echte Geräte (iPhone/Safari/PWA mit Cache), Rückfall auf einem Gerät und private Originale im Browser sind nicht
  automatisierbar. Der Staging-Build cached bewusst nichts.
* PASS beweist Mengen und Werte für Kriege, Angriffe, Angriffsbelege und Missed-Einträge. **Nicht bewiesen** sind Zusatzbelege (CWL Stats, Raids, Season, Capital, War Stats) und die daraus abgeleiteten Wertungen; dafür gelten die synthetischen Soll-Wert-Tests und deine Sichtprüfung.
* Zuordnung gegen echte API-Daten ist mit synthetischen Fixtures bewiesen, mit Echtdaten erst in diesem Schritt.
* **Restgate 19.12. (Soll-Werte Season/Members/Missed-Abdeckung, Details im Fachvertrag „Soll-Wert-Nachweis …“):** `verify-originals.mjs` prüft zusätzlich Season (Zuordnungsentscheidung und Werte), Clan Members (Werte, Datum aus der Datei) und die Menge der Kriege mit vollständigem Missed-Log gegen eine nach Überschriftennamen unabhängig berechnete Erwartung: an Olivers Originalen **PASS** (Season 60/51 Zeilen, 75 Zeilen nach Bestätigung; Members 35 von 44; 194 von 200 Kriegen vollständig), Mutation am App-Code → FAIL, Aurora-Satz PASS. Befund: der ältere Season-Export (21 von 51 Namenstreffer, 35 bekannt) löst den Dialog „Clan-Zuordnung unsicher“ aus. **Nachtrag Teil 2 (19.12., Oliver: „Letzte Kriege“ begründet auslassen, übrige Typen an Originalen absichern):** zusätzlich CWL Stats (7/7 Runden eindeutig zugeordnet; Runden, Angriffs-/Verteidigungswerte, Rangliste, Spieleraggregate), War Stats (2 Dateien als getrennte Snapshots) und Clankapital (10 Wochenenden) an den Originalen **PASS** mit Mutationskontrollen. **Raids (Limit 1 und Limit 52, nachgereicht 19.12.): an den Originalen mit allen 19 Dateien PASS** (33 Spieler, 11.12.2026 datiert, 231 Werte; 106 Spieler als undatierter Snapshot, Summen wie im Fachvertrag). Weiter offen: Letzte Kriege dauerhaft ausgelassen (Entscheidung im Fachvertrag), 111 Missed ohne Krieg bleiben unbekannt, Höchstlimit des Exports unbelegt.
* **Nacharbeit nach unabhängigem Review (Opus, 18.12., [Kommentar](https://github.com/Smolmig/cwl_planer/pull/492#issuecomment-7855404886); kein P0):** P1 behoben: die externe UAT fährt jetzt die neuen Entscheidungsdialoge (Szenarien 11 Season, 12 Members-Datum; Hilfsmodul `scripts/staging-uat/import-dialogs.cjs`, lokaler Browser-Test `tests/staging-uat-dialogs.test.cjs` 6/6). P2 behoben: ein einzelner Namenstreffer gilt nicht mehr als sicher (Namensmehrheit UND Hälfte bekannt). P3: bekannte Spieler tenantgebunden aus der DB (`readKnownPlayerTags`), sichtbarer Grund bei gesperrtem Datumsknopf, UTC-Obergrenze/clientseitige Untergrenze/Namensquelle dokumentiert (Fachvertrag), Testlücken geschlossen (Rückprüfung ignoriert Fremdclan-Zeilen, echter Datumsbericht, Texte ohne Doppelungen). Lokal 1508/1508. **Nachreview ([Kommentar](https://github.com/Smolmig/cwl_planer/pull/492#issuecomment-7855802420), Head `bb098b39`): kein P0/P1/P2 im Produktcode, App deploybar.** Folgekorrekturen im UAT-Skript: Szenario 12 nutzt den morgigen Tag statt 2999-01-01 (die echte Validierung meldet dort „ungültiges Datum“, nicht „Zukunft“); der Harness-Test nutzt jetzt die echte `validateExportDate`; die Untergrenze wird aus ALLEN Kriegen des Clans (auch Nicht-`cp:`-Kriege) berechnet; `readKnownPlayerTags` sortiert deterministisch. **Nicht lokal prüfbar, offen:** die neuen UAT-Szenarien gegen die echte Testseite (nach Bereitstellung des gemeinsamen Kandidaten mit `expected_sha`, Chromium und WebKit), echtes iPhone/Safari für das Datumsfeld.
* **Lokale Originalprüfung 18.12. (Olivers Exporte vom 15.12., 17 Dateien, ein Clan): PASS** für Kriege (199), eigene Angriffe (4.138), Angriffsbelege beider Seiten (7.988) und Missed-Einträge (185, Summe 234), jeweils Menge und Werte. Nicht übernommen, weil nicht aus dem Inhalt beweisbar: Letzte Kriege (2 Dateien, kein Zeitraum); Clan Members (1 Datei) wartet auf die bewusste Bestätigung des Exportdatums (aus der Datei gelesen: 15.12.2026); 111 Missed-Einträge ohne Attack-Log-Krieg, 1 zu neuer Krieg, 1 Fremdclan-Krieg. Season Stats (2 Dateien) werden seit der Namenszuordnung (siehe Fachvertrag) übernommen (40 und 35 bekannte Spieler, strenge Zuordnung), bleiben aber unabhängig unbewiesen.
* Im Browser zeigt die Vorschau „Auf einen Blick“ und nach dem Speichern „Gespeichert und geprüft“ (Rückprüfung). Beides ist mit synthetischen Daten und simulierten Tabellen bewiesen, **nicht** an der echten Oberfläche und nicht auf einem Gerät.

## Koordinierte Integration mit #493, #495, #496

**Technisch geprüfter Anwendungs- und Migrationsstand von #492:** Commit `84cb667` (UAT-Skriptfix `6edf7b2`; Nachweis-Delta zur lokalen Originalprüfung siehe PR) (Branch `feat/269-clashperk-b`),
CI 27 grün/1 übersprungen, lokal 1460/1460 plus neue Tests. Spätere Commits ändern Prüfskripte, Tests und Dokumentation, nicht Importlogik oder Migrationen (maßgeblich ist der PR-Head).
Die TEST-Seite wurde von #492 nicht aktualisiert. Der koordinierte Kandidat `244927b` (von #495) ist bereitgestellt; die Import-UAT lief dagegen in Chromium und WebKit erfolgreich ([Lauf 50279004679](https://github.com/Smolmig/cwl_planer/actions/runs/50279004679), nach Sortierfix `6edf7b2`).

**TEST-Datenbankänderungen (Test-Supabase `pstthfgrkoklqstyftnx`), Stand der Migrationen:**

| Reihenfolge | Änderung | Stand in TEST |
| --- | --- | --- |
| 1 | `20261217101500_clashperk_undated.sql` | angewendet |
| 2 | `20261217180000_clashperk_stored_context.sql` | angewendet |
| 3 | `20261217190000_clashperk_cwl_ambiguity.sql` (unverändert, so angewendet) | angewendet (Erstfassung) |
| 4 | `20261218100000_clashperk_cwl_ambiguity_v2.sql` (`create or replace`, idempotent) | **angewendet** im koordinierten Kandidaten `244927b` (Schema `20261218100000`, laut #495-Thread); ersetzt die zuvor manuell eingespielte Zwischenfassung |
| 5 | `public.cwl_staging_reset_import_baseline()` (`scripts/staging-uat/baseline.sql`, testprojektlokal, keine Migration) | angewendet in gehärteter Fassung; #495 darf sie ersetzen |

Die Migrationshistorie wird nicht umgeschrieben: Schritt 4 wird mit `apply_migration` als eigene Version eingetragen. Danach
`scripts/staging-uat/schema-fingerprint.sql` in TEST ausführen und mit der CI-Zusammenfassung „Import schema fingerprint“ des
Kandidaten vergleichen (gleiche md5 je Funktion).

**UAT gegen den gemeinsamen Kandidaten:**

* Datenbankverträge (Restore mit Ambiguität, Fingerprint, Isolation, Integrität, Rollen, Wiederholung) laufen in der CI des
  gemeinsamen Branches auf einer Wegwerf-Datenbank: `clashperk-atomic-import-sql-ci.yml`, `portable-atomic-multi-clan-restore-ci.yml`.
* Echte Testseite: `gh workflow run staging-authenticated-uat.yml --ref <Branch mit dem Workflow> -f expected_sha=<App-SHA laut stand.json>`
  (Secrets `CWL_STAGING_UAT_*`; Origin `https://cwl-planer-test.github.io` und Test-Supabase sind fest verdrahtet, es gibt keinen Override). Der Lauf setzt je Szenario den Baseline-Zustand zurück, braucht also die Reset-Funktion.
* Pipeline-Zusammenarbeit: Import-Orchestrierung unverändert in `importClashPerkFiles` (`cwl-stats.mjs`); Shell (#496) und
  Labor (#495) rufen sie auf, ohne Importcode zu ändern. `tests/clashperk-oracle.test.cjs` sichert die Reihenfolge.

