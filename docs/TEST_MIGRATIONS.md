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
5. Jede Migration läuft einzeln in **einer** Transaktion zusammen mit dem Eintrag in `applied_migrations` (Prüfsumme). Eine nach Anwendung veränderte Datei bricht ab. Fehler = Rollback.
6. Standard ist **dry-run** (zeigt nur, was passieren würde).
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

## Grenzen / Status
Implementiert und lokal getestet: URL-/Manifest-Schutz, Paketierung (5 Tests). **Nicht ausgeführt:** der Workflow selbst und jede echte DB-Verbindung (Secret fehlt; GitHub-Secrets sind aus der Entwicklungsumgebung gesperrt). SQL von `0001` wurde nicht gegen Postgres getestet; seine Probe im Paket macht den Lauf bei Fehlern wirkungslos (Rollback).
