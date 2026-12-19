# TEST-Migrationen ohne wiederholte Tool-Bestätigung (#494)

Ziel: geprüfte SQL-Änderungen am **Test-Supabase `pstthfgrkoklqstyftnx`** per Freigabe in der GitHub-App statt per MCP-Bestätigung. Produktion ist nicht beteiligt.

## Aufbau
- **Quelle (Quellrepo):** `scripts/staging/migrations/NNNN_name.sql` (aufsteigend, nie nachträglich ändern), Runner `scripts/staging/migrate/{guard,apply,package}.cjs`, Workflow-Vorlage `scripts/staging/migrate/test-repo/migrate.yml`. Tests: `tests/staging-migrate.test.cjs`.
- **Ausführung (Testrepo):** `.github/workflows/migrate.yml`, `migrate/`, `migrations/` (+ `manifest.json` mit SHA-256). Erzeugt/aktualisiert mit `scripts/staging/migrate/sync-to-testrepo.sh <klon>`. Unabhängig von Merges im Quellrepo. Das App-Deployment darf diese drei Pfade nicht löschen.
- **Secret:** `TEST_DB_URL` nur in der GitHub-Environment `staging-test` des Testrepos. Nie im Chat, in Logs, Eingaben oder Artefakten.

## Schutzmechanismen
1. Workflow nur `workflow_dispatch`, nur `main`, Environment `staging-test` mit Pflicht-Reviewer; Berechtigung nur `contents: read`.
2. Runner lehnt jede URL ab, die nicht eindeutig das Test-Projekt ist (Pooler-User `postgres.pstthf…` oder Host `db.pstthf….supabase.co`) oder die Produktionsreferenz enthält; Datenbank muss `postgres` sein.
3. Zusätzlich serverseitig: Staging-Marker `cwl_staging_pstthfgrkoklqstyftnx.rotate_logins()` muss existieren (Produktion hat ihn nicht), sonst Abbruch.
4. Manifest: Projekt = Test, SHA-256 je Datei, aufsteigende Namen, keine Datei außerhalb des Manifests; Datei muss den Staging-Marker referenzieren; abgelehnt werden Produktionsreferenz, Rollen-DDL, `drop database/schema public`, Backend-Abbruch, Schlüsselmaterial, Server-Dateizugriff.
5. Alle offenen Migrationen laufen gebündelt in **einer** Transaktion zusammen mit den Einträgen in `applied_migrations` (Prüfsumme). Eine nach Anwendung veränderte Datei bricht ab. Fehler = Rollback.
6. **Probelauf:** `dry-run` führt alle offenen Migrationen wirklich aus (als ein Bündel in **einer** Transaktion, spätere sehen die früheren) und endet mit `rollback`; danach prüft der Runner, dass nichts bestehen geblieben ist (auch nicht die Protokolltabelle). Standard ist dry-run. `apply` führt **immer zuerst den Probelauf** aus und wendet erst danach dasselbe Bündel atomar an (alles oder nichts).
7. Das ersetzt keine Prüfung: Änderungen kommen vorher durch PR/CI; Freigaben werden **pro Entwicklungspaket** einmal erteilt.

## Deine einmaligen Schritte (alles auf github.com, iPhone-tauglich)
1. **Test-Supabase** (nicht Produktion!) → Projekt `pstthfgrkoklqstyftnx` → *Connect* → **Session pooler** kopieren (Benutzer `postgres.pstthfgrkoklqstyftnx`, Port 5432). Kennwort ggf. unter *Settings → Database* nur im Test-Projekt zurücksetzen.
2. **Testrepo** `cwl-planer-test/cwl-planer-test.github.io` → *Settings → Environments → New environment* `staging-test`:
   - *Required reviewers*: du.
   - *Deployment branches*: nur `main`.
   - *Environment secrets*: `TEST_DB_URL` = die Pooler-URL mit Kennwort.
