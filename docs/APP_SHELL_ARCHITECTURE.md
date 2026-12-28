# App-Shell und modulare Grundarchitektur (Etappen A–F)

Stand: 18.12.2026 · Branch `claude/project-thread-mrqzje` · Draft-PR [#496](https://github.com/Smolmig/cwl_planer/pull/496) · Issues #46, #356, #226, #103, #178, #176 · Roadmap #121.
Status: **umgesetzt und per Chromium geprüft, nicht gemergt, nicht veröffentlicht, nicht auf TEST deployt, nicht manuell abgenommen.**
Entscheidungsgrundlage: Produktentscheidung vom 18.12. (Obsidian Gold V4.1 für die ganze App, Navigation Plan/Kader/Einsätze/Statistik + Clan-Tools, Zahnrad = Schnellmenü, Gastmodus ohne Cloud-Speicherung).

## 1. Vorgehen und Schutz laufender Arbeiten

Die Grundlage liegt vollständig in einem **neuen, isolierten Verzeichnis `planner-ui/`** mit eigener Vorschauseite `planner-ui/preview.html`. Geändert wurde **keine** Datei von `cloud-app.html`, `cloud-sync.mjs`, Service Worker, Manifesten, Version/Changelog oder bestehenden Modulen. Damit gibt es keine Überschneidung mit #492 (ClashPerk-Import), #493 (Staging), #495 (TEST-Labor) und dem vorhandenen Testkandidaten. Wiederverwendet (unverändert): `cwl-planning-core.js` (`planCwl`) und `cwl-stats-core.mjs`.

Kein Netzwerk, kein Supabase, keine Secrets. Alle Daten der Vorschau sind synthetische Fixtures (`planner-ui/fixtures.mjs`, Tags `#0000…`/`#2PQ`).

## 2. Modulgrenzen

| Schicht | Dateien | Regel |
|---|---|---|
| Tokens/Stil | `tokens.css`, `components.css` | Nur `--pl-*`-Variablen, Obsidian Gold V4.1 (Hintergrund #090909, Fläche #111112, Linie #29292b, Gold #ffbf00, Radius 15 px). Dark/Light/System, Reduced Motion. |
| Reine Logik (ohne DOM) | `workspace.mjs` (clanbezogener Zustand als Einheit), `theme.mjs`, `permissions.mjs`, `nav-config.mjs`, `data-status.mjs`, `legacy-migration.mjs`, `roster-source.mjs`, `plan-adapter.mjs`, `stats-adapter.mjs`, `help-content.mjs`, `store.mjs` | Unit-testbar, keine Speicher-/Netzzugriffe außer Lesen des alten Theme-Schlüssels. |
| UI-Bausteine | `dom.mjs`, `components/ui.mjs` | Ein gemeinsamer Satz (Button, Zeile, Liste, Tabs, Feld, Check, Dialog, Popover, Lade-/Fehler-/Leer-/Sperrzustand, Banner). Kein `innerHTML` mit Daten. |
| Shell | `shell.mjs` | Kopfzeile, Clan-Chip, Datenstand-Popover, Zahnrad-Menü, untere/obere Navigation, Clanwechsel. |
| Ansichten | `views/*.mjs` | Je Route ein Modul, per dynamischem `import()` geladen. Ansichten kennen nur `ctx` (Aktionen) und `state`. |
| Komposition | `app.mjs` | Einziger Ort, der Store, Theme, Routing und Aktionen verdrahtet; Fokus-/Scroll-/Eingabeschutz bei Neurendern. |

Ein Test (`planner-ui-core`) erzwingt: keine Ansicht importiert eine andere Ansicht, kein `innerHTML` mit Daten, kein direkter Speicherzugriff außerhalb von `theme.mjs`.

## 3. Navigationsvarianten (gerendert, bedienbar)

Beide Varianten teilen **dieselbe Routentabelle**; die Wahl ist Konfiguration (`nav=A|B`), kein Umbau. Deep Links sind identisch (`#/clan-tools/goldpass` funktioniert in beiden).

| Kriterium | A: Mehr + hervorgehobene Clan-Tools | B: eigener Bereich Clan-Tools, Admin getrennt |
|---|---|---|
| Hauptleiste mobil | Plan · Kader · Einsätze · Statistik · Mehr | Plan · Kader · Einsätze · Statistik · Clan-Tools |
| Clan-Tools | Erste Gruppe in „Mehr“ (Handlungsbedarf zuerst) | Eigener Tab, Unterseiten als Tab-Leiste |
| Konto/Hilfe/Einstellungen | In „Mehr“ | Kopfzeile (Konto, Hilfe, Zahnrad) |
| Auffindbarkeit Clan-Tools | 2 Tipps (Mehr → Tool), aber im Mehr oben | 1 Tipp, immer sichtbar |
| Ruhe für Beobachter/Gäste | Besser: Clan-Tools erscheinen nicht als Dauer-Tab | Tab bleibt sichtbar, Inhalt gesperrt/erklärt |
| Erweiterbarkeit | Gut: neue Werkzeuge nur als Zeile in Mehr | Gut: neue Werkzeuge als Tab-Eintrag, Leiste scrollt |
| Dichte mobil (390 px) | Kopfzeile 56 px, Leiste 5 Einträge | Kopfzeile +1 Symbol (Konto) |
| Desktop | 4 Reiter + Mehr | 5 Reiter, Konto/Hilfe rechts |

**Entscheidung 18.12. (Nutzer, Entscheidungskarte): rollenabhängig.** Owner und Editor (Clanleitung) sehen Variante B, Beobachter und Gäste Variante A (`variantForRole` in `nav-config.mjs`). Der Standard der Vorschau ist `nav=auto`; `nav=A|B` erzwingt eine Variante zum Vergleich. Der Wechsel folgt live der Rolle (Store-Ableitung `variant = resolveVariant(navMode, role)`), Deep Links bleiben identisch. Ein Nutzer, der in mehreren Clans verschiedene Rollen hat, sieht beim Clanwechsel die zur jeweiligen Rolle passende Navigation; ob das als Sprung irritiert, ist **nicht per Nutzertest geprüft**.

## 4. Gast-/Online-Konzept (Etappe C)

Umgesetzt in der Vorschau, mit **Fixture-Adapter** für das Laden per Tag (`roster-source.mjs`: erfolgreich, nicht gefunden, ungültig, Limit, Netzfehler):
- Onboarding ohne Clan: Tag-Eingabe, Fehlerzustände, Liste der gesperrten Funktionen mit Kurzgrund, Anmelden/Registrieren (verweist auf den bestehenden Login).
- Gast: Entwurf **browser-lokal über Sitzungen** (verbindlich seit 18.12., [GUEST_DRAFT_CONTRACT.md](GUEST_DRAFT_CONTRACT.md)): eigener Schlüssel, keine Cloud, kein Gastbackup, keine automatische Kontoübernahme, nur bewusstes Zurücksetzen. Gäste haben keinen „gespielt“-Zustand; Test belegt, dass nur der eigene Entwurfsschlüssel (und Theme) geschrieben wird, `cwl_planer_mobile_v9` byte-identisch bleibt und nichts nach außen geht. Statistik, Clan-Tools, Teilen sind sichtbar, aber erklärt gesperrt. Provisorische Teilnehmerliste ohne offizielle Teamgröße (Teamgröße nur „laut Clash bestätigt“ oder „noch nicht bestätigt“, nie manuell).
- Altdaten: `inspectLegacyBackup` liest ein altes Offline-Backup **nur lesend** und macht daraus einen temporären Gastentwurf (`persisted:false`). Nichts wird gelöscht, hochgeladen oder überschrieben.

**Nicht umgesetzt (Gate):** Das echte Laden öffentlicher Clandaten braucht einen begrenzten serverseitigen Proxy (Rate Limit, nur öffentliche Felder, kein Schlüssel im Browser). Das ist Backend-Arbeit und liegt außerhalb dieses isolierten Pakets (#356). Der Cloud-Start/Login der echten App wurde nicht verändert.

## 5. Datenstand und Hilfe (Etappe D)

- `describeFreshness` erfindet **nie** Uhrzeit oder Rhythmus; ohne bekannten Abruf steht „–“. Stufen frisch/älter/veraltet/Fehler/unbekannt relativ zum bekannten Intervall (sonst 1 h/24 h). Ein dezenter Punkt in der Kopfzeile, Details im Popover (je Quelle: letzter Erfolg, Rhythmus nur falls bekannt, Herkunft).
- Manueller Abruf nur dort, wo er wirkt: Datenbank neu laden nur wenn ein neuerer Stand bekannt ist; Clash-Abruf nur Editor/Owner mit Mindestabstand. **Regeln der Alt-App sind belegt** (`autoRosterPolicy`, Test gegen `cloud-sync.mjs`): automatischer Abgleich nur Owner/Vize mit API-Clan, höchstens alle 15 min je Clan, abschaltbar je Gerät/Clan, übersprungen bei offline/versteckt/beschäftigt; der manuelle Abgleich der Alt-App hat keine Client-Sperre, daher ist der Shell-Schutz (30 s Clash-Abruf, 10 s Datenbank) nur ein Doppelklickschutz und keine Produktregel; parallele Aufrufe verhindert ein eigener Inflight-Guard je Modus und Clan-Kontext (späte Antworten nach Clan-, Epochen- oder Rollenwechsel werden verworfen). Serverseitige Limits der Edge-Funktionen sind nicht abgeglichen. Der Abruf in der Vorschau ist **simuliert** (Fixture-Quelle, in der Oberfläche als „Simulierter Stand“ markiert); Zeiten werden nur aus dem Ergebnis der Quelle übernommen, ohne Clan oder für Gäste gibt es keine Statistik-Frische.
- Hilfe: Bereiche, Themen mit Suche (akzentunabhängig), Kontexthilfe je Ansicht, Installation, FAQ-Ansatz. Jedes Thema mit Status „bestehend“ trägt `requires`-Marker, die ein Test gegen `cloud-app.html` prüft; Themen der neuen Shell sind als „new-shell“ markiert. Problem melden: privater Pfad, zeigt die exakt zu sendende JSON-Vorschau, optionale Angaben abwählbar; **in der Vorschau geht nichts raus** (Fixture-Senke). Der echte Meldeweg analog Grind (#448/#466) ist nicht angebunden.

## 6. Konzept Clan-Übertragung und optionale Spielerprüfung (Etappe E, nur Dokumentation)

Es wurde **kein** Auth-, RLS-, Backup- oder Datenbankcode angefasst. Bestand: `cwl_clan_memberships` (Rollen owner/editor/viewer), `cwl_clan_invites`, Edge Function `coc-player-profile` (Clash-Abruf über `cocproxy.royaleapi.dev`).

### 6.1 Clan direkt zwischen zwei Planer-Konten übertragen (#103)
Machbar als **Eigentümerwechsel des bestehenden App-Clans**, nicht als Export/Import: Der Clan (inkl. Statistik, Pläne, Historie) bleibt dieselbe Datenzeile, nur die Eigentümer-Mitgliedschaft wechselt. Das erhält erlaubte Daten und Historie ohne Kopie.
Vorgeschlagener Ablauf (Entwurf, braucht Freigabe + SQL-Review über `cwl-database-safety`):
1. Aktueller Eigentümer erzeugt eine zeitlich begrenzte, einmalige Übertragungseinladung für ein bestimmtes Zielkonto (keine offene Link-Übernahme).
2. Zielkonto bestätigt; Eigentümer bestätigt erneut mit Zusammenfassung (Clanname, Tag, betroffene Rollen).
3. Atomare Transaktion: Ziel wird owner, bisheriger Owner wird optional editor/viewer oder entfernt (Wahl), Ereignis im Audit-Log, Rückgängig-Frist (z. B. 7 Tage) für den bisherigen Owner.
4. Private Owner-Notizen/Entscheidungen gehören zum Clan und gehen mit; Konto-Daten (E-Mail, Backups des Kontos) nicht.
Offen/Risiken: Sicherstellen, dass kein Clan ohne Owner entsteht; Verhalten bei Mehrfachprofilen mit gleichem Clash-Tag (siehe #103: gleicher Tag ist **kein** Freibrief zum Zusammenführen); Collector/Cron-Rechte am Clan; Notfallweg über Support. Der „Clan übertragen“-Eintrag in der Vorschau ist deshalb bewusst deaktiviert („Noch nicht verfügbar“).

### 6.2 Optionale Clash-Spielerprüfung (Token + aktuelle Rolle)
Technisch voraussichtlich machbar (**nicht gegen die aktuelle offizielle API-Dokumentation geprüft, `developer.clashofclans.com` ist aus dieser Umgebung nicht erreichbar; vor Umsetzung verifizieren**): Die offizielle Clash-API bietet nach meinem Kenntnisstand `POST /players/{tag}/verifytoken` (Body: der persönliche API-Token aus den Spieleinstellungen) und `GET /players/{tag}` mit `clan.tag` und `role` (leader/coLeader/admin/member).
Entwurf:
- Prüfung **nur serverseitig** (Edge Function mit bestehendem API-Zugang), Token wird nicht gespeichert und nicht geloggt; gespeichert wird nur Ergebnis, Spieler-Tag, Clan-Tag, Rolle und Zeitpunkt.
- Ergebnis ist ein **Hinweis-/Vertrauenssignal** („Leader laut Clash am …“), kein Ersatz für die App-Rolle. Die App-Rolle bleibt owner/editor/viewer; echte Anführer werden nie ausgesperrt, weil die Prüfung optional ist und ein Abweichen (Token fehlgeschlagen, Rolle zwischenzeitlich geändert) nur Hinweise erzeugt, keine Rechte entzieht.
- Mögliche spätere Nutzung: Beschleunigter Eigentümerwechsel oder Wiederherstellung, wenn ein Owner nicht mehr erreichbar ist. Das setzt eine eigene Produktentscheidung voraus.
- Datenschutz: Keine Veröffentlichung der Verknüpfung Konto ↔ Spieler-Tag; private Planerdaten bleiben RLS-geschützt; öffentliches Tag-Laden schaltet nie Rechte frei.
Grenzen: Rolle ist Momentaufnahme; Clanwechsel/Kick ändern sie; API-Ausfall darf nichts blockieren; Rate-Limits; Token-Eingabe ist ein Phishing-Risikomuster und braucht klaren Hinweistext („nur hier, nur einmalig“). **Keine verpflichtende Verifizierung, keine Monetarisierung.**

### 6.3 Spätere Erweiterungen (nur vermerkt)
Excel-/PDF-Exporte der Statistik (#176) hängen am Statistikmodul (`stats-adapter.mjs` liefert bereits strukturierte Zeilen) und sollten clientseitig ohne neue Dienste entstehen. Kontoerweiterungen (E-Mail/Passwort/Google) sind in der Vorschau als „Später“ gekennzeichnet, keine Scheinfunktion.

## 7. Migrationspfad der bestehenden Ansichten (Etappe F)

Nicht begonnen, bewusst: `cloud-app.html` und `cloud-sync.mjs` werden von #492/#493/#495 verändert. Empfohlene Reihenfolge, **erst nach einer abgestimmten Integrationsbasis**:
1. Shell als Hülle einbinden (Kopfzeile, Navigation, Tokens), bestehende Ansichten zunächst in einem Slot (Brückenmodus wie die „Bestehendes Modul“-Banner).
2. Kader → Einsätze → Plan (reine Logik schon adaptiert, Datenanbindung über `ctx`).
3. Statistik (4 Reiter) mit bestehendem Ranked-Modul belassen bis zur v1.74.0-UAT.
4. Clan-Tools (Verwaltung, Goldpass, Archiv, Backup) einzeln.
5. Clan & Konto, Einstellungen, Hilfe.
6. Erst danach Altlasten (Offline-App, Pilot, Design-Labore, alte Themes) nach Abhängigkeits-/Link-/PWA-/Profil-Check und sicherer Präferenzmigration (`theme.mjs` liest `cwl_planer_ui_v1` nur lesend und schreibt `cwl_planer_ui_v2`).
Jeder Schritt mit eigenem Regressionstest der bestehenden Suite.

## 8. Nachweise (tatsächlich ausgeführt)

- `node --test tests/planner-ui-core.test.cjs`: **19/19** grün (Stand 18.12. nach Gast-Persistenz; frühere Zählung 16).
- `node --test tests/planner-ui-browser.test.cjs` (Chromium 158, Playwright 1.56.1): **25/25** grün, 0 übersprungen (frühere Zählung 18) (inkl. rollenabhängiger Navigation, Clanwechsel, Sperre gespielter Tage, Brücken, Lücken). Deckt beide Varianten × 320/390/430/768/1024/1440/1920/2560 × 10 Routen (kein horizontaler Überlauf, ein h1, Touchziele ≥ 44 px bis 1024 px, keine Konsolenfehler/externen Anfragen), Rollen (Owner/Editor/Beobachter/Gast), Gastfluss, Altbackup, Datenstand mit Fokus-/Caret-/Scrollschutz bei Auto-Refresh, Themes inkl. Reduced Motion, Hilfe/Problemmeldung, Statistik-Zustände, Tastatur/Fokusfalle, lange Namen/Ultrawide.
- 200 %-Zoom (äquivalent 720/640 px Breite, 2 Varianten × 6 Routen): kein horizontaler Überlauf (Einmalprüfung per Skript, nicht Teil der Suite).
- Screenshots: `node scripts/planner-ui-evidence.cjs <Ordner>` erzeugt 48 PNGs (Mobil 390, Tablet 768, Desktop 1440, Ultrawide 2560, 320; Dark/Light; Zustände: Gast, Fehler, Laden, Popover, Menü, Problemmeldung). Ausgewählte Bilder unter `docs/app-shell-screenshots/`. Visuell betrachtet: Mobil/Desktop/Light/Ultrawide beider Varianten, kein Clipping, lange Namen umbrechen ohne Zerlegen, Hierarchie lesbar.
- Gesamtsuite `node --test tests/*.test.cjs` in dieser Umgebung: 1178 Tests, 59 Fehlschläge in **52 Testdateien**, davon identisch auf `main` (`f334b9b3`) ohne diese Änderungen (Umgebung blockiert `esm.sh`, `assets.clashk.ing`). Keine Regression durch dieses Paket erkennbar, aber die Cloud-App-Tests sind lokal **nicht** grün lauffähig; CI auf GitHub ist maßgeblich.

## 8a. Nacharbeit nach unabhängigem GPT-Review (18.12., Head `84ef948f`)

Behoben im isolierten Paket (jeweils mit Negativtest; mutationsgeprüft für die Sperre der gespielten Tage):
- **Clanwechsel (P1):** Rolle, Navigation, Mitglieder, Statistik, Datenstand, Saisongröße und gespeicherte Aufstellungen werden als **eine Einheit** (`workspace.mjs`) ersetzt; je Fixture-Clan eigene Daten und Rolle. Ohne Clan keine Statistik/Frische, Rückwechsel stellt den Ausgangszustand exakt her, späte Antworten älterer Clans werden verworfen.
- **Gespielte Tage (P1):** Ein Tag gilt nur mit gespeicherter Aufstellung als gespielt (`lockedLineups` ist die einzige Quelle, `playedDays` abgeleitet). Spätere Kaderänderungen betreffen nur künftige Tage; „gespielt“ ohne Aufstellung sperrt nicht und wird nicht als offiziell ausgegeben; Gäste haben keinen gespielt-Zustand. **Prototyp-Regel, noch nicht gegen den Fachvertrag geprüft:** speichern nur der nächste Tag, entsperren nur der zuletzt gespielte.
- **Gast/Teamgröße/Frische (P1):** Laden per Tag liefert nur Roster; Teamgröße bleibt unbekannt (vorläufige Teilnahme), außer die Quelle bestätigt eine Saison ausdrücklich (nur Fixture `#2PQ`). Abruf-Zeiten kommen aus dem Quellergebnis und sind als simuliert markiert; Race zwischen Wechsel/Reset und laufendem Abruf abgefangen. `cloudSave` heißt jetzt `accountWorkspace` (Konto, kein Schreibrecht; Schreibfähigkeiten bleiben `planEdit`/`kaderEdit`, deny-by-default).
- **P2:** Brücken zeigen auf die Root-App (`../cloud-app.html`, im Test belegt), „Weiteren Clan verbinden“ öffnet einen ehrlichen Hinweis mit Link statt zum Plan zu springen, `parseHash` fällt bei fehlerhaftem %-Escape sicher auf den Plan zurück, `clan-konto/altdaten` ist eine echte Unterroute, die Verlaufslinie behält echte Lücken, `asOf` im Stats-Adapter ist Pflichtparameter (Aufrufer besitzt die Uhr). Die Vorschau **läuft nur lokal** (Host-Schutz in `preview.html`) und ist von der bestehenden App nicht referenziert (Test); **noch offen für die Integration:** Pages-/TEST-Build muss `planner-ui/` ausdrücklich ausschließen oder bewusst als isolierte Testvorschau freigeben.
- **WebKit:** neuer, schmaler Workflow `.github/workflows/planner-ui-webkit.yml` (nach dem Muster von `statistics-webkit.yml`, nur bei Änderungen am Paket, ohne Secrets/Deployment). Ergebnis am Head `f0083e83`: **34/34 grün** ([Lauf](https://github.com/Smolmig/cwl_planer/actions/runs/50254173258)); der erste Lauf scheiterte, weil WebKit `--no-sandbox` ablehnt (Testcode, behoben). Das ist Playwright-WebKit unter Linux, **kein** echtes iPhone-Safari/PWA; lokal weiter nur Chromium.

## 9a. Integrationsgates aus dem Delta-Review (18.12., Code-Head `f0083e83`)

Die isolierte Shell ist als Architekturgrundlage abgenommen, **nicht** für Integration/TEST/Merge/Release. Vor der Integration:
- Entsperren: bestehende Regel `lastUnlockableDay`/`unlockDay` übernehmen (nur zuletzt bestätigter Tag), dazu die bedingte Vize-Sperre `reviewLockedForVize` und die Bestätigung vor dem Entfernen eines tatsächlichen Lineups erhalten.
- Historische Aufstellungen behalten ihren Zustand bei Umbenennung, RH-Änderung und Austritt: echte Spieler-Snapshots (wie `lineupPlayer`), Quelle manuell/API, gültige Lineup-Größe, Rollen-/Schreibgrenzen; Anzeige und Export dürfen nicht auf aktuelle Mitglieder zurückfallen (der Adapter setzt bisher `snapshots: {}`). Regressionstests dazu.
- Der Fixture-Clanwechsel ist kein Nachweis echter Draft-/Cloud-Persistenz: autoritativen Zustand je Clan laden, keine Verluste/Überschreibungen.
- `planner-ui/` aus Pages-/TEST-Builds ausschließen (außer ausdrücklich freigegebene Testvorschau); vorhandene Testversionen #492/#493/#495 nicht überschreiben.
- Gast-Persistenz: **entschieden und umgesetzt** (siehe GUEST_DRAFT_CONTRACT.md); im echten Produkt zusätzlich mit echter iPhone-/PWA-Prüfung (Speicherbereinigung durch Safari).

## 9b. Gast-Persistenz, Altdaten, Snapshots, CSP (18.12., nach Nutzerfreigabe)

- Gast-Persistenz laut [GUEST_DRAFT_CONTRACT.md](GUEST_DRAFT_CONTRACT.md): browserlokal (`cwl_planer_guest_v1`), keine Cloud, kein Gastbackup, bewusstes Zurücksetzen mit Bestätigung, keine automatische Kontoübernahme. Altdaten des Offline-Planers (`cwl_planer_mobile_v9`) nur lesend erkannt, Übernahme nur per Klick, Originalschlüssel bleibt byte-identisch.
- Spieler-Snapshots, Entsperren nur des letzten Tags mit Bestätigung, Vize-Freigabesperre im Prototyp umgesetzt; Shell läuft im Test unter der TEST-Kandidaten-CSP ohne Verstöße.
- Tests lokal (Chromium): **20 Core + 3 Altcode-Parität + 25 Browser = 48/48 grün**. CI am jeweiligen Head im PR maßgeblich.
- Integrationsplan: [APP_SHELL_INTEGRATION_PLAN.md](APP_SHELL_INTEGRATION_PLAN.md).

## 9. Nicht geprüft / offen

- **WebKit/Safari** lokal nicht lauffähig (nur Chromium installiert); in CI läuft Playwright-WebKit (siehe 8a). Echtes iPhone-Safari/PWA bleibt offen.
- Echte Geräte (iPhone Safari/PWA, Android), 3440-px-Ultrawide, 200 %-Zoom auf echten Geräten.
- Angemeldete Rollen gegen echtes Supabase, echtes Laden per Clan-Tag (Proxy fehlt), realer Cloud-Start, Startgewicht der integrierten Shell.
- Light/Dark-Review der Ansichten Einsätze/Statistik/Clan-Tools nur teilweise visuell geprüft (Light: Plan, Statistik, Mehr, Kader).
- A/B entschieden (rollenabhängig), Nutzerabnahme der Umsetzung offen; keine TEST-Bereitstellung; kein Merge/Release.
- Nutzer-Abnahme (#213) steht aus.

## 10. Kosten und Konsolidierung – Bewertung 22.12.2026

Messung im lokalen Echt-Stack (Handybreite, 8 s nach Start, ohne Service Worker), Stand vor und nach der Zusammenführung doppelter Modul-URLs:

| | Alte Oberfläche | Neue Oberfläche |
|---|---|---|
| Dateien | 51 → 44 | 90 → 82 |
| Übertragen (gzip) | 545 → 499 KB | 687 → 634 KB |
| JS-Speicher | 12–17 MB | 20 MB |
| DOM-Knoten | 6 814 | 7 142 |
| Datenbankabfragen beim Start | 42 | 42 |

**Befund.** Die neue Oberfläche ist eine Darstellungsschicht über der bestehenden Logik (`window.CWLLegacy`). Sie fragt nichts zusätzlich ab und hat keine zweite Fachlogik (Planregeln `cwl-plan-rules.js`, Statistik `cwl-stats-core`, Import, Collector und Solver sind dieselben). Sie ist aber noch **zusätzlich**: die alte Oberfläche wird mitgeladen und im Hintergrund gezeichnet. Größter Posten ist `cloud-app.html` (778 KB roh, davon 356 KB CSS und 272 KB Inline-Skript). Erst das Entfernen der alten Darstellung macht das System insgesamt schlanker.

**Erledigt:** jedes Modul unter genau einer URL (`tests/module-single-url.test.cjs`), gemeinsamer Kader-Leerzustand, Inline-Abstände durch eine Klasse ersetzt. `cwl-goldpass-core.mjs` bleibt bis zum Ende des Weihnachts-Grinds byte-identisch zu LIVE (lädt `cwl-live-core` beim Öffnen von Goldpass ein zweites Mal).

**Stufenplan** (jede Stufe mit Löschungen braucht eine eigene Freigabe):

1. Nach der LIVE-Umstellung und einer Beobachtungszeit: `?shell=0` und die alten Ansichten bereichsweise entfernen (Markup und CSS). Größter Hebel.
2. Inline-Skript bereichsweise in Module überführen und die Brücke `window.CWLLegacy` durch Modulaufrufe ersetzen, je Bereich mit Paritätstest.
3. ~~Hilfetexte aus der erzeugten Kopie zur einzigen Quelle machen.~~ Erledigt 28.12.2026: `cloud-help-content.mjs` (v1.76.0) ist die einzige Quelle für beide Oberflächen, `planner-ui/help-content.mjs` hält nur Abweichungen.
4. Startdaten: Alle Angriffe des aktiven Clans werden beim Start in Seiten zu 800 geladen, dazu die weiterer eigener Clans für die Formanzeige. Das ist heutiges LIVE-Verhalten; späteres Nachladen oder serverseitiges Zusammenfassen ist eine eigene fachlich zu prüfende Aufgabe.
