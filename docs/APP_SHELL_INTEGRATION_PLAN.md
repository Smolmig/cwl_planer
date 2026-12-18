# Integrationsplan modulare App-Shell (Draft-PR #496)

Stand: 18.12.2026, Code-Head siehe PR #496. **Status: geplant. Nichts davon ist integriert, getestet gegen die echte App, gemergt, veröffentlicht oder auf TEST deployt.** Dieses Dokument ist der führende Plan für die langfristige Ablösung der monolithischen Oberfläche (`cloud-app.html`, 8205 Zeilen, `APP_VERSION v1.74.0`) durch die Shell aus `planner-ui/` im Obsidian-Gold-Design. Architektur: [APP_SHELL_ARCHITECTURE.md](APP_SHELL_ARCHITECTURE.md); Gastvertrag: [GUEST_DRAFT_CONTRACT.md](GUEST_DRAFT_CONTRACT.md); Analyse: [APP_CLEANUP_CONCEPT.md](APP_CLEANUP_CONCEPT.md).

## 1. Ziel und Leitplanken

- Ziel: modular erweiterbares Grundgerüst (Shell, Navigation, Tokens, Datenstand, Hilfe, Gast/Online) mit schrittweiser Übernahme der bestehenden Ansichten. Am Ende ersetzt die Shell die Monolith-Oberfläche; bis dahin bleibt die bestehende App der Standard.
- Bewahrt werden **alle** bestehenden Funktionen, Fachregeln und Datenbestände (Cloud-Profile, Aufstellungen/Sperren, Backups, Rollen/RLS, Statistik, Archiv, Goldpass). Die Shell ändert keine Datenverträge (`CLOUD_PORTABLE_BACKUP_CONTRACT`, Supabase-Schema, Auth, RLS, Planungssolver `cwl-planning-core.js`).
- Strangler-Prinzip: neue Oberfläche wächst neben der alten, per Schalter zuschaltbar, alte Oberfläche wird erst nach Abnahme je Ansicht entfernt. Kein Big-Bang.
- Ausdrücklich **nicht** Teil dieses Plans bzw. nicht freigegeben: Merge, Release, Produktion, Überschreiben der TEST-Seite oder bestehender Kandidaten, Änderungen an den Branches von #492/#493/#495/#445.

## 2. Verifizierte Ausgangslage

| Punkt | Befund |
|---|---|
| Monolith | `cloud-app.html` mit 16 Ansichten: `view-account, activity-goldpass, archive, clan-management, cwl-season, goldpass, help, install, members, more, more-settings, plan, settings, stats, summary, updates`; `cloud-sync.mjs` (3394 Zeilen) exportiert `window.CWLCloud` (Zeile 1322). |
| Shell | `planner-ui/` isoliert, nur Preview (`preview.html`, läuft nur lokal), keine Referenz aus der bestehenden App (Test belegt). Nutzt unverändert `cwl-planning-core.js` und `cwl-stats-core.mjs`. 44 Tests (19 Core, 25 Browser, WebKit zusätzlich in CI). |
| Gast | Entschieden und umgesetzt: browserlokal, keine Cloud, kein Gastbackup, bewusstes Zurücksetzen, keine automatische Kontoübernahme. Altdaten des Offline-Planers (`cwl_planer_mobile_v9`) werden nur lesend erkannt, Übernahme nur per Klick. |
| Staging-Builder | `scripts/staging/candidate.sh` kopiert nur flache Root-Dateien `^[a-zA-Z0-9_-]+\.(mjs\|js\|css\|png\|svg\|webmanifest)$` plus `cloud-app.html`, `cloud-version.json`. Unterordner (`planner-ui/`) fallen **konstruktiv** heraus. `build.cjs` setzt verankerte String-Edits (siehe 5) und verbietet Verweise auf Produktion. Der Builder von `main` (`build_clashperk_staging_preview.cjs`) kennt kein `.css`, der von #495 schon. |
| Konfliktflächen | #492 ändert `cloud-app.html` nur um wenige Zeilen im Statistik-Importtext (~4858–4874); #445 berührt `cloud-app.html` (~8477) und `cloud-sync.mjs` (~912, Grind-Retention); #493/#495 verändern Staging-Skripte/Workflows, nicht die Oberfläche. `main` = `f334b9b3`. |
| Nicht prüfbar | GitHub-Pages-Quelle (API per Proxy 403): ob `planner-ui/` nach einem Merge öffentlich erreichbar wäre, ist **unbekannt**; Annahme: ja (Branch-Auslieferung). Die Preview hat deshalb einen Host-Schutz. |

