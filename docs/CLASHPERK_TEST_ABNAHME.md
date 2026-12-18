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
   Das Skript zählt unabhängig in den Dateien (Python, kein App-Code), lässt die echte Importpipeline darüber laufen und
   gibt **PASS/FAIL** aus: Der Import darf nie mehr nehmen, als in den Dateien steht, und jede Auslassung steht mit Grund da.
   Die Ausgabe enthält nur Zahlen und Gründe. Referenz der Inventur 15.12.2026: 200 War-IDs, 8.033 eindeutige
   Angriffsschlüssel (4.161 eigene, 3.872 gegnerische), 296 Missed-Einträge, Summe 378.
2. **Anmelden** als Owner auf der gemeinsamen TEST-Seite (Stand aus dem koordinierten Kandidaten), Clan wählen,
   **Statistik → Import**, **alle Dateien gemeinsam** wählen. Es gibt keine Frage nach Zeitraum, Modus oder Exportdatum.
3. **Vorschau lesen** (Zahlen entsprechen dem Skript-Ergebnis „Import würde nehmen“), **Übernehmen**. Abbrechen ändert nichts.
4. **Dieselben Dateien erneut wählen** → „keine neuen Daten“. Beobachter sehen keinen Import.
5. Wenn eine Zeile FAIL zeigt oder die App andere Zahlen nennt als das Skript: Ausgabe von Schritt 1 und Vorschau-Meldung melden.

Optional für Prüfer mit DB-Zugriff: `scripts/staging-uat/reconcile.sql` (nur lesend) vergleicht die gespeicherten Zahlen
mit denselben Werten. Das ist nicht nötig für deine Abnahme.

## Grenzen (ehrlich offen)

* Echte Geräte (iPhone/Safari/PWA mit Cache), Rückfall auf einem Gerät und private Originale im Browser sind nicht
  automatisierbar. Der Staging-Build cached bewusst nichts.
* Die Zählskript-Zahlen prüfen Menge und Zuordnung, nicht jede einzelne Zeile gegen deine Spielerrealität.
* Zuordnung gegen echte API-Daten ist mit synthetischen Fixtures bewiesen, mit Echtdaten erst in diesem Schritt.

## Koordinierte Integration mit #493, #495, #496

**Technisch geprüfter Anwendungs- und Migrationsstand von #492:** Commit `84cb667` (Branch `feat/269-clashperk-b`),
CI 27 grün/1 übersprungen, lokal 1460/1460 plus neue Tests. Spätere Commits ändern nur Dokumentation.
Die TEST-Seite wurde von #492 nicht aktualisiert (läuft laut Testrepo auf dem Stand von #495).

**Noch ausstehende TEST-Datenbankänderungen (Test-Supabase `pstthfgrkoklqstyftnx`, nur nach Freigabe des Basiskandidaten):**

| Reihenfolge | Änderung | Stand in TEST |
| --- | --- | --- |
| 1 | `20261217101500_clashperk_undated.sql` | angewendet |
| 2 | `20261217180000_clashperk_stored_context.sql` | angewendet |
| 3 | `20261217190000_clashperk_cwl_ambiguity.sql` (unverändert, so angewendet) | angewendet (Erstfassung) |
| 4 | `20261218100000_clashperk_cwl_ambiguity_v2.sql` (`create or replace`, idempotent) | **ausstehend**; in TEST liegt außerdem eine manuell per SQL eingespielte Zwischenfassung (nur Funktion), v2 ersetzt sie |
| 5 | `public.cwl_staging_reset_import_baseline()` (`scripts/staging-uat/baseline.sql`, testprojektlokal, keine Migration) | angewendet in gehärteter Fassung; #495 darf sie ersetzen |

Die Migrationshistorie wird nicht umgeschrieben: Schritt 4 wird mit `apply_migration` als eigene Version eingetragen. Danach
`scripts/staging-uat/schema-fingerprint.sql` in TEST ausführen und mit der CI-Zusammenfassung „Import schema fingerprint“ des
Kandidaten vergleichen (gleiche md5 je Funktion).

**UAT gegen den gemeinsamen Kandidaten:**

* Datenbankverträge (Restore mit Ambiguität, Fingerprint, Isolation, Integrität, Rollen, Wiederholung) laufen in der CI des
  gemeinsamen Branches auf einer Wegwerf-Datenbank: `clashperk-atomic-import-sql-ci.yml`, `portable-atomic-multi-clan-restore-ci.yml`.
* Echte Testseite: `gh workflow run staging-authenticated-uat.yml --ref <Branch mit dem Workflow> -f expected_sha=<App-SHA laut stand.json>`
  (Secrets `CWL_STAGING_UAT_*`, TEST-Origin und Projekt sind voreingestellt; `UAT_ORIGIN`/`UAT_API` nur für ein anderes
  TEST-Hosting, die Allowlist verbietet Nicht-TEST-Ziele). Der Lauf setzt je Szenario den Baseline-Zustand zurück, braucht also die Reset-Funktion.
* Pipeline-Zusammenarbeit: Import-Orchestrierung unverändert in `importClashPerkFiles` (`cwl-stats.mjs`); Shell (#496) und
  Labor (#495) rufen sie auf, ohne Importcode zu ändern. `tests/clashperk-oracle.test.cjs` sichert die Reihenfolge.

