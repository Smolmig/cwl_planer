---
name: cwl-release
description: Prepare and verify a CWL Planer Cloud release including SemVer, cache, help, changelog, integrated CI, migration gates and live verification.
---

# Release

Projektabgleich und unabhängige Prüfung zuerst. VERSIONING.md und aktuelle PR-Checkliste sind maßgeblich; Cloud und Offline separat. Die Skill-Anweisung erteilt keine Merge-/Deployment-Freigabe.

1. Tatsächlich veröffentlichte Version/Tag, main, Kandidaten-Head und laufende PRs prüfen. Bei mehreren Paketen einen konsistenten Integrationsstand bilden; Einzel-CI ist kein integrierter Nachweis. Keine parallelen Einzelmerges. Aktuellen main-Handoff und Regeln vor Integration gegen Feature-Branch prüfen; ältere Branch-Übergabe niemals über neuere main-Doku kopieren.
2. Fachlich Kein Release/PATCH/MINOR/MAJOR bestimmen. Für Cloud synchronisieren: cloud-version.json, APP_VERSION und Cacheparameter in cloud-app.html, Update-Verlauf in cloud-release-history.mjs, CHANGELOG.md, Einstellungsnotiz und Hilfe. Tatsächliches Releasedatum, bestehende Daten-/Speicherversionen und Offline-Version erhalten.
3. Relevante Tests und vollständige Regression aus aktuellen Workflows, insbesondere .github/workflows/regression.yml, auf dem konkreten Head bestätigen. Originallogs und skips prüfen. Browser-/SQL-Workflows nach geänderten Dateien und fachlichen Abhängigkeiten auswählen. Abhängigkeitshänger nicht als App-Testfehler oder grünen Test ausgeben. Bei Infrastrukturfehlern gezielt nur betroffene Jobs neu starten, soweit verfügbar; kein Commit nur zur künstlichen CI-Wiederholung.
4. Falls Datenbank betroffen, cwl-database-safety verwenden. Keine Migration ohne aktuelles Backup/Restore, Staging, ACL und Rückfallweg. Bei UI cwl-visual-qa verwenden; echte Geräteabnahme separat.
5. Erst nach beauftragter Freigabe und erfüllten Gates auf erwarteten Head mergen. Vorher tatsächlichen Deployment-Mechanismus prüfen: .github/workflows/publish-cloud-release.yml kann auf erfolgreicher main-Regression einen offiziellen Release anlegen. Kein vorzeitiger Merge, kein manueller Doppelrelease. Reine Docs/Test/Backup-Infrastruktur nicht künstlich versionieren.
6. Nach Merge tatsächliche main-CI, Release/Tag, bereitgestellte Assets/Version, produktive DB-Funktionen und repräsentative Live-Lesepfade überprüfen. Bei fehlendem Zugriff oder noch laufender CI ehrlich als offen dokumentieren. Keine tatsächliche Ziehung, Retention oder Planänderung als Release-Test.

## Ergebnis

Kurzer Bericht: Versionsklassifizierung, Merge-SHA, konkrete CI-/Release-/Deploy-Links, Backend- und Live-Prüfung, offene praktische UAT, Rückfallweg. Dokumentations-/Übergabegate aus AGENTS.md nach Merge/Release ausführen, führende Ablagen und tatsächliche Statuswerte auf main erneut prüfen, überholte aktive Einträge ersetzen. Keine Versionsnummer oder Testanzahl im Skill hardcodieren.

Test-Promotion und produktive Veröffentlichung getrennt prüfen. Exakten Artefakt-Commit, Schema, Prüfsummen und Zielrepo dokumentieren. Keine automatische TEST→LIVE-Promotion.