## 3. Zielarchitektur der Integration

**Schichten:**
1. **Shell** (`planner-ui`): Layout, Navigation (rollenabhängig A/B), Tokens, Datenstand, Hilfe, Gast-/Kontomodus. Kennt keine Supabase-Details.
2. **Ports/Adapter:** schmale Schnittstellen zwischen Shell und bestehender Fachlogik. Phase 0 inventarisiert sie; bisher verifiziert sind die Plan-/Sperrregeln (`lineupPlayer`, `playerSnapshot`, `playedPrefixLength`, `lastUnlockableDay`, `unlockDay`, `reviewLockedForVize`, `planIsLocked`, `usedInLockedDay`, `apiManagedRosterMember`, Lock-Form `{locked, lineup, snapshots, source?, warTag, season, endTime}`) und `window.CWLCloud`. Alles Weitere wird in Phase 0 gegen den Code belegt, nicht angenommen.
3. **Bestehende Ansichten als Slots:** Shell hostet die vorhandenen `#view-*`-Abschnitte zunächst unverändert (Brückenmodus), danach werden sie einzeln durch Shell-Ansichten ersetzt.

**Eintrittsform:** ein einziger, kleiner Loader-Hook in `cloud-app.html` (dynamischer Import eines flachen Root-Moduls, nur bei aktivem Schalter `?shell=1` bzw. gespeicherter Präferenz). Standard bleibt die alte Oberfläche. Der Hook ist die **einzige** Monolith-Berührung der Phase 1 und wird erst nach Klärung der Basis (6) und mit Überlappungsprüfung gegen #492/#445 gesetzt.

**Dateiform (flach):** Die Builder verlangen Root-Dateien. Empfehlung: Shell-Module beim Integrationsschritt einmalig als `shell-*.mjs` (CSS als `shell-*.css` bzw. in ein `.mjs` eingebettet) nach Root verschieben/spiegeln; alternativ Builder erweitern. Beides berührt gemeinsame Infrastruktur und wird erst mit #493/#495-Eigentümern abgestimmt. Bis dahin bleibt `planner-ui/` bestehen und ist von Builds ausgeschlossen.

## 4. Phasen und Gates

Jede Phase endet mit grüner CI (inkl. Regressionssuite und WebKit), dokumentiertem Head, eigener unabhängiger Prüfung und Nutzerfreigabe zur nächsten Phase.

