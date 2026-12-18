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

## Deine Schritte (ca. 15 Minuten)

1. **Zählen (lokal, nichts hochladen).** Im Repo-Ordner:
   `python3 scripts/clashperk/original-inventory.py <Ordner-oder-ZIP-mit-deinen-Exporten>`
   Die Ausgabe enthält nur Zahlen. Notiere „Angriffslog: eindeutige Angriffsschlüssel / eigene / gegnerische / War-IDs“ und
   „Missed: eindeutige Einträge / Summe“. Für die Inventur vom 15.12.2026 galten: 200 War-IDs, 8.033 eindeutige
   Angriffsschlüssel (4.161 eigene, 3.872 gegnerische), 296 Missed-Einträge, Summe 378.
2. **Anmelden** als Owner auf der TEST-Seite, Clan wählen, **Statistik → Import**.
3. **Alle Dateien gemeinsam auswählen** (alle neun Typen, auch mehrere Exporte je Typ). Es erscheint keine Frage nach
   Zeitraum, Modus oder Exportdatum.
4. **Vorschau lesen.** Erwartet: neue Kriege ≤ War-IDs aus Schritt 1; jede nicht übernommene Datei steht mit Grund da
   (zum Beispiel zu junge Kriege, andere Clans, nicht eindeutig zuordenbar). Nichts wird als 0 erfunden. Ein Abbrechen ändert nichts.
5. **Übernehmen.** Danach SQL-Editor des TEST-Projekts, Datei `scripts/staging-uat/reconcile.sql` einfügen und ausführen
   (nur lesend). Vergleich:

   | Prüfwert | Soll |
   | --- | --- |
   | `own_attacks` | eigene Angriffsschlüssel aus Schritt 1, abzüglich der in der Vorschau ausgelassenen Kriege |
   | `regular_wars + cwl_wars` | „Neue Kriege“ der Vorschau |
   | `missed_sum` | höchstens Summe aus Schritt 1 (nur zugeordnete Kriege) |
   | `untouched_api_wars` | vor und nach dem Import gleich |
6. **Wiederholen:** dieselben Dateien erneut wählen → „keine neuen Daten“, Zahlen aus Schritt 5 unverändert.
7. **Teilen:** (nur nach Reset im TEST-Labor #495 oder an einem zweiten Testclan) erst Angriffslogs, dann CWL Stats und
   Raids einzeln wählen → gleiche Endzahlen wie beim gemeinsamen Import.
8. **Rollen:** als Beobachter ist kein Import sichtbar; Clanwechsel während offener Vorschau verwirft sie.

Abweichung = Bug. Bitte mit Zahlen aus Schritt 1 und 5 und der Vorschau-Meldung melden.

## Grenzen (ehrlich offen)

* Echte Geräte (iPhone/Safari/PWA mit Cache), Rückfall auf einem Gerät und private Originale im Browser sind nicht
  automatisierbar. Der Staging-Build cached bewusst nichts.
* Die Zählskript-Zahlen prüfen Menge und Zuordnung, nicht jede einzelne Zeile gegen deine Spielerrealität.
* Zuordnung gegen echte API-Daten ist mit synthetischen Fixtures bewiesen, mit Echtdaten erst in diesem Schritt.

## Integration in #496 (App-Shell) und #495 (TEST-Labor)

* Parser, Evidenz und Datenbankzugriff (`cwl-clashperk-xlsx.mjs`, `cwl-clashperk-evidence.mjs`, `cwl-clashperk-import-db.mjs`)
  sind DOM-frei und ohne Shell-Abhängigkeit. Die Orchestrierung steckt in `importClashPerkFiles` (`cwl-stats.mjs`); eine
  neue Oberfläche ruft dieselbe Reihenfolge auf (Test `clashperk-oracle.test.cjs` sichert sie gegen unbemerkte Änderung).
* Eine spätere Extraktion der Orchestrierung in ein UI-freies Modul ist eine reine Verschiebung; sie ist **nicht** Teil
  dieses Auftrags und würde die externe UAT erneut erfordern.
* #495 darf `cwl_staging_reset_import_baseline()` (nur TEST) nutzen oder ersetzen; die Import-Schreibpfade (`cwl_clashperk_batch`)
  bleiben unverändert.