3. *Actions → TEST-Migrationen → Run workflow*: erst `dry-run`, dann `apply`, jeweils in der App genehmigen.
4. Danach: `select * from cwl_staging_pstthfgrkoklqstyftnx.rotate_ci_login();` im Test-SQL-Editor (oder über den Runner, sobald du das willst) und Kennwort als Secret `CWL_STAGING_UAT_LABCI` im **Quellrepo** ablegen.

Der Workflow ist bereits im Testrepo (inert, bis Environment und Secret existieren). Die erste Migration `0001_lab_sim_ci.sql` ersetzt damit die ausstehende MCP-Bestätigung (`install-pending.sql` bleibt als Alternative).

## Enthaltene Migrationen
- `0001_lab_sim_ci.sql`: Simulationsclan-Funktionen, `scope`, CI-Identität `labci`, Probe.
- `0002_sim_roster_time.sql`: Simulations-Roster mit Nachdatierung (Variante A), Simulationsuhr. Lokal gegen echtes Produktschema geprüft; der Probelauf prüft sie erneut in der Test-DB (Rechte, Eigentümerwechsel des Helfers).
- `0003_clashperk_cwl_ambiguity_v2.sql`: aus der geprüften Produkt-Migration `20261218100000_clashperk_cwl_ambiguity_v2.sql` (#492) erzeugt (`scripts/staging/migrate/product-migration.cjs`, `--check` in Test und lab-db). Eigene `begin/commit` werden entfernt (der Runner führt alles in einer Transaktion aus, sonst würde der Dry-Run-Rollback ausgehebelt; der Runner lehnt solche Dateien jetzt ab) und ein Marker-Schutz vorangestellt. Idempotent (`create or replace`); `20261217190000` bleibt unverändert, die Historie wird nicht umgeschrieben.
- `0004_import_baseline.sql`: TEST-lokale Basislinie `cwl_staging_reset_import_baseline()` für die Import-UAT (#492), aus `scripts/staging-uat/baseline.sql` erzeugt, idempotent.
- `0005_sim_raid.sql`: Raid-Wochenenden im Simulationsclan über den regulären Collector-Schreibweg `cwl_record_grind_raid_campaign_evidence` (`cwl_lab_sim_raid`). Der globale Raid-Schalter wird nur innerhalb derselben Transaktion gesetzt und zurückgesetzt. Lokal gegen das echte Produktschema mit Sollwerten geprüft (`scripts/staging/lab/tests/sim-raid.sql`: einmal gespeichert, Wiederholung dedupliziert, altes/laufendes Wochenende nie, fremder Clan abgewiesen, Schalter unverändert, Reset räumt auf).
- `0006_sim_raid_window.sql`: ersetzt `cwl_lab_sim_raid` (0005 bleibt unverändert): die Simulations-Kampagne wird so aufgespannt, dass sie jedes übergebene beendete Wochenende abdeckt (höchstens 120 Tage zurück). Lokal mit Sollwerten geprüft; zusätzlich schreibt die Labor-Oberfläche Roster- und Raid-Szenarien jetzt über `cwl_lab_sim_roster`/`cwl_lab_sim_raid` (Haken „Ergebnisse in der App sichtbar machen"), DB-E2E mit Sollwerten (13 Spieler beobachtet, 12 anwesend, 2 Raid-Beobachtungen, Raid-Schalter unverändert).
- `0007_plan_restore_donation_samples.sql` (Review-Befunde P2, 18.12.; **in TEST angewendet** am 18.12. mit 0006, Workflow-Lauf 50310814601): (1) „Planung“ zurücksetzen leert das Clanprofil (`cwl_cloud_profiles`); es wird jetzt in den Snapshot aufgenommen (auch wenn keine Registerzeilen existieren) und beim Restore zurückgeschrieben; der Restore meldet Soll/Ist je Tabelle (`verified`/`mismatches`, die Labor-Oberfläche zeigt Abweichungen an; der vom Profil-Trigger angelegte eine Profil-Snapshot zählt nicht als Abweichung). Test `scripts/staging/lab/tests/plan-reset-restore.sql` (rot gegen die alten Funktionen, grün mit 0007). (2) `lab_shift_clan_times` verschiebt zusätzlich `private.cwl_grind_donation_samples`, sodass Spenden-Kampagnen in Simulationsclans auf der Simulationszeitachse liegen; Test `sim-donation-campaign.sql` (rot ohne 0007). Das Zurücksetzen von „Planung“ bei Praxisclans ist damit in TEST wieder zulässig (Snapshot vorher in der Labor-Anzeige prüfen).
- `0008_sim_cwl_archive.sql` (in TEST angewendet 19.12., Lauf 50409604759): `cwl_lab_sim_cwl_archive` schreibt für den eigenen Simulationsclan Gruppen- und Aufstellungsarchiv (`cwl_group_archives`, `cwl_own_lineup_archives`) – dasselbe, was im Betrieb der Statusdienst mit service_role tut, mit denselben CHECK-Regeln und den echten Triggern (nur monoton fortschreiben; Aufstellung ab Kriegsstart gesperrt). Grundlage für das Szenario „Komplette CWL“ und die Goldpass-Testziehung. Ablehnungen: nicht-Simulationsclan, fremder Testadmin, falsche Saison/Tag/Tags. Test `tests/staging-lab-db-goldpass.test.cjs`.
- `0009_goldpass_draw_sim_only.sql` (**Freigabe offen**): Beim ersten Labor-UAT gegen die Test-DB (Lauf 50426024537) scheiterte die Ziehung an der Staging-Prüfregel `staging_no_draw` (`official IS NULL` auf `cwl_goldpass_raffles`, seit dem Staging-Aufbau, verhindert jede Ziehung in TEST). Für die beauftragte Testziehung ersetzt 0009 diese Regel durch einen Trigger, der ein gespeichertes Ergebnis nur noch für Simulationsclans (`lab_clans.kind='sim'`) zulässt; Praxisclans, synthetische CI-Clans und alle anderen bleiben gesperrt (Test: Direkt-Insert für einen Praxisclan wird abgelehnt). Die Sperre bei `cwl_activity_campaigns` (Games Champion) bleibt unverändert.

## Gebündelte Freigabe
Eine Genehmigung der Environment gilt für einen Workflow-Lauf und damit für das **gesamte Paket** aller offenen Migrationen (Probelauf + Anwenden). Pro Entwicklungspaket genügt also eine Freigabe: neue `NNNN_*.sql` in `scripts/staging/migrations/`, `sync-to-testrepo.sh`, Testrepo pushen, Workflow `apply` starten und einmal genehmigen. Fehler im Probelauf verhindern das Anwenden.

## Grenzen / Status
Implementiert und getestet: URL-/Manifest-Schutz, Paketierung und Skripterzeugung (7 Node-Tests) sowie `selftest.sh` gegen ein **echtes lokales Postgres 16** (Dummy-Marker): dry-run hinterlässt nichts, ein Fehler in Migration 2 rollt auch Migration 1 zurück, apply committet beide. **Nicht ausgeführt:** der Workflow selbst und jede Verbindung zu Supabase (Secret fehlt; GitHub-Secrets sind aus der Entwicklungsumgebung gesperrt). Die SQL von `0001` selbst braucht das echte Supabase-Schema (`auth`, `public.cwl_*`) und wurde daher nicht lokal ausgeführt; der Probelauf im Workflow prüft sie als Erstes gegen die echte Test-DB, ohne etwas zu hinterlassen.

## Arbeitsweise bei freigegebenen Paketen (18.12.)

Für ein freigegebenes Paket direkt `mode=apply` starten: der Lauf führt zuerst den Rollback-Probelauf und nur bei Erfolg denselben Bündel-Commit im **selben** genehmigten Lauf aus. Ein separater, genehmigungspflichtiger Dry-Run ist nur bei konkret begründetem Zusatzbedarf sinnvoll (erste Inbetriebnahme, geänderte Schutzregeln). Der Nutzer genehmigt die Environment `staging-test`, nicht den Workflowstart; der Agent startet den Workflow, genehmigt aber nie selbst. Der Environment-Schutz bleibt unverändert. Erster Praxisfall: Paket `9104ed7` (0003–0005), Dry-Run 50272470002 grün.
