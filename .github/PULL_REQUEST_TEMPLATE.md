## Verbindliche Projektprüfung (auch Doku-/Test-PRs)

- [ ] Vor Beginn AGENTS.md, START_HERE, ACTIVE_PROJECT_HANDOFF, #121, zuständige Issues und aktuelle PR-/Release-/CI-Lage geprüft; Scope und bestehende Implementierung abgeglichen.
- [ ] Zuständiges Issue mit neuen Anforderungen/Entscheidungen, PR und tatsächlichen Ergebnissen aktualisiert. Keine doppelten Themen angelegt.
- [ ] ACTIVE_PROJECT_HANDOFF mit Commit/PR, tatsächlichen Tests, offenen Gates und nächster Aufgabe aktualisiert. Merge, Release, produktive Verifikation und manuelle Abnahme getrennt ausgewiesen; noch nicht erfolgte Schritte offen lassen.
- [ ] Dokumentationsgate gemäß AGENTS.md: führende Ablage aktualisiert, überholte aktive Statusangaben ersetzt, keine parallele Spezifikation angelegt; #121 nur bei relevanter Prioritäts-/Statusänderung.
- [ ] Vor Merge aktuellen main-Handoff und neue Regeln gegen Branch geprüft, neuere Dokumentation erhalten; nach Merge/Release tatsächlichen Stand erneut abgleichen und offene UAT-Gates nachtragen (noch offene Phase ausdrücklich markieren).

## Änderung aus Nutzersicht

_Was sehen oder nutzen Clanführer, Vize und Beobachter nach dieser Änderung anders?_

## Versionsentscheidung für die Cloud-App

- [ ] **Kein Cloud-App-Release** – nur interne Arbeiten, Doku oder Tests
- [ ] **PATCH** – Fehler, Sicherheit oder kleine UX-/Textkorrektur, keine eigenständige neue Funktion
- [ ] **MINOR** – neue rückwärtskompatible Funktion oder eigenständiger nutzbarer App-Bereich
- [ ] **MAJOR** – bewusste inkompatible Änderung mit Migration

**Begründung:** _Ein Satz zur Nutzerwirkung und warum diese Stufe zutrifft. Bei einem gemischten Release die höchste Stufe wählen._

**Version (falls Release):** `vX.Y.Z`

## Release- und Qualitätsprüfung

- [ ] Altdaten, gespielte Tage, Archive und Rollen unverändert bzw. Migration dokumentiert
- [ ] Hilfe-Seite geprüft/aktualisiert; nach Einführung von Englisch beide Sprachen gepflegt
- [ ] Öffentlicher `cloud-release-history.mjs`-Eintrag mit Datum, einfachem Titel und `releaseType`, neuester Settings-Changelog, `cloud-version.json`, Cloud-Cache und `CHANGELOG.md` synchron (nur bei Cloud-Release)
- [ ] Browser-/Rollen-/Mobile-Regressionen und bestehende Tests geprüft
- [ ] Neue Funktionen nicht als PATCH etikettiert, um nur die dritte Zahl zu erhöhen

Details: [VERSIONING.md](../VERSIONING.md). Die Offline-PWA hat einen eigenen Versionsstrang; historisch veröffentlichte Tags nicht ändern.


## Ziel / Umfang

Kurze Beschreibung und zugehörige Issues/PRs:

## Pflichtcheck vor Merge

- [ ] **Hilfe-Seite geprüft**: neue/geänderte Funktionen, Bezeichnungen, Statistiken, Rollen, Dialoge und Fehlerfälle mit allen betroffenen Hilfeabschnitten abgeglichen. Hilfetexte in diesem PR aktualisiert **oder** bewusst als unverändert geprüft. Cloud und separate Offline-PWA nach Bedarf unterschieden (#46).
- [ ] **Sprache geprüft**: deutsche Texte sind klar, konsistent und verständlich. Sobald Englisch implementiert ist (#177): dieselben UI-/Hilfetexte, Tooltips, Accessibility-Labels, Fehler- und Datums-/Zahlenformate in **DE und EN** aktualisiert und getestet. Deutsch bleibt Default.
- [ ] **Theme/Responsive geprüft**: Gold, Dark/Light (und vorhandene weitere Themes) sowie 320/390/430 px und Desktop geprüft, soweit UI betroffen. Bevorstehender Gold-Default (#46) darf bestehende bewusste Nutzerpräferenzen nicht überschreiben.
- [ ] **Daten- und Sicherheitsgrenzen geprüft**: bestehende Plan-/Statistikdaten, Rollen/RLS, Cloud vs. Offline und fremde Clanprofile nicht ungewollt verändert. Bei Import/Export (#176) Idempotenz, Provenienz, Backups und Konfliktvorschau berücksichtigt, soweit betroffen.
- [ ] **Regressionen dokumentiert**: relevante automatisierte Checks und/oder manuelle Browserprüfung; tatsächliche Safari-/Android-Praxisabnahme nicht ohne echten Test behaupten.

Weitere verbindliche UX-Regeln: [docs/UX_DESIGN_PRINCIPLES.md](../docs/UX_DESIGN_PRINCIPLES.md).

## Tests / Release-Status

- Durchgeführte Tests:
- Nicht getestete Punkte / bekannte Risiken:
- Pages-/Live-/Release-Status (nur bestätigen, wenn tatsächlich geprüft):
