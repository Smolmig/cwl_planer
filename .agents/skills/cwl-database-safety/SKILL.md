---
name: cwl-database-safety
description: Safely review CWL Planer Supabase data quality, migrations, permissions, backup and isolated restore or staging tests.
---

# Datenbank- und Wiederherstellungssicherheit

Projektabgleich, einschlägige Fachverträge und docs/CROSS_CLAN_PLAYER_DATA_ARCHITECTURE.md lesen. Supabase-Connector/CLI nur bei vorhandener autorisierter Umgebung verwenden; aktuelle technische Dokumentation bei neuen APIs prüfen. Keine Secrets oder private Rohdaten in öffentliche Issues, PRs oder Logs.

1. Zunächst lesend: exaktes Projekt/Schema, Tabellen/Funktionen/Trigger/RLS/ACL, Datenherkunft, Nullsemantik, Mandantengrenzen, echte Belege und aktuelle Funktionsdefinitionen vergleichen. Bestehende Health-SQLs in scripts/ nach tatsächlicher Eignung verwenden, vor Ausführung auf Schreibfreiheit prüfen. Keine unbeschränkten Massenabfragen.
2. Migration mit minimalem Scope, idempotenten/streng geprüften Ankern, transaktionaler Ausführung soweit möglich und konkretem Rückfallweg vorbereiten. Nicht autorisierte Änderungen, automatische Bereinigungen, echte Testziehungen oder Event-/Planmutationen ausschließen.
3. Isoliert mit tatsächlichem Schema und Rollen prüfen (vorhandene Supabase-/SQL-UAT-Workflows), synthetische Positiv-/Negativfälle, Fremdclans, Rechte, Mehrdeutigkeit, Mehrfachausführung, Rollback, sinnvolle Laufzeit. Ein PGlite-Test oder Stub ersetzt kein benötigtes vollständiges Schema. Keine Produktionsdaten zu Testzwecken kopieren, sofern nicht ausdrücklich autorisiert und geschützt.
4. Vor produktiver Migration: vollständige relevante CI, frisches verschlüsseltes Backup UND erfolgreicher isolierter Restore des konkreten Artefakts, nicht nur grüner Export. Workflows encrypted-backup.yml, test-encrypted-restore.yml und encrypted-origin-offsite-ci.yml prüfen; Wiederherstellung von privaten Tabellen, Zeilenzahlen, Provenienz und RLS nach aktuellem Vertrag nachvollziehen. docs/PORTABLE_BACKUP_FINAL_RELEASE_GATE.md ist ergänzende Referenz. Alte Datumsangaben nicht als aktuelle Nachweise verwenden.
5. Nur bei ausdrücklichem Implementierungs-/Freigabeauftrag und erfüllten Gates die geprüfte Migration anwenden. Vorher erneut aktuellen Funktions-/Schema-Fingerprint, Rollback-Definitionen und Nebenwirkungen prüfen. Bei Drift oder Fehler stoppen statt Sicherheitschecks abzuschwächen.
6. Danach lesend Funktionen, Rechte, Integrität, tatsächliche Auswirkungen und Collector-/Freshness-Status prüfen; Advisor-Befunde gegenüber Ausgangsstand einordnen. Kein produktiver Restore oder echter Draw zur Verifikation.

## Ergebnis

Dokumentiere exakte SQL-Datei/Migrations-ID, Head, Backup-/Restore-/Staging-Nachweise, Rechteprüfung, Rollback und Live-Status. Niemals einen ungeprüften Datenbestand als erfolgreich rekonstruiert darstellen.

Vor jeder Aktion Test-/Produktions-Ref gegen AGENTS.md prüfen. Bei Importen Dedupe, atomare Vorschau/Bestätigung, Schema, Rollen, Clan-Grenzen, fehlende Werte und Restore prüfen. Kein Produktionswrite im Entwicklungsauftrag.