| Phase | Inhalt | Gate zum Start | Nachweis zum Abschluss |
|---|---|---|---|
| 0 Inventar (kein Produktcode) | Je Ansicht Fachregeln, Ereignisse, Datenzugriffe, vorhandene Tests (`tests/cloud-*`, `tests/cwl-*`) erfassen; Paritätsmatrix; Port-Liste gegen Code belegen; Entsperr-/Sperrregeln mit Fachvertrag abgleichen | Freigabe dieses Plans | Paritätsmatrix im Repo, offene Fachfragen als Issue-Kommentare |
| 1 Basis klären | Reihenfolge/Basis zu #492 → #493 → #495 mit Nutzer festlegen; Pages-Quelle klären; Entscheidung Dateiform/CSS-Support im Builder | Nutzerentscheidung, Merge-Stand anderer PRs | Dokumentierte Basis, Eintrag in #121 |
| 2 Hülle | Loader-Hook + Shell-Rahmen (Kopf, Navigation, Tokens, Datenstand) um die **unveränderten** `#view-*` im Slot; Schalter standardmäßig aus | Phase 1, Überlappungsprüfung | Regressionssuite unverändert grün; Browser-Test: mit/ohne Schalter identisches Verhalten der Ansichten; Start-Performance gemessen |
| 3 Plan/Kader/Einsätze | Shell-Ansichten auf echten Daten über Ports; Sperren, Snapshots, Vize-Review, Proposals, API-Lineups aus der bestehenden Logik, nicht neu erfunden | Phase 0-Parität, Fachvertrag geklärt | Paritätstests gegen alte Ansicht (gleiche Eingaben → gleiche Ergebnisse), Rollen Owner/Editor/Vize/Beobachter |
| 4 Statistik | 4 Reiter, bestehendes Ranked-Modul bleibt bis v1.74.0-UAT | Phase 3, UAT-Stand | Stats-Paritätstests, #183/#212 beachtet |
| 5 Clan-Tools | Verwaltung, Goldpass, Archiv, Backup einzeln | je Tool eigenes Gate | je Tool Regressions-/UAT-Nachweis, Backup-Vertrag unangetastet |
| 6 Konto/Einstellungen/Hilfe | Clan & Konto, Clanübertragung (Konzept Etappe E, nur nach separater Freigabe), Hilfe ersetzt alte Hilfe | Phase 5 | Hilfe-Inhalte geprüft, Auth-/RLS-Tests |
| 7 Standard umstellen | Shell wird Standard, alte Oberfläche per Schalter erreichbar | echte Gerätetests (#213), Nutzerabnahme | Release nach VERSIONING.md |
| 8 Altlasten | Offline-App, Pilot, Design-Labore, alte Themes entfernen nach Abhängigkeits-/Link-/PWA-/Profil-Check; Präferenzmigration (`cwl_planer_ui_v1` → `v2`) | Phase 7 stabil | Link-/PWA-Prüfung, kein Verlust von Gast- oder Profildaten |

## 5. Staging- und Build-Randbedingungen (bindend für jede Integrationsstufe)

- `scripts/staging/build.cjs` verankert Edits an: `<head>`, `</head>`, `<body>`, `</body>`, `<title>CWL Planer</title>`, `apple-mobile-web-app-title`, `if(location.pathname.endsWith("/cloud-app.html"))return;`, og/twitter-Metazeilen sowie in `cloud-sync.mjs` `const sb=createClient`, `detectSessionInUrl:true`, `const $=id=>`, `SUPABASE_URL`/`SUPABASE_PUBLISHABLE_KEY`. **Diese Anker nicht verändern**, sonst bricht der Build absichtlich ab.
- TEST-CSP: `default-src 'none'; script-src 'self' 'unsafe-inline' https://esm.sh; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; …; connect-src` nur TEST-Supabase. Ein späterer Gast-Roster-Proxy (#356) braucht eine **bewusste** `connect-src`-Erweiterung. Die Shell läuft laut Test unter dieser CSP ohne Verstöße.
- Kein Verweis auf das Produktivprojekt oder `smolmig.github.io` in Kandidaten. Eine Testseite, **keine zweite**. Kandidaten-Build ≠ Deployment: kein Deployment ohne Nutzerabstimmung und exakt identifizierten Kandidaten; bestehende Abnahmekandidaten werden nicht verdrängt.
- Bis zur Entscheidung (Phase 1) bleibt `planner-ui/` aus Pages-/TEST-Builds ausgeschlossen (heute durch den flachen Root-Filter gegeben; bei Änderung der Filter Regressionstest ergänzen).

## 6. Abhängigkeiten und Reihenfolge zu #492, #493, #495, #445

- **#493 (Staging-Skripte):** Voraussetzung für jede TEST-Bereitstellung der Shell. Phase 2 beginnt frühestens, wenn #493 auf `main` ist oder die Reihenfolge mit dem Nutzer festgelegt wurde. Der Shell-PR ändert dessen Skripte nicht.
- **#492 (Clashperk-Import):** ändert Statistik-Importtext in `cloud-app.html`. Phase 4 (Statistik) wartet darauf; der Loader-Hook (Phase 2) liegt in anderem Bereich und muss vor dem Setzen auf Überlappung geprüft werden.
- **#495 (TEST-Labor, gestapelt auf #492/#493):** liefert u. a. `.css`-Unterstützung im Builder und Praxisclans/Testdaten für Rollen-/Datenprüfungen der Phasen 3–6. Shell-Kandidaten werden darauf aufgesetzt, nicht dagegen.
- **#445 (Grind-Retention):** berührt Monolith und Sync; Konflikte bei Phase 2/5 prüfen, nicht parallel ändern.
- Regel: Wer zuerst nach `main` kommt, gibt die Basis vor; der Shell-Branch wird danach rebased/zusammengeführt, nicht umgekehrt. Handoff-Konflikte fachlich zusammenführen.

## 7. Fachregel- und Datenparität (Kernrisiko)

Vor Phase 3 verbindlich: Paritätsmatrix je Ansicht (Regel → Code-Stelle → vorhandener Test → Shell-Entsprechung → Status). Schon im Prototyp abgebildet und getestet: Sperre nur über gespeicherte Aufstellung, Spieler-Snapshots bei Umbenennung/RH-Änderung/Austritt, Entsperren nur des letzten gesperrten Tags mit Bestätigung, Vize-Sperre bei freigegebenem Plan, volle Aufstellungsgröße, API-bestätigte Aufstellungen unverändert. **Verifiziert nur gegen eigene Prototyp-Tests und Code-Lesen, nicht gegen den Fachvertrag:** Abgleich mit `CWL_*`-Verträgen/Issues steht aus (Phase 0). Unbekannte Daten werden nie als 0 oder bestätigt dargestellt.

Datenbestände: Cloud-Profile/Backups bleiben durch die Shell unberührt (nur lesende Ports bis Phase 3); Schreibpfade der Shell laufen ausschließlich über bestehende, getestete Funktionen. Migration der Gastdaten: bestehende Offline-Nutzer behalten `cwl_planer_mobile_v9` unverändert; Übernahme nur explizit (in der Preview umgesetzt, Test belegt Byte-Gleichheit).

## 8. Release- und Dokumentationsklassifizierung

Die Shell-Arbeit im Draft ist **kein Cloud-App-Release**. Bei einer späteren Aktivierung gilt [VERSIONING.md](../VERSIONING.md): fachliche PATCH/MINOR/MAJOR-Begründung (voraussichtlich MINOR bei zuschaltbarer Shell, MAJOR bei Umstellung des Standards), `cloud-release-history.mjs` (vorderster Eintrag), `CHANGELOG.md`, `cloud-version.json`, „Neu in …“-Box, Hilfe, PR-Checkliste; Update-Verlauf bleibt vollständig; `tests/cloud-public-update-history.test.cjs` muss grün sein.

## 9. Rollback und Risiken

- Rollback je Phase: Schalter aus (Standard alte Oberfläche) bzw. Revert des Loader-Hooks; keine Datenmigration vor Phase 8, daher kein Datenrückbau nötig.
- Risiken: (1) Fachregel-Abweichung bei Neuimplementierung → Paritätstests; (2) Startgewicht/Performance der Shell → Messung in Phase 2, Modul erst bei Aktivierung laden; (3) gemeinsame Monolith-Zeilen mit #492/#445 → Überlappungsprüfung/Reihenfolge; (4) Gastdaten in Safari-PWA können vom System bereinigt werden und Cross-Tab-Schreibkonflikte (last write wins) → echte iPhone-Prüfung, Hinweis im UI; (5) Pages-Auslieferung von `planner-ui/` unbekannt → Preview-Host-Schutz, Klärung in Phase 1; (6) CSS/Builder-Unterstützung nur in #495 → Reihenfolge; (7) echter Gast-Roster-Proxy fehlt (#356).

## 10. Offene Entscheidungen für den Nutzer

1. Reihenfolge der Basis: erst #492/#493/#495, dann Shell-Hülle (Empfehlung) oder Shell-Hülle zuerst auf `main`.
2. Dateiform: Root-`shell-*`-Dateien (Empfehlung) vs. Builder-Erweiterung.
3. Ob die Preview (`planner-ui/preview.html`) auf Pages öffentlich sichtbar sein darf oder ausgeschlossen werden soll (Empfehlung: ausschließen).
4. Freigabe von Phase 0 (reines Inventar) als nächste Arbeitseinheit.

## 11. Nachweisstatus

| Aussage | Status |
|---|---|
| Plan dokumentiert | umgesetzt (dieses Dokument) |
| Shell isoliert, 44 lokale Tests | CI-Nachweis siehe PR #496; Lauf am Head nach diesem Commit ist maßgeblich |
| Integration in `cloud-app.html` | **nicht begonnen** |
| TEST-Deployment, Merge, Release | **nicht erfolgt, nicht freigegeben** |
| Echte Geräte, #213-UAT | **offen** |
| Fachvertrag-Abgleich der Sperrregeln | **offen** (Phase 0) |
