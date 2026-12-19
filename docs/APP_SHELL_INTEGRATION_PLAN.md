# Integrationsplan modulare App-Shell (Draft-PR #496)

Stand: 18.12.2026 (aktualisiert nach Nutzerentscheidungen vom selben Tag), Code-Head siehe PR #496. **Status: Phase 0 (Inventar) begonnen, siehe [APP_SHELL_PARITY_MATRIX.md](APP_SHELL_PARITY_MATRIX.md). Nichts davon ist in die echte App integriert, gemergt, veröffentlicht oder auf TEST deployt.** Dieses Dokument ist der führende Plan für die langfristige Ablösung der monolithischen Oberfläche (`cloud-app.html`, 8205 Zeilen, `APP_VERSION v1.74.0`) durch die Shell aus `planner-ui/` im Obsidian-Gold-Design. Architektur: [APP_SHELL_ARCHITECTURE.md](APP_SHELL_ARCHITECTURE.md); Gastvertrag: [GUEST_DRAFT_CONTRACT.md](GUEST_DRAFT_CONTRACT.md); Analyse: [APP_CLEANUP_CONCEPT.md](APP_CLEANUP_CONCEPT.md).

## 1. Ziel und Leitplanken

- Ziel: modular erweiterbares Grundgerüst (Shell, Navigation, Tokens, Datenstand, Hilfe, Gast/Online) mit schrittweiser Übernahme der bestehenden Ansichten. Am Ende ersetzt die Shell die Monolith-Oberfläche; bis dahin bleibt die bestehende App der Standard.
- Bewahrt werden **alle** bestehenden Funktionen, Fachregeln und Datenbestände (Cloud-Profile, Aufstellungen/Sperren, Backups, Rollen/RLS, Statistik, Archiv, Goldpass). Die Shell ändert keine Datenverträge (`CLOUD_PORTABLE_BACKUP_CONTRACT`, Supabase-Schema, Auth, RLS, Planungssolver `cwl-planning-core.js`).
- Strangler-Prinzip: neue Oberfläche wächst neben der alten, per Schalter zuschaltbar, alte Oberfläche wird erst nach Abnahme je Ansicht entfernt. Kein Big-Bang.
- Ausdrücklich **nicht** Teil dieses Plans bzw. nicht freigegeben: Merge, Release, Produktion, Überschreiben der TEST-Seite oder bestehender Kandidaten, Änderungen an den Branches von #492/#493/#495/#445.

## 1a. Entscheidungen des Nutzers (18.12.2026) – verbindlich

