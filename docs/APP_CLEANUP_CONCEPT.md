# App-Cleanup-Konzept (Bestandsaufnahme und Empfehlungen)

**Stand:** 17.12.2026 · Basis: main `f334b9b` (Cloud v1.74.0) · Auftrag: [#46](https://github.com/Smolmig/cwl_planer/issues/46) (Gesamtreview), [#226](https://github.com/Smolmig/cwl_planer/issues/226) (Verständlichkeit), [#356](https://github.com/Smolmig/cwl_planer/issues/356) (Gastmodus/Offline-Ablösung), [#213](https://github.com/Smolmig/cwl_planer/issues/213) (Abnahme).
**Historischer Status 18.12.2026: Bestandsaufnahme abgeschlossen; Produktziel und wesentliche Richtungen entschieden, Umsetzung noch nicht begonnen.** Keine Funktion wurde entfernt, keine Produktion/DB/Testseite berührt. Laufende Arbeiten #492 und #495 sind nicht angefasst; dieses Dokument ändert keinen App-Code (kein App-Release).

**Aktueller Status 21.12.:** #496 gemeinsamer TEST-Kandidat 84e52305 ist veröffentlicht; erste Nutzersichtung zeigt mehrere Funktions- und UX-Blocker, keine Freigabe. [#46 Zwischenfeedback](https://github.com/Smolmig/cwl_planer/issues/46) ist führend, [Handoff](ACTIVE_PROJECT_HANDOFF.md) führt Gates. Redundante Grunddaten, Clanprofile/Account-Zugang, Plan-Leerzustand, Import-/Backup-Dialoge und Hilfe nach bestehenden Entscheidungen überprüfen; Datenbasis #494 zuerst. Die nachfolgende Bestandsaufnahme beschreibt v1.74.0, keine aktuelle Inventur. Keine Löschfreigabe, kein Merge/LIVE.

Führend bleibt GitHub: Anforderungen und Entscheidungen stehen in #46/#226/#356/#213, Prioritäten in #121. Dieses Dokument ist die **Befund- und Entscheidungsgrundlage**, keine zweite Roadmap.

## 1. Methode und Grenzen (bitte beim Lesen beachten)

- **Geprüft:** Quellcode von `index.html` (Offline), `cloud-app.html`, `cloud-sync.mjs`, Modulgraph, Service Worker/Manifeste, öffentliche Seiten, Issues #46/#226/#356/#213/#121, UX-/Copy-Leitlinien.
- **Gerendert:** lokaler Chromium (Playwright) mit **ausschließlich synthetischen Daten** („Demo Fighters“, „Spieler 01 …“), 390 px (Smartphone) und 1440 px (Desktop), Theme Arena Gold. `cloud-sync.mjs` war gestubbt (kein Netz, kein Login, keine Supabase-Verbindung). Statistik mit dem vorhandenen synthetischen Fixture aus `scripts/ui-practice-review.cjs`.
- **Nicht geprüft (bleibt offen):** angemeldete Rollen (Owner/Vize/Beobachter), Clanverwaltung, Goldpass/Grind, CWL-Saison-/Archivansichten mit echten Daten, das echte Startverhalten mit funktionierendem `esm.sh`/Supabase, echte Geräte (iPhone Safari/PWA, Android), VoiceOver/Zoom, Light/Dark/Cyber-Themes. Diese Punkte gehören in die Abnahme #213 bzw. in eine Sichtprüfung auf der TEST-Seite nach Anmeldung. Die Screenshots sind **Browseremulation, keine Geräteabnahme**.
- Zahlen sind Messungen auf der Sandbox-CPU (teils mit 4-fach gedrosselter CPU), also Größenordnungen, keine Gerätewerte.

Screenshots (alle synthetisch, Sammelblätter): [01 Mobil Gast](cleanup-screenshots/01-mobil-gast-hauptansichten.jpg) · [02 Mobil Mehr-Unterseiten](cleanup-screenshots/02-mobil-mehr-unterseiten.jpg) · [03 Desktop Gast](cleanup-screenshots/03-desktop-gast-hauptansichten.jpg) · [04 Mobil Statistik](cleanup-screenshots/04-mobil-statistik-reiter.jpg) · [05 Desktop Statistik](cleanup-screenshots/05-desktop-statistik-reiter.jpg) · [06 Backup-Import-Bestätigung](cleanup-screenshots/06-desktop-backup-import-bestaetigung.jpg).

## 2. Bestand: was es gibt

### 2.1 Einstiege und Seiten im öffentlichen Root

| Datei/Seite | Rolle | Größe | Befund |
|---|---|---|---|
| `cloud-app.html` + `cloud-sync.mjs` + 28 weitere statische Module | **Die eigentliche App** (Gast lokal + Cloud) | HTML 751 KB (176 KB gz), Module 706 KB (224 KB gz) | Monolith, 5 Tabs |
| `index.html` | Eigenständiger **Offline-Planer** (PWA, eigener Cache `cwl-planer-v1-1-0`) | 191 KB | 3 Tabs; 82 % der Zeilen identisch mit `cloud-app.html`; **Root-URL der Live-Seite zeigt auf ihn**; verlinkt nirgends zur Cloud |
| `grind.html` | Öffentliche Goldpass-Grind-Seite | klein | Eigener Zweig, bleibt (aktives Event) |
| `cloud-pilot.html` | Alpha-Cloud-Labor gegen die **Live**-Supabase | 15 KB | Nirgends verlinkt, öffentlich erreichbar |
| `cwl-demo.html` + `cwl-demo-data.mjs` | Demo mit fiktiven Daten | 18 KB | Nirgends verlinkt, von Tests genutzt |
| `grind-design-lab.html`, `grind-design-preview.html` | Design-Labor | – | Nirgends verlinkt, öffentlich erreichbar |

### 2.2 Navigation der Cloud-App (Ist)

- **Unten/Seitenleiste (5):** Plan · Mitglieder · Einsätze · Statistik (nur bei Cloud/Daten sichtbar, im Gastmodus ebenfalls sichtbar, aber leer) · Mehr.
- **Kopfzeile:** Cloud/Clan-Button, Zahnrad, „? Hilfe“, Aktualisieren, Profilwahl (Gast).
- **Mehr (3 Gruppen, 8–11 Kacheln):** Clan & Konto · Clanverwaltung (nur Berechtigte) · CWL-Regeln & Grunddaten · Clanprofile (nur Gast) · Goldpass-Verlosung (nur wenn aktiv) · CWL-Archiv · Design & Aktualisierung · Update-Verlauf · Backup & Import · App installieren · Hilfe & Sicherheit.
- **Zahnrad-Dialog:** Clan & Konto · Profile/Clans · CWL-Grunddaten · Clash-Mitglieder-Hinweis · Darstellung (6 Themes) · „Neu in v1.74.0“ · Backup & Wiederherstellung (lokal + portabel Cloud + erweiterte Planwiederherstellung) · Profil zurücksetzen · Fehler melden.
- **Statistik (6 Reiter):** Überblick · CW & CWL · Spielerform · Vergleiche (4 Unterreiter) · Verlauf & Kriegsarchiv (2) · Ranked (3 Segmente + 4 Filter).
- **Weitere Ansichten:** Clan & Konto (Meine Clans, Verbinden, Zugriff teilen, Änderungsverlauf), Clanverwaltung (Merkmale, Regeln, Angriffsleistung, Fehlangriffe, Handlungsbedarf, Beförderung/Rückkehr), CWL-Saison (Gruppe/Runden/Clan), Goldpass (CWL + Grind), CWL-Archiv, Hilfe (48 KB statischer Text), Installationsanleitung.

## 3. Befunde

Jeder Befund ist als **belegt** (gemessen/gerendert/im Code gesehen) oder **Annahme** gekennzeichnet.

### 3.1 Doppelte Bedienwege (belegt, Code + Screenshots 01/02/03)

| # | Befund | Folge |
|---|---|---|
| D1 | **Zahnrad und Mehr zeigen dieselben Karten über zwei Wege** (Profile, CWL-Grunddaten, Darstellung, Backup). Mehr-Unterseiten verschieben die DOM-Karten aus dem Zahnrad-Dialog (`openMoreSettings`). | Zwei Orte für dieselbe Aufgabe; #46 fordert „Backup nur Mehr, Design nur Zahnrad“ – **noch nicht umgesetzt** |
| D2 | **Clan & Konto hat drei Einstiege:** Kopfzeilen-Cloud-Button, Zahnrad-Karte, Mehr-Kachel (alle lösen `cloudOpen` aus). | Drei Wege, ein Ziel |
| D3 | **Hilfe/Problem melden:** Kopfzeile, Mehr → Hilfe, Fehler-melden-Knopf im Zahnrad, Installationshinweis in Hilfe und eigene Kachel. Die Hilfe erklärt selbst „Zahnrad enthält …, Mehr enthält …“. | Lange Erklärung eines unübersichtlichen Zustands |
| D4 | **Update-Infos dreifach:** „Neu in v1.74.0“-Box im Zahnrad/„Design & Aktualisierung“, Kachel „Update-Verlauf“, Link „Alle Updates ansehen“. | Redundant; #46 will Verlauf primär im Zahnrad |
| D5 | **App installieren:** Kachel, Banner in Mehr (iOS), Button in Hilfe, eigene Ansicht. | Vertretbar, aber vier Pfade |
| D6 | **Goldpass:** zwei Handler (`goldpass`, `activity-goldpass`) und zwei Ansichten; #46 fordert **ein** Einstiegsziel mit zwei Tabs (CWL/Grind). | Im Livezustand nicht geprüft (Event-abhängig) |
| D7 | **Zwei Clan-Modelle** nebeneinander: lokale „Clanprofile“ (Gast) und Cloud-Clans. | Verwirrend, löst sich mit Gast-/Offline-Konzept (Abschnitt 5) |
| D8 | **Zwei Bezeichnungen derselben Ansicht:** Tab „Einsätze“ (Cloud) / „Übersicht“ (Offline), Titel „Einsatzverteilung“; Tab „Mitglieder“ ist fachlich Kaderplanung (#46 offen: „Kader“/„Mitgliederplanung“). | Benennung mit dir abstimmen |

### 3.2 Bedienbarkeit und Gestaltung (belegt, Screenshots)

- **U1 Kopfzeile mobil (Gastmodus):** 136 px hoch (16 % eines 844-px-Displays), vier Icon-Knöpfe plus Profilwahl. Mehrere Ziele unter 44 px: Cloud 39×36, Zahnrad 36×36, Hilfe 55×36, Sync-Info 34×34, Profilwahl 38 hoch, Inline-Schließen 30×30. Verstößt gegen die 44-px-Vorgabe (#46). Im Cloud-Modus ist die Profilzeile ausgeblendet, die tatsächliche Höhe dort nicht gemessen (**offen**).
- **U2 Mitglieder (Kaderplanung):** Bei 30 synthetischen Mitgliedern 167 interaktive Elemente, **126 unter 44 px** (vor allem Checkboxen 22×22, Pfeil-Buttons). Mobil sind pro Zeile Reihenfolge-Pfeile, „Bearbeiten ▾“, zwei Checkboxen (Dabei/Fix) und eine kleine Detailzeile dicht gepackt. Desktop: breite Tabelle mit sehr großem Abstand zwischen Name und Spalten, hohe Zeilen bei wenig Inhalt.
- **U3 Mehr:** Mobil gut gruppiert und lesbar. Desktop (1440 px) zeigt zwei ungleich lange Spalten, im Gastmodus nur **eine** Kachel in „Verlosungen & Archiv“. Die Zusammenfassung „Verwalte deinen Clan, Verlosungen und gespeicherte Daten“ passt nur zur Hälfte der Kacheln.
- **U4 Statistik:** 6 Reiter in zwei Reihen (mobil), „Vergleiche“ und „Ranked“ enthalten weitere Unterreiter/Filter. Der Überblick stapelt Karte-in-Karte (Clankriege/CWL/Diagramm/Spieler im Fokus) – das widerspricht der Leitlinie „gruppiere mit Abstand statt mit Kästen“. **Im Gastmodus ist der Statistik-Tab sichtbar, aber leer** („Melde dich an …“).
- **U5 Themes:** 6 Optionen (Arena, Dunkel, Hell, System, Cyber, Cyber hell). Deine Entscheidung in #46 (niedrige Priorität): nur Arena dunkel/hell. Die anderen Themes sind ein reiner Wartungs-/Testaufwand (alle Screens × Themes).
- **U6 Externe Bilder:** Rathaus-Icons kommen von `assets.clashk.ing` (Drittanbieter-CDN). Beim Test blockiert (16 Requests), der Fallback ist optisch nicht bewertet (**offen**). Datenschutz-/Verfügbarkeitsfrage, siehe 3.4.
- **U7 Hilfe:** 48 KB statischer Text im Hauptdokument, lange Seite mit gemischten Themen; #46/#226 fordern aufgabenbasierte Kapitel.
- **U8 „Fehler/Problem melden“:** erzeugt eine GitHub-URL mit vollständigem User-Agent und Profildaten (Anzahl, Kriegsgröße, Tage) – Befund aus #46 vom 15.12., weiterhin offen. Entscheidung zu datensparsamer Vorschau steht aus.
- **U9 Positiv, behalten:** klare Gruppierung in Mehr (mobil), Tag-Chips im Plan, Fairness-Balken in Einsatzverteilung, Statistik-Kopf mit Datenstand, Rückweg-Buttons in Unterseiten, Arena-Gold-Stil durchgängig.

### 3.3 Funktionale Altlasten (belegt, Dateien)

- **A1 `cloud-pilot.html`:** Alpha-Seite gegen die **produktive** Supabase (publizierbarer Schlüssel, per Design öffentlich), nirgends verlinkt, laut `docs/CLOUD_PILOT.md` ist ihre URL als Auth-Redirect freigegeben. Zusätzliche, unnötige Angriffsfläche.
- **A2 Design-Labore** (`grind-design-lab.html`, `grind-design-preview.html`, `docs/design/…`) sind öffentlich ausgeliefert, obwohl Entwicklungsartefakte. Der Test `grind-design-lab-browser.legacy.cjs` ist bereits als „legacy“ markiert.
- **A3 `README.txt` (68 KB)** besteht fast nur aus Release-Protokollen von November – doppelt zu `CHANGELOG.md` (248 KB) und widersprüchlich zum aktuellen Stand (nennt v1.16.65 als aktuell).
- **A4 Strategischer Pilot:** 13 Dateien `cwl-strategic-*.mjs` (153 KB) werden nur geladen, wenn `globalThis.CWLStrategicStaging===true`, also **im produktiven Bundle mitausgeliefert, aber inaktiv**. Sieben weitere Module (`cwl-strategic-holdout/opponents/standings`, `cwl-stats-revision`, `cwl-grind-bonus-research`, `cwl-grind-battle-runner`, `cloud-member-rule-server-guard`) werden von keiner App-Datei importiert, nur von Tests/Skripten. Gehört zur Planer-Linie #407 – **nicht** vorschnell löschen, aber aus dem produktiven Auslieferungsumfang herauslösen oder klar kennzeichnen.
- **A5 Betriebsballast (nur benannt, nicht Teil dieses Cleanups):** 45 Workflow-Dateien (viele UAT-/SQL-CI pro abgeschlossenem Feature), 110 Migrationen, 86 Dokumente unter `docs/`. Ein Konsolidierungsaudit lohnt sich erst später und liegt außerhalb dessen, was die Nutzer der App sehen.
- **A6 Zwei Service-Worker-Welten:** `service-worker.js` cached nur den Offline-Planer; Cloud-Module werden `no-store` geholt. Beide Manifeste haben `scope: "./"` – überlappender Scope (historisch durch `id`/`start_url` entschärft, siehe Release v1.14.4).

### 3.4 Performance (gemessen, Größenordnung)

| Messung (Chromium, CPU 4× gedrosselt, `cloud-sync` gestubbt) | Offline 30 / 50 Mitglieder | Cloud-Gastshell 30 / 50 Mitglieder |
|---|---|---|
| DOMContentLoaded | 330 / 443 ms | 622 / 717 ms |
| DOM-Knoten | 4 174 / 6 274 | 6 328 / 8 644 |
| Tab-Wechsel Mitglieder/Einsätze | ~50–70 ms | ~35–56 ms |

- **P1 Startgewicht:** `cloud-app.html` enthält 347 KB Inline-CSS, 236 KB Inline-JS und 48 KB Hilfe; dazu 274 KB klassische Skripte und 706 KB statisch importierte Module (Statistik-Workspace, Gruppen-Archiv, Portabel-Backup-UI, Clashperk-XLSX u. a. werden beim Start mitgeladen, auch wenn sie selten gebraucht werden). Bereits lazy: Release-Historie, Goldpass-/Aktivitätsansichten, Ranked-Ansicht, strategischer Pilot. **Kandidaten fürs späte Laden:** Hilfe, Statistik-Workspace, Archiv-Ansichten, Backup-UI, XLSX-Importer.
- **P2 Laufzeitabhängigkeit `esm.sh`:** `cloud-sync.mjs` lädt supabase-js beim Start von einem Drittanbieter-CDN (Version gepinnt, keine Integritätsprüfung). Fällt das CDN aus, fehlen alle Cloud-Funktionen. Gemessen: Der **Gastplaner bleibt dabei benutzbar** (erstes Rendern nach ~0,15 s auch bei 8 s blockiertem `esm.sh`). Empfehlung: Bibliothek selbst ausliefern oder mit Prüfsumme pinnen (Supply-Chain/Verfügbarkeit). Ob die UI bei CDN-Ausfall einen verständlichen Hinweis zeigt, ist **nicht geprüft**.
- **P3 Messlücke:** Echter Cloud-Start (Anmeldung, Supabase, Realtime, Statistikabruf) war in der Sandbox nicht messbar. Messung auf TEST mit echtem Gerät ist Teil von #213/Umsetzung.
- **P4 Plan rendert alle sieben Kriegstage** (6–9 k DOM-Knoten bei 30–50 Mitgliedern); aktuell unproblematisch, bei 50 Spielern aber größter Hebel (nur aktiven Tag voll rendern) – niedrige Priorität.

## 4. Empfehlungen je Bereich

Legende: **B** behalten · **V** verbessern · **Z** zusammenführen · **E** entfernen (nur nach deiner Entscheidung) · Priorität **P1** = zuerst, risikoarm, hoher Nutzen · **P2** = danach · **P3** = später/niedrig.

| Bereich | Empf. | Prio | Begründung / Abhängigkeit / Risiko |
|---|---|---|---|
| Plan (Tag-Chips, Aufstellung, Plan-Aktionen) | B | – | Kernfunktion, Design freigegeben. Nur Touch-Ziele prüfen (Info-Knopf, Schließen). |
| Mitglieder (Kaderplanung) | V | P1 | Touch-Ziele ≥44 px, Zeile vereinfachen (Dabei/Fix als Segment, Reihenfolge-Pfeile hinter „Bearbeiten“), Desktop-Spalten enger. Benennung „Kader“ vs. „Mitglieder“ mit dir klären (D8). Kein Datenmodell-Eingriff. |
| Einsätze (Verteilung) | B | P3 | Gut lesbar; nur Name vereinheitlichen (Cloud „Einsätze“ / Offline „Übersicht“). |
| Statistik – Struktur | V | P2 | Reiter von 6 auf 4–5 bündeln (z. B. Verlauf & Archiv in Überblick/Vergleiche), Karte-in-Karte im Überblick auflösen, im Gastmodus Tab ausblenden oder klar als „nach Anmeldung“ erklären. **Fachlogik und Datenregeln unverändert**; Statistikpaket #110 hat Vorrang bei Detailfragen. |
| Statistik – Ranked/Vergleiche | B | – | Gerade in v1.74.0 neu und noch nicht geräteabgenommen (#213). Erst nach UAT anfassen. |
| Mehr – Struktur | V | P1 | Gruppen behalten (U9), Goldpass auf **einen** Einstieg mit zwei Tabs (D6), Desktop-Spalten ausgleichen, Beschreibungstext anpassen. |
| Zahnrad-Dialog | V + Z | P1 | Zum **Schnellmenü** verkleinern: Darstellung, Version/Neu-in, Clan & Konto (genau wie #46). Profile, CWL-Grunddaten und Backup nur über Mehr (D1). Das löst auch Doppel-Wartung in Hilfe/Tests. |
| Clan & Konto | Z | P1 | Ein Hauptweg (Mehr), Kopfzeilen-Button bleibt als Kurzzugriff mit Status; Gear-Karte entfällt (D2). |
| Backup & Import | B + Z | P1 | Nur in Mehr. Import ersetzt **alle** lokalen Profile (Bestätigungsdialog vorhanden, Screenshot 06): Option „als neues Profil hinzufügen“ prüfen (Datenverlust-Schutz). Cloud-Portabel-Backup unberührt (#178). |
| „Erweiterte Wiederherstellung · nur CWL-Plan“ | V | P3 | Selten, verwirrend neben dem portablen Backup; nach Abschluss der Backup-Linie (#178) eindeutig als Altfunktion kennzeichnen oder entfernen (**E nur nach Entscheidung**). |
| Update-Verlauf | B + Z | P2 | Verlauf bleibt (Pflichtfunktion, AGENTS.md); Kachel und Zahnrad-Link zusammenführen (D4). Lazy-Load bleibt. |
| Design/Themes | V | P3 | Auf Arena dunkel/hell reduzieren (#46-Entscheidung), Migration gespeicherter Themes testen. Spart Wartungsaufwand, kein Datenrisiko. |
| App installieren | B | P3 | Funktioniert; Banner und Kachel zusammenlegen, Hilfe verlinkt (D5). Nicht aus laufender PWA-Installation entfernen (#46). |
| Hilfe & Sicherheit | V | P2 | Aufgabenbasierte Kapitel, kurze Bedienwege, später laden (48 KB sparen), Inhalt erst **nach** der Navigationsbereinigung schreiben, sonst doppelte Arbeit. |
| Fehler/Problem melden | V | P2 | Datensparsame Vorschau (nur freiwillige Angaben) statt kompletter User-Agent/Profilwerte (U8). Entscheidung nötig. |
| Clanverwaltung | B | – | Nicht gerendert/geprüft. Erst in der geplanten Clanverwaltungs-Runde (#183) bewerten. |
| Goldpass/Grind | B (Einstieg Z) | P2 | Event läuft bis 28.12.; Einstieg erst nach Eventende (#436/#430) ändern. |
| CWL-Archiv/CWL-Saison | B | – | Nicht gerendert; Archivdaten nicht anfassen (#365-Lehre: Delta gegen aktuelles main). |
| Gastmodus | V | P2 | Siehe Abschnitt 5; Statistik-Tab im Gast klären. |
| Offline-Planer `index.html` | E (gestuft) | P2 | Nur nach den Gates in Abschnitt 5. |
| `cloud-pilot.html` | E | P1 | Unverlinkte Alpha-Seite gegen Live-Supabase. Vorher Auth-Redirect-Liste in Supabase prüfen (nur lesen/Nutzerentscheidung), dann Datei und Dokument-Hinweis entfernen. |
| Design-Labore (öffentlich) | E/verschieben | P2 | Aus Root nach `docs/` verschieben oder entfernen; Tests anpassen. |
| `cwl-demo.html` | Z | P3 | Idee: als „Demo-Clan“ im Gastmodus nutzen (Schaufenster für neue Nutzer) statt eigener Seite – Produktentscheidung. |
| `README.txt` | V | P1 | Durch kurze README mit Einstieg/Link ersetzen; Historie bleibt in CHANGELOG/Git. Reine Doku. |
| Strategischer Pilot (Auslieferung) | Z (Bundle) | P3 | Mit #407 klären; derzeit nur Auslieferungsumfang, kein Nutzereffekt. |
| Kopfzeile mobil | V | P1 | Touch-Ziele ≥44 px, Höhe reduzieren (z. B. Profilwahl in Mehr/Zahnrad, Hilfe in Mehr). |
| supabase-js von `esm.sh` | V | P2 | Selbst ausliefern oder mit Prüfsumme pinnen (Verfügbarkeit/Supply-Chain). |
| Startgewicht (lazy Module) | V | P2 | Hilfe, Statistik-Workspace, Archive, Backup-UI, XLSX erst bei Bedarf laden; vorher auf TEST mit Gerät messen. |
| Workflows/Migrationen/Docs-Bestand | – | P3 | Außerhalb dieses Cleanups; später Konsolidierungsaudit. |

## 5. Sichere Ablösung des Offline-Planers (#356)

### 5.1 Verifizierte Tatsachen (synthetische Daten, lokaler Chromium)

1. **Gleicher Browser:** Die Cloud-App im Gastmodus liest denselben `localStorage`-Schlüssel (`cwl_planer_mobile_v9`) wie der Offline-Planer – die Offline-Daten erschienen in `cloud-app.html` sofort (Demo Fighters, 30 Mitglieder). Für Nutzer, die im Browser-Tab arbeiten, ist **keine Migration nötig**.
2. **Anderer Speicher (z. B. installierte PWA):** Export „Komplettes Backup erstellen“ aus `index.html` → Import „Backup wiederherstellen“ in einem frischen Browserkontext der Cloud-App funktionierte (Ergebnis: Profil „Demo Fighters“, 30 Mitglieder). Der Import **ersetzt alle lokalen Profile** nach Bestätigungsdialog (Screenshot 06).
3. **Offline-Start der Cloud-App ist nicht möglich:** Der Service Worker cached `cloud-app.html` nicht. Der Gastplaner selbst läuft ohne `esm.sh`, aber ohne Netz lädt die Seite nicht. Das ist der **einzige echte Funktionsverlust** bei der Ablösung.
4. **`index.html` ist die Root-URL** der Live-Seite und startet eine eigene installierbare PWA; sie verweist nicht auf die Cloud (kein Hinweis, kein Umzugspfad).

### 5.2 Offen und nicht verifiziert

iOS-/Android-Verhalten installierter alter PWAs (isolierter Speicher, Weiterleitung innerhalb der Standalone-App, Service-Worker-Update), Verhalten bei Weiterleitung aus alter Installation, Nutzerzahl der Offline-Variante (Annahme: gering, **nicht belegt** – bitte kurz bestätigen), echtes Offline-Bedürfnis.

### 5.3 Entscheidungen, die du vorab treffen musst

- **E1:** Muss die App **ohne Netz starten** können (Spielfeld ohne Empfang)? Nein → Offline-Planer kann nach Parallelphase ersetzt werden. Ja → Gastkern der Cloud-App per Service Worker vorab cachen (Zusatzaufwand), erst dann ablösen.
- **E2:** Gast-Clan-Tag-Laden (#356) vor oder nach der Ablösung? Empfehlung: **danach**, getrennt (braucht Edge-Proxy, Rate-Limit, Abuse-Schutz → eigener Backend-Scope). Der heutige Gastplaner (manuelle Liste/CSV) deckt Offline-Nutzer bereits ab.
- **E3:** Zeitplan (nicht vor Januar-CWL und Eventende 28.12.).

### 5.4 Vorgeschlagene Stufen (jede einzeln freigeben)

1. **Hinweis statt Entfernung:** In `index.html` ein dauerhaft sichtbarer Umzugshinweis mit Link zur Cloud-App und Backup-Anleitung (Offline-Code bleibt funktionsfähig).
2. **Parallelphase** (z. B. 4–8 Wochen), Rückmeldungen sammeln, UAT aus #356 (ohne Konto, mit Konto, Gast→Login, iOS/Android/Desktop-Neuinstallation, Update, bestehendes Offline-Backup, fremder Clan).
3. **`index.html` wird Weiterleitung/Umzugsseite** (nicht löschen: Root-URL und installierte PWA zeigen weiter darauf); Service Worker ersetzen durch einen aufräumenden Nachfolger (alten Cache entfernen).
4. **Entfernen des Offline-Codes** und der doppelten Pflege (Tests `offline-*`, Help-Abschnitte, Manifest) erst nach bestätigter Migration.
- **Gates:** Backup-Export/-Import und Gast-Weiterleitung auf echtem iPhone/Android getestet; Nutzer informiert; Rückfallweg (altes `index.html` per Git-Permalink wiederherstellbar, keine DB-Änderung nötig).
- **Risiken:** Datenverlust durch Import-Ersetzung (Gegenmaßnahme: „als neues Profil“), überlappende Service-Worker-Scopes, Nutzer mit installierter alter PWA ohne Netz.

## 6. Umsetzungspakete (Vorschlag, jeweils eigener Draft-PR)

Alle Pakete ändern die Monolith-Datei `cloud-app.html` bzw. `cloud-sync.mjs`. **Konfliktschutz:** #492 (Importer/Backup/`cloud-sync`) und #495 (TEST-Labor) müssen zuerst abgeschlossen oder stabil gemergt sein; sonst entstehen Merge-Konflikte in denselben Dateien. Klassifizierung nach [VERSIONING.md](../VERSIONING.md) im jeweiligen PR; Release-Pflichten (Hilfe, Update-Verlauf, Changelog) pro Cloud-Release.

| Paket | Inhalt | Prio | Klasse (Vorschlag) | Abnahme |
|---|---|---|---|---|
| **C1 Doku/Altlasten ohne App-Eingriff** | `README.txt` ersetzen; `cloud-pilot.html` und Design-Labore aus dem öffentlichen Root entfernen bzw. verschieben; tote Verweise bereinigen | P1 | Kein Cloud-Release (nur Doku/Repo); Auth-Redirect vorher prüfen | CI + Link-Check |
| **C2 Touch-Ziele und Kopfzeile** | Ziele ≥44 px (Kopfzeile, Mitglieder-Zeilen, Checkboxen), Kopfzeile reduzieren | P1 | PATCH | Screenshots 320/390/430/1440, Tastatur, Beobachterrolle, echtes iPhone (#213) |
| **C3 Navigation/Einstellungen** | Zahnrad → Schnellmenü; Backup/Profile/Grunddaten nur Mehr; Clan & Konto Hauptweg; Update-Verlauf zusammenführen; Beschreibungstexte | P1 | PATCH oder MINOR (Begründung im PR) | Deep Links, Zurück, Fokus, Rollen, Hilfe-Text zeitgleich |
| **C4 Mitglieder/Kader** | Zeilenvereinfachung, Benennung (nach Entscheidung D8) | P2 | PATCH | Fixture mit 30/50 Mitgliedern, Eingaben/Scroll/Fokus bleiben bei Refresh |
| **C5 Statistik-Struktur** | Reiter bündeln, Karte-in-Karte auflösen, Gastzustand | P2 | PATCH/MINOR | Nach UAT von v1.74.0; Statistikregeln unverändert (#110) |
| **C6 Hilfe & Meldeweg** | Hilfe aufgabenbasiert und lazy; Problem-melden datensparsam | P2 | PATCH | Copy-Guide (#226), Vorschau ohne Datenabfluss |
| **C7 Performance** | supabase-js selbst ausliefern/pinnen, lazy Module, Messung auf TEST/Gerät | P2 | PATCH | Vorher/Nachher-Messung, Offline-Fallback-Hinweis |
| **C8 Offline-Ablösung** | Stufen 5.4, nach E1–E3 | P2 | MINOR/MAJOR (Begründung) | UAT #356 |
| **C9 Themes reduzieren, Demo-Clan** | Arena dunkel/hell, Demo statt eigener Seite | P3 | PATCH/MINOR | Theme-Migrationstest |

**Empfohlene Reihenfolge:** #492/#495 abschließen → C1 → C2 → C3 (zusammen mit Hilfe-Textanpassung) → C4/C5 → C6/C7 → C8 → C9. Große Navigationsumbauten (C3) nicht unmittelbar vor der Januar-CWL veröffentlichen; C1/C2 sind klein genug, um es zu können. Anschließend #407.

## 7. Historische Entscheidungsfragen der Analyse (17.12.2026)

**Aktualisierung 18.12.:** Die neuen verbindlichen Anforderungen stehen in [#46](https://github.com/Smolmig/cwl_planer/issues/46), [#356](https://github.com/Smolmig/cwl_planer/issues/356), [#103](https://github.com/Smolmig/cwl_planer/issues/103), [#178](https://github.com/Smolmig/cwl_planer/issues/178), [#226](https://github.com/Smolmig/cwl_planer/issues/226) und [#176](https://github.com/Smolmig/cwl_planer/issues/176); Prioritäten #121. Neue App-Grundarchitektur und Grind-Obsidian-Design statt bloßer Alt-Theme-Konsolidierung. Hauptnavigation A/B noch visuell zu vergleichen, Verifizierung/Claim/Transfer als Fachentwurf getrennt prüfen. Ältere Vorschläge unten sind historische Fragen, keine aktiven Aufträge.

1. **Zahnrad als Schnellmenü** (Darstellung, Version, Clan & Konto) und **Backup/Profile/Grunddaten nur in Mehr** – wie in #46 bereits vorgesehen: bestätigen?
2. **Benennung** des Tabs „Mitglieder“ (Kader / Mitgliederplanung / unverändert) und Vereinheitlichung „Einsätze/Übersicht“.
3. **Statistik-Reiter** von 6 auf wenige bündeln – Richtung ok? Soll der Tab im Gastmodus verschwinden?
4. **Offline:** Brauchst du echten Offline-Start (E1)? Wie viele Nutzer haben die alte PWA installiert (E3)?
5. **Entfernen ohne Funktionsverlust:** `cloud-pilot.html`, öffentliche Design-Labore, `README.txt`-Inhalt – ok? (`cwl-demo.html` als Demo-Clan umwidmen oder entfernen?)
6. **Themes:** nur Arena dunkel/hell (bestehende Entscheidung) – jetzt oder später?
7. **Problem melden:** datensparsame Vorschau bevorzugt oder privater In-App-Meldeweg (#46)?
8. **Import-Ersetzung:** Soll der Backup-Import optional „als neues Profil“ anbieten?

## 7a. Entscheidungsvorlage für Oliver (19.12.2026) – die acht Aufräum-Fragen in Kürze

Jede Frage mit meiner Empfehlung und dem, was dann passiert. **Nichts davon wird ohne dein Ja umgesetzt oder entfernt.** Die neue Oberfläche auf der Testseite zeigt die Empfehlungen bereits so, damit du sie ansehen kannst; zurückbauen ist jederzeit möglich.

1. **Zahnrad nur noch als Schnellmenü?** Empfehlung: **Ja.** Im Zahnrad bleiben Darstellung, Version/„Neu in…“ und Clan & Konto. Profile, CWL-Grunddaten und Backup liegen nur noch unter „Mehr“. Heute gibt es dieselben Karten auf zwei Wegen, das verwirrt. Kein Funktionsverlust.
2. **Namen der Reiter.** Empfehlung: „Mitglieder“ heißt **Kader**, „Einsätze/Übersicht“ überall **Einsätze**. Die fünf Hauptpunkte sind dann Plan · Kader · Einsätze · Statistik · Clan-Tools (Mehr für Rest). Reine Beschriftung.
3. **Statistik: 6 Reiter auf 4 bündeln?** Empfehlung: **Ja:** Überblick · Spieler · Vergleich · Verlauf (Ranked und Kriegsarchiv wandern dort hinein, nichts geht verloren). Im Gastmodus bleibt der Reiter sichtbar, sagt aber ehrlich „Keine Daten“, statt zu verschwinden, damit Gäste sehen, was ein Konto bringt.
4. **Brauchst du echten Offline-Start?** Hier brauche ich deine Antwort. Wenn **nein**, kann die alte Offline-Seite (`index.html`) nach einer Übergangszeit durch einen Umzugshinweis ersetzt werden. Wenn **ja**, muss der Gastplaner der neuen App vorab zwischengespeichert werden (mehr Aufwand). Frühestens nach dem Eventende 28.12. und der Januar-CWL, nie ohne Backup-Anleitung.
5. **Alte Seiten entfernen?** Empfehlung: `cloud-pilot.html` (unverlinkte Alpha-Seite gegen die echte Datenbank) und die öffentlichen Design-Labore **entfernen**, `README.txt` durch eine kurze README ersetzen (die Historie steht im Changelog). `cwl-demo.html` später als **Demo-Clan** im Gastmodus weiterverwenden statt als eigene Seite. Vorher prüfe ich die Anmelde-Rücksprungliste, damit nichts bricht.
6. **Themes.** Empfehlung: **nur Dunkel, Hell und „System“** (Grind Obsidian), die vier alten Themes entfallen. Gespeicherte alte Themes werden automatisch auf Dunkel/Hell abgebildet. Das spart Pflege und Testaufwand.
7. **Problem melden.** Empfehlung: **datensparsame Vorschau**: Du siehst genau, was gesendet würde, optionale Angaben (z. B. Gerät) lassen sich abwählen. Kein vollständiger Browser-String, keine Profilwerte. Ein privater Meldeweg in der App folgt später mit dem Backend.
8. **Backup-Import „als neues Profil“?** Empfehlung: **Ja,** als Standard bei vorhandenem Profil: Import legt ein neues Profil an, das bestehende wird nur nach ausdrücklicher Bestätigung ersetzt. Das schließt das Risiko, versehentlich Daten zu überschreiben.

**Nächster Schritt nach deinen Antworten:** Ich setze die bestätigten Punkte in der neuen Oberfläche um; Entfernen von Dateien oder Funktionen erst nach separatem Ja zum jeweiligen Punkt.

## 8. Abgrenzung und Doku-Gate

- Keine Produktions-/TEST-Änderung, keine Datenbankabfrage, keine Funktionsentfernung, kein Release. Screenshots/Skripte nutzen ausschließlich synthetische Daten; Messskripte liegen nicht im Repo (Ergebnisse stehen hier).
- Status: **Analyse dokumentiert, Produktentscheidungen 18.12. in führenden Issues festgehalten; App-Implementierung, Integration, TEST und Geräteabnahme noch offen.** Navigation/Verifizierung wie oben offen; keine Produktionsänderung.