1. **Reihenfolge:** #492/#493/#495 sind die fachliche und technische Grundlage der Integration. Vorbereitung und Fachregelinventar laufen parallel. Es ist **kein** Produktiv-Merge der abhängigen PRs nötig: nach technischer Freigabe der jeweiligen Stände wird ein **gemeinsamer, eindeutig gepinnter Integrationsbranch bzw. Testkandidat** vorbereitet. Deren Entwicklungsbranches werden nicht verändert.
2. **Dateiform:** flache, klar abgegrenzte `shell-*`-Module sind für die anfängliche Integration freigegeben, sofern dadurch keine dauerhaft doppelt gepflegten Implementierungen entstehen; langfristige Modularität und Wartbarkeit haben Vorrang. Eine Builder-Erweiterung ist nur bei nachgewiesenem technischem Vorteil zu wählen (Begründung siehe 3).
3. **Fixture-Vorschau:** `planner-ui/preview.html` und die Fixture-/Prototyp-Dateien bleiben aus produktiven Pages- und TEST-Builds ausgeschlossen. Die später integrierten regulären Produktmodule werden ausgeliefert.
4. **Phase 0** ist freigegeben und läuft. Gast-Persistenz bleibt verbindlich (Vertrag), Speicherfehler werden wahrheitsgemäß gemeldet (umgesetzt: Löschen/Schreiben werden zurückgelesen, siehe [GUEST_DRAFT_CONTRACT.md](GUEST_DRAFT_CONTRACT.md)).
5. **Selbstständige Bearbeitung** der Phasen in zusammenhängenden Paketen; Prüf- und unabhängige Review-Gates bleiben. Weiterhin freigabepflichtig: wesentliche Produktentscheidungen, irreversible Aktionen, gemeinsame TEST-Bereitstellung, Veröffentlichung. Blockierte Phasen halten unabhängig ausführbare Aufgaben nicht auf.
6. **Endziel:** vollständig nutzbare neue Planer-Version auf der bestehenden TEST-Seite (Shell + #492 + #493 + #495 + alle weiterhin benötigten Live-Funktionen), neue Oberfläche im gemeinsamen TEST-Kandidaten **standardmäßig**; ein temporärer Entwicklungsschalter ist zulässig. **TEST und LIVE sind dieselbe Anwendung aus demselben Quellcode** (Unterschiede nur Entwicklungsstand, Umgebungskonfiguration, separat eingebundenes TEST-Labor). Keine zweite Implementierung von Collector, Solver, Import, Statistik oder Grind. TEST-only-Funktionen bleiben vollständig aus LIVE ausgeschlossen.
7. **Kein** paralleles TEST-Deployment, **kein** Merge nach `main`, **keine** Live-Änderung, **kein** Release ohne separate Freigabe. Live-Datenübernahme/-Spiegel nur mit gesonderter Freigabe, isoliert, ohne direkte Produktions-DB-Verbindung.

## 2. Verifizierte Ausgangslage

| Punkt | Befund |
|---|---|
| Monolith | `cloud-app.html` mit 16 Ansichten: `view-account, activity-goldpass, archive, clan-management, cwl-season, goldpass, help, install, members, more, more-settings, plan, settings, stats, summary, updates`; `cloud-sync.mjs` (3394 Zeilen) exportiert `window.CWLCloud` (Zeile 1322). |
| Shell | `planner-ui/` isoliert, nur Preview (`preview.html`, läuft nur lokal), keine Referenz aus der bestehenden App (Test belegt). Nutzt unverändert `cwl-planning-core.js` und `cwl-stats-core.mjs`. 48 Tests (20 Core, 3 Paritätstests gegen den Altcode, 25 Browser, WebKit zusätzlich in CI). |
| Gast | Entschieden und umgesetzt: browserlokal, keine Cloud, kein Gastbackup, bewusstes Zurücksetzen, keine automatische Kontoübernahme. Altdaten des Offline-Planers (`cwl_planer_mobile_v9`) werden nur lesend erkannt, Übernahme nur per Klick. |
| Staging-Builder | `scripts/staging/candidate.sh` kopiert nur flache Root-Dateien `^[a-zA-Z0-9_-]+\.(mjs\|js\|css\|png\|svg\|webmanifest)$` plus `cloud-app.html`, `cloud-version.json`. Unterordner (`planner-ui/`) fallen **konstruktiv** heraus. `build.cjs` setzt verankerte String-Edits (siehe 5) und verbietet Verweise auf Produktion. Der Builder von `main` (`build_clashperk_staging_preview.cjs`) kennt kein `.css`, der von #495 schon. |
| Konfliktflächen | #492 ändert `cloud-app.html` nur um wenige Zeilen im Statistik-Importtext (~4858–4874); #445 berührt `cloud-app.html` (~8477) und `cloud-sync.mjs` (~912, Grind-Retention); #493/#495 verändern Staging-Skripte/Workflows, nicht die Oberfläche. `main` = `f334b9b3`. |
| Nicht prüfbar | GitHub-Pages-Quelle (API per Proxy 403): ob `planner-ui/` nach einem Merge öffentlich erreichbar wäre, ist **unbekannt**; Annahme: ja (Branch-Auslieferung). Die Preview hat deshalb einen Host-Schutz. |

## 3. Zielarchitektur der Integration

**Schichten:**
1. **Shell** (`planner-ui`): Layout, Navigation (rollenabhängig A/B), Tokens, Datenstand, Hilfe, Gast-/Kontomodus. Kennt keine Supabase-Details.
2. **Ports/Adapter:** schmale Schnittstellen zwischen Shell und bestehender Fachlogik. Phase 0 inventarisiert sie; bisher verifiziert sind die Plan-/Sperrregeln (`lineupPlayer`, `playerSnapshot`, `playedPrefixLength`, `lastUnlockableDay`, `unlockDay`, `reviewLockedForVize`, `planIsLocked`, `usedInLockedDay`, `apiManagedRosterMember`, Lock-Form `{locked, lineup, snapshots, source?, warTag, season, endTime}`) und `window.CWLCloud`. Alles Weitere wird in Phase 0 gegen den Code belegt, nicht angenommen.
3. **Bestehende Ansichten als Slots:** Shell hostet die vorhandenen `#view-*`-Abschnitte zunächst unverändert (Brückenmodus), danach werden sie einzeln durch Shell-Ansichten ersetzt.

**Eintrittsform:** ein einziger kleiner Loader-Hook in `cloud-app.html` (dynamischer Import eines flachen Root-Moduls). Während der Entwicklung per Schalter (`?shell=1` bzw. Präferenz, Standard alt); im gemeinsamen TEST-Kandidaten ist die neue Oberfläche Standard, der alte Weg bleibt als Rückfall erreichbar (`?shell=0`), bis Abnahme und Migrations-/Cache-/PWA-Prüfung abgeschlossen sind. Hook-Platzierung erst nach Überlappungsprüfung gegen den dann aktuellen Stand von #492/#445.

**Eine Implementierung je Fachregel (Kernpunkt, erster Schnitt umgesetzt 18.12.):** `cwl-plan-rules.js` (klassisches UMD-Skript wie `cwl-planning-core.js`, damit alte Inline-Skripte und Shell es laden können) enthält Snapshots, `lineupPlayer`, gespielten Präfix, Bestätigen/Entsperren und API-Planungssperren; `tests/cwl-plan-rules-parity.test.cjs` extrahiert die Originalfunktionen aus `cloud-app.html` und vergleicht. Die Shell nutzt das Modul bereits; `cloud-app.html` bleibt bis zum Basis-Pinning unverändert (danach mechanische Delegation). Die Planungs-/Sperr-/Roster-Logik liegt heute inline in `cloud-app.html` (188 Funktionen, globales `state`) und ist nicht importierbar. Der Prototyp bildet Sperrregeln nach; das ist **nur vorläufig** zulässig. Verbindlicher Weg: (1) Charakterisierungstest gegen den echten Quelltext (für Snapshot, `lineupPlayer`, Präfix, letzter Tag, „benutzt“ bereits vorhanden: `tests/planner-ui-legacy-parity.test.cjs`, Fund und Fix: ausgetretene Spieler); (2) Extraktion der Regel in **ein** flaches Fachmodul; (3) alte Oberfläche **und** Shell importieren dasselbe Modul; (4) Prototyp-Nachbildung wird gelöscht. Reine Kerne (`cwl-planning-core.js`, `cwl-stats-core.mjs`, `cwl-goldpass-core.mjs`, …) werden unverändert wiederverwendet. Schreibpfade bleiben die bestehenden RPC-/`CWLCloud`-Wege.

**Dateiform (entschieden, mit Begründung):** flache `shell-*.mjs`/`shell-*.css` im Root. Gründe: (a) `candidate.sh` und die Builder kopieren nur flache Root-Dateien, `.css` nur im Builder von #495; (b) der Kandidat wird per `parity.cjs` byte-gleich zur Quelle geprüft, ein neuer Unterordner verlangt Änderungen an gemeinsamer Infrastruktur von #493/#495 ohne fachlichen Gewinn; (c) die bestehende Konvention (`cwl-*`, `cloud-*`, `grind-*`) ist ebenfalls flach. Eine Builder-Erweiterung wird **nicht** gewählt, solange keine Datei-Anzahl/Namenskollision sie erzwingt. **Design-Tokens:** keine zweite Palette; `shell-tokens.css` bleibt auf die abgenommene Grind-Obsidian-Palette gebunden, ein Test (`planner-ui-core`) vergleicht die gemeinsamen Werte mit `grind-obsidian.css` (Drift = roter Test). Spätere Ablösung der Grind-Kopie durch eine gemeinsame Token-Datei ist eine Designabnahme-Änderung und nur mit Nutzerfreigabe.

**Pflicht für jedes neue Shell-Modul (C belegt):** (1) `service-worker.js` hält Cloud-Module per Regex netzwerkpflichtig (`cache:"no-store"`); neue `shell-*`-Dateien **müssen** in diese Regex, sonst gelten sie als Cache-First und alte Versionen bleiben hängen. (2) Importe tragen den Versions-Query (`?v=<APP_VERSION>`) wie die bestehenden. (3) Keine Umgebungskonstanten im Modul; Projekt-URL/Key kommen ausschließlich aus den bestehenden Konstanten (der Builder ersetzt sie global). (4) Kein Verweis auf Produktionsprojekt/`smolmig.github.io` (Builder bricht sonst ab).

## 4. Phasen und Gates

Jede Phase endet mit grüner CI (Regressionssuite und WebKit), dokumentiertem Head, automatisierter Parität und unabhängiger Prüfung. Zwischenschritte innerhalb einer freigegebenen Phase brauchen keine erneute persönliche Freigabe; gemeinsame TEST-Bereitstellung, Merge und Release bleiben freigabepflichtig.

| Phase | Inhalt | Status 18.12. | Nachweis zum Abschluss |
|---|---|---|---|
| 0 Inventar | Paritätsmatrix: Funktionen, Fachregeln, Datenzugriffe, Schnittstellen, Tests ([Matrix](APP_SHELL_PARITY_MATRIX.md)); Charakterisierungstests gegen Altcode | **Stufe 1 fertig** (Zeilen mit Beleg `N` werden vor ihrer Phase auf `C` gehoben, mit unabhängigen Sollwerten); Parität der Sperr-Hilfsregeln per Test | Matrix vollständig auf `C`; je Bereich Sollwerte |
| 1 Integrationsbasis | gepinnter **Integrationsbranch** auf Basis der technisch freigegebenen Heads von #492, #493, #495 (kein Merge in deren Branches, kein Merge nach `main`); `service-worker.js`-Regex, Builder-/Parity-Randbedingungen klären | geplant; Basis-Heads müssen vor Start technisch freigegeben sein | Pinning-Tabelle (Branch → Commit-SHA) im PR; CI am Integrationsbranch |
| 2 Hülle | Loader-Hook + Shell-Rahmen (Kopf, Navigation, Tokens, Datenstand) um die **unveränderten** `#view-*`; Schalter | geplant | Regressionssuite unverändert grün; mit/ohne Schalter gleiches Verhalten der Ansichten; Startgewicht gemessen |
| 3 Plan/Kader/Einsätze | Extraktion der Inline-Regeln in gemeinsames Fachmodul, beide Oberflächen nutzen es; Shell-Ansichten auf echten Daten über Ports | **Sperr-/Snapshot-/Bestätigungsregeln extrahiert und per Parity-Test belegt; Umstellung von `cloud-app.html` und Datenanschluss offen**; Roster-Regeln, Vorschläge/Review, Einsätze noch nicht | Parität (gleiche Eingaben → gleiche Ergebnisse), Rollen Owner/Vize/Beobachter/Gast, historische Snapshots, Vize-Sperre |
| 4 Statistik | 4 Reiter, Ranked/Raid/Aktivität, Spielerprofile, ClashPerk-Import (#492) | geplant | Soll-/Ist-Kette Rohinput → Speicherung → Berechnung → Anzeige, „unbekannt ≠ 0“ |
| 5 Clan-Tools | Verwaltung, Goldpass/Grind, Archiv, Backup/Restore einzeln | geplant | je Tool Regressions-/UAT-Nachweis, Backup-Vertrag unangetastet |
| 6 Konto/Einstellungen/Hilfe | Clan & Konto, Clanübertragung (nur nach separater Freigabe), Hilfe | geplant | Auth-/RLS-Tests, Hilfe geprüft |
| 7 Gemeinsamer TEST-Kandidat | Shell Standard (alter Weg als Rückfall), Praxis-/Simulationsablauf (siehe 6a), Gesamtregression, Sicherheitsprüfung, unabhängige GPT-Abnahme | geplant | Kandidatenmanifest, Nachweise (6b), Freigabe zur TEST-Bereitstellung |
| 8 Veröffentlichung/Altlasten | erst nach Nutzerabnahme und Veröffentlichungsfreigabe; Altlasten nach Migrations-, Cache-/PWA-, Rückfallprüfung | nicht freigegeben | Release nach VERSIONING.md, Live-Verifikation |

## 5. Staging- und Build-Randbedingungen (bindend für jede Integrationsstufe)

- `scripts/staging/build.cjs` verankert Edits an: `<head>`, `</head>`, `<body>`, `</body>`, `<title>CWL Planer</title>`, `apple-mobile-web-app-title`, `if(location.pathname.endsWith("/cloud-app.html"))return;`, og/twitter-Metazeilen sowie in `cloud-sync.mjs` `const sb=createClient`, `detectSessionInUrl:true`, `const $=id=>`, `SUPABASE_URL`/`SUPABASE_PUBLISHABLE_KEY`. **Diese Anker nicht verändern**, sonst bricht der Build absichtlich ab.
- TEST-CSP: `default-src 'none'; script-src 'self' 'unsafe-inline' https://esm.sh; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; …; connect-src` nur TEST-Supabase. Ein späterer Gast-Roster-Proxy (#356) braucht eine **bewusste** `connect-src`-Erweiterung. Die Shell läuft laut Test unter dieser CSP ohne Verstöße.
- Kein Verweis auf das Produktivprojekt oder `smolmig.github.io` in Kandidaten. Eine Testseite, **keine zweite**. Kandidaten-Build ≠ Deployment: kein Deployment ohne Nutzerabstimmung und exakt identifizierten Kandidaten; bestehende Abnahmekandidaten werden nicht verdrängt.
- `planner-ui/` (Preview, Fixtures, Prototypansichten) bleibt dauerhaft aus Pages-/TEST-Builds ausgeschlossen (heute durch den flachen Root-Filter gegeben; Regressionstest, falls der Filter geändert wird). Die regulären `shell-*`-Produktmodule werden ausgeliefert.
- **TEST = LIVE-Quellcode (#495, `parity.cjs`/`staging-parity`):** Jede Datei des TEST-Bundles ist byte-gleich zur Quelle, außer den dokumentierten Umgebungsabweichungen (`cloud-sync.mjs`, `grind-public-app.mjs`, `cloud-app.html`, Manifest; nur TEST: Prüfseite, Fixture, Labor/Simulation, Collector-Kopien). `shell-*`-Dateien dürfen **keine** Abweichung benötigen. Bekannte, bewusste Abweichungen mit Risiko: `service-worker.js` (TEST ohne Cache) und `index.html` → Cache-/Update-Verhalten der LIVE-PWA wird in TEST nicht geprüft, daher eigenes Gate (PWA-Update auf echtem iPhone) und Quelltext-Test der SW-Regex.
- **TEST-Labor** liegt unter `scripts/staging/lab/` und wird nur vom Staging-Build ergänzt (Test sichert Quellpfad-Ausschluss). Die Shell erhält dafür nur einen neutralen Erweiterungspunkt (Mehr-Menüeintrag/Slot), der ohne Labor-Modul leer bleibt. **Umgesetzt (19.12., Vorschau):** Register `window.CWLShellExtensions.register({id,label,badge,roles,mount(container,ctx)})`, Route `#/ext/<id>`; Vertrag und Tests in [APP_SHELL_EXTENSIONS.md](APP_SHELL_EXTENSIONS.md). Das Labor registriert sich selbst, die Shell importiert es nie. Beleg im Plan: Test, dass ein LIVE-Build keinerlei Labor-Marker enthält.

## 6. Abhängigkeiten und Reihenfolge zu #492, #493, #495, #445

- **#493 (Staging-Skripte):** Voraussetzung für jede TEST-Bereitstellung der Shell. Phase 1/2 setzen auf dessen technisch freigegebenem Stand auf (Pinning), nicht auf einen Produktiv-Merge. Der Shell-PR ändert dessen Skripte nicht.
- **#492 (Clashperk-Import):** ändert Statistik-Importtext in `cloud-app.html`. Phase 4 (Statistik) wartet darauf; der Loader-Hook (Phase 2) liegt in anderem Bereich und muss vor dem Setzen auf Überlappung geprüft werden.
- **#495 (TEST-Labor, gestapelt auf #492/#493):** liefert u. a. `.css`-Unterstützung im Builder und Praxisclans/Testdaten für Rollen-/Datenprüfungen der Phasen 3–6. Shell-Kandidaten werden darauf aufgesetzt, nicht dagegen.
- **#445 (Grind-Retention):** berührt Monolith und Sync; Konflikte bei Phase 2/5 prüfen, nicht parallel ändern.
- Regel: Der Integrationsbranch fasst gepinnte Heads zusammen und liegt außerhalb der fremden Branches; Konflikte werden dort fachlich gelöst. Landet einer der PRs zuerst auf `main`, wird der Pin entsprechend umgestellt. Handoff-Konflikte fachlich zusammenführen.
- **Nachweislage (Stand 18.12. nachmittags, aus Doku/PR-Kommentaren gelesen, nicht selbst nachgeprüft, nichts verändert):** Laut GPT-Übergabe in PR #496 und #495-Thread läuft die TEST-App derzeit mit Kandidat `244927b8`, Schema `20261218100000`; frühere externe UAT beider Pakete (#492/#495) bestanden. Das ersetzt die frühere Angabe „Test-DB-Migration/labci-UAT offen“ für diesen Stand. **Daraus folgt keine technische Gesamtfreigabe der neueren #495-Arbeit.** Weiterhin offen laut #495-Doku [TEST_ENVIRONMENT_ARCHITECTURE.md](https://github.com/Smolmig/cwl_planer/blob/claude/project-thread-lwzo87/docs/TEST_ENVIRONMENT_ARCHITECTURE.md): echter Clash-Sync im Praxisclan, Zeitnaht-Entscheidung, Weihnachts-Grind-Regressionsvergleich gegen v1.74.0, Roster-Zeit-UI/Mid-CWL, gemeinsamer Kandidat mit der Shell (Koordination #495, exklusiver Bereitstellungsslot). Pinning erst auf abgestimmter, technisch freigegebener Basis; neue gemeinsame TEST-Bereitstellung nur gebündelt nach Nutzerfreigabe.

## 7. Fachregel- und Datenparität (Kernrisiko)

Vor Phase 3 verbindlich: Paritätsmatrix je Ansicht (Regel → Code-Stelle → vorhandener Test → Shell-Entsprechung → Status). Schon im Prototyp abgebildet und getestet: Sperre nur über gespeicherte Aufstellung, Spieler-Snapshots bei Umbenennung/RH-Änderung/Austritt, Entsperren nur des letzten gesperrten Tags mit Bestätigung, Vize-Sperre bei freigegebenem Plan, volle Aufstellungsgröße, API-bestätigte Aufstellungen unverändert. **Verifiziert nur gegen eigene Prototyp-Tests und Code-Lesen, nicht gegen den Fachvertrag:** Abgleich mit `CWL_*`-Verträgen/Issues steht aus (Phase 0). Unbekannte Daten werden nie als 0 oder bestätigt dargestellt.

Datenbestände: Cloud-Profile/Backups bleiben durch die Shell unberührt (nur lesende Ports bis Phase 3); Schreibpfade der Shell laufen ausschließlich über bestehende, getestete Funktionen. Migration der Gastdaten: bestehende Offline-Nutzer behalten `cwl_planer_mobile_v9` unverändert; Übernahme nur explizit (in der Preview umgesetzt, Test belegt Byte-Gleichheit).

## 7a. Praxis- und Simulationsablauf (Abstimmung mit #495)

Der gemeinsame TEST-Kandidat muss den vom Nutzer beschriebenen Ablauf tragen: (1) Testseite ohne Anmeldung öffnen (Gast, neue Oberfläche), (2) mit leerem Praxiskonto anmelden (Oberfläche ohne Clan), (3) eigene Clans regulär verbinden, echte API-Daten abrufen, (4) ClashPerk-Originalexporte importieren, (5) Planung, Statistik, Profile, Clanverwaltung, Goldpass nutzen, (6) TEST-Labor: Datenbereiche zurücksetzen bzw. Simulationsclans laden, (7) laufende CWL, Angriffe, Ausfälle, Planentscheidungen, Raid/Ranked/Grind über kontrollierte Zeitschritte **in den regulären Ansichten** prüfen, (8) isolierte Testziehungen, (9) autorisierter Live-Datenspiegel (separat freigegeben).
Abdeckung laut #495 heute: Praxisclans (max. 3, reale Tags), Simulation (Clash-förmige Antworten durch die echte `buildWarSnapshot`-Logik in die echten Schreib-RPCs) für normalen Krieg; CWL-Gruppe, Raid, Ranked, Grind, Aktivität nur Anzeige bzw. offen; Zeitnaht-Entscheidung offen; Live-Spiegel vorbereitet, **nicht aktiv, nicht freigegeben** (kein Transfer von Rohdaten ins Repo/CI). Konsequenz für die Shell: Alle Ansichten müssen ihre Daten über dieselben Lese-/Schreibwege beziehen, die die Simulation befüllt; die Shell darf keine eigenen Datenquellen (Fixtures) im Produktpfad haben. Details und Modusabgrenzung gehören #495; Abweichungen/Lücken werden dort abgestimmt, nicht hier dupliziert.

## 7b. Verpflichtende automatisierte Gesamtprüfung (Soll-Ist-Kette)

Pro Phase, vor jeder Nutzerabnahme: unabhängig definierte Sollwerte und reproduzierbare Testdaten (Muster: `tests/staging-golden-e2e.test.cjs` aus #495) für die Kette Rohinput → Erfassung → Speicherung → Berechnung → Anzeige. Vergleichsbasis für unveränderte Fachfunktionen: v1.74.0 bzw. der zum Abnahmezeitpunkt freigegebene Live-Stand; bewusste Abweichungen separat dokumentiert. Prüfarten: Regression (bestehende Suite grün), Parität gegen Altcode (Quelltext-Charakterisierung wie `planner-ui-legacy-parity`), Rollen (Owner/Vize/Beobachter/Gast, RLS-Verträge), Datenbank (SQL-/RPC-CI-Workflows), Integration/E2E, Browser (Chromium + WebKit in CI, Breiten 320–2560), visuell (Screenshots, Themes), Cache/PWA-Update, Rückfallweg (alter Weg erreichbar). Übersprungene Tests werden im Bericht ausdrücklich genannt; lokal nicht ausführbare (esm.sh/assets blockiert) sind nur über CI belegbar. Nutzerabnahme betrifft Design, Bedienbarkeit, Geräte, plausible Spielsituationen – nicht Nachrechnen von Berechnungen.

## 7c. Schutz der laufenden Live-Erfassung (Release-Sperrkriterien)

Reguläres Ende des Weihnachts-Grinds: **28.12.2026 20:00 MEZ** (Nutzerangabe; nicht eigenständig verifiziert). Die Shell-Arbeit ändert weder Collector, Scheduler, Grind-Berechnung noch Datenbank. Vor einer späteren Veröffentlichung gelten als **Sperrkriterien** (Release bleibt blockiert, wenn eines nicht nachgewiesen ist): (1) keine verlorenen/doppelten Fortschritte, keine Änderung bestehender Eventregeln/Teilnehmerstände; (2) keine Erfassungslücken CW/CWL, Ranked, Raid, Aktivität; (3) Collector/Scheduler gesund (Vorher-/Nachher-Abgleich der Läufe, Checkpoints, Frische), korrekte Fortsetzung nach Neustart und bei verspäteten API-Antworten; (4) laufende Kriege/Events laufen über den Versionswechsel korrekt weiter; (5) Backup- und Restore-Nachweis vor der Veröffentlichung (Vertrag `CLOUD_PORTABLE_BACKUP_CONTRACT`), Rückfallweg dokumentiert; (6) Vorher-/Nachher-Zählung relevanter Tabellen (nur lesend, autorisiert) und Collector-Gesundheitsprüfung. Keine produktiven Testziehungen oder simulierten Daten auf LIVE. Da die Shell nur Oberfläche ersetzt und keine Migration/Collector-Änderung enthält, ist das Risiko dort gering, aber **nicht nachgewiesen**; der Nachweis wird als eigene Checkliste im Release-Gate geführt (nicht begonnen).

## 8. Release- und Dokumentationsklassifizierung

Die Shell-Arbeit im Draft ist **kein Cloud-App-Release**. Bei einer späteren Aktivierung gilt [VERSIONING.md](../VERSIONING.md): fachliche PATCH/MINOR/MAJOR-Begründung (voraussichtlich MINOR bei zuschaltbarer Shell, MAJOR bei Umstellung des Standards), `cloud-release-history.mjs` (vorderster Eintrag), `CHANGELOG.md`, `cloud-version.json`, „Neu in …“-Box, Hilfe, PR-Checkliste; Update-Verlauf bleibt vollständig; `tests/cloud-public-update-history.test.cjs` muss grün sein.

## 9. Rollback und Risiken

- Rollback je Phase: Schalter aus (Standard alte Oberfläche) bzw. Revert des Loader-Hooks; keine Datenmigration vor Phase 8, daher kein Datenrückbau nötig.
- Risiken: (1) Fachregel-Abweichung bei Neuimplementierung → Paritätstests; (2) Startgewicht/Performance der Shell → Messung in Phase 2, Modul erst bei Aktivierung laden; (3) gemeinsame Monolith-Zeilen mit #492/#445 → Überlappungsprüfung/Reihenfolge; (4) Gastdaten in Safari-PWA können vom System bereinigt werden und Cross-Tab-Schreibkonflikte (last write wins) → echte iPhone-Prüfung, Hinweis im UI; (5) Pages-Auslieferung von `planner-ui/` unbekannt → Preview-Host-Schutz, Klärung in Phase 1; (6) CSS/Builder-Unterstützung nur in #495 → Reihenfolge; (7) echter Gast-Roster-Proxy fehlt (#356).

## 10. Entschiedene und noch offene Punkte

Entschieden am 18.12.2026: siehe Abschnitt 1a (Basis, Dateiform, Preview-Ausschluss, Phase 0, Selbstständigkeit, Endziel). Noch offen / freigabepflichtig:
1. Gemeinsame TEST-Bereitstellung des Kandidaten (exklusiver Slot, Abstimmung mit #495) und jede Veröffentlichung.
2. Live-Datenspiegel (separate Freigabe, isolierte Umsetzung).
3. Clanübertragung/Spielerverifizierung (Konzept Etappe E) vor Umsetzung.
4. Zeitnaht-Entscheidung der Simulation (liegt bei #495).
5. Pages-Quelle der LIVE-Seite nicht abfragbar (Proxy 403); `planner-ui/`-Ausschluss ist daher konstruktiv gesichert, nicht gegen die echte Pages-Konfiguration geprüft.

## 11. Nachweisstatus (18.12.2026)

| Aussage | Status |
|---|---|
| Plan dokumentiert und an Nutzerentscheidungen angepasst | umgesetzt (dieses Dokument) |
| Paritätsmatrix Stufe 1 | umgesetzt ([Matrix](APP_SHELL_PARITY_MATRIX.md)); Stufe 2 (Regeltexte/Sollwerte) offen |
| Parität Sperr-Hilfsregeln Altcode ↔ Shell | umgesetzt und per Test belegt (`planner-ui-legacy-parity`, Fund behoben) |
| Gast-Speicher: Lösch-/Schreibfehler wahrheitsgemäß | umgesetzt, Tests lokal Chromium; CI am Head im PR |
| Gemeinsames Plan-Regelmodul `cwl-plan-rules.js` | umgesetzt, per Parity-Test gegen Originalcode belegt (lokal 52/52 Shell+Parity, CI siehe PR) |
| Service-Worker-Regel für neue Module, kein Labor im Produkt-Quelltext | umgesetzt, Tests `cloud-sw-module-coverage`, `live-source-has-no-test-lab` |
| Integration in `cloud-app.html` | **nicht begonnen** |
| Gepinnter Integrationsbranch / Testkandidat | **nicht vorbereitet** (wartet auf technische Freigabe der Basis-Heads) |
| TEST-Deployment, Merge, Release | **nicht erfolgt, nicht freigegeben** |
| Echte Geräte, #213-UAT, Live-Erfassungsschutz-Nachweis | **offen** |
