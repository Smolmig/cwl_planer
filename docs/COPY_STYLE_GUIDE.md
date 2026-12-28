# Textstandard und Audit-Plan für die Cloud-App (#226)

**Stand:** 11.11.2026 · Umsetzung in kleinen, separat testbaren Schritten.

## Was Nutzer zuerst sehen sollen

1. **Was ist das?** Kurzer Titel („Spielerform“, „Verpasste Angriffe“, „Angriffe auf gleiches RH“).
2. **Was bedeutet der Wert?** Knappes Ergebnis, eindeutige Einheit und Zeitbezug.
3. **Was kann ich tun?** Eindeutiger Button („Kriege auswählen“, „Aktualisieren“, „Pause prüfen“).
4. **Was ist noch unklar?** „Noch kein Angriff erfasst“ ist **nicht** dasselbe wie „Angriff verpasst“; Datenlücken dürfen nicht zu 0 % / 0 Angriffen werden.
5. **Wie wird es berechnet?** Methodik, Grenzen und Datenherkunft in bestehende `details`-Bereiche oder Hilfe verschieben, nicht durch neue Karten verdoppeln.

## Statushinweise nach Lebenszyklus (Nutzerentscheidung 15.12.2026)

Laufende CW/CWL-/Ranked-Wochen und andere noch nicht abgeschlossene Ereignisse: Datum bzw. laufenden Zeitraum und tatsächlich beobachtete Werte zeigen. Keine routinemäßigen Hinweise „vorläufig“, „noch unvollständig“ oder „weitere Meldungen unbekannt“, nur weil das Ereignis läuft; keine mehrfachen Zeitstempel im selben Überblick. Methodik/Abdeckung bei Bedarf in Details/Hilfe. Unbekannte Kennzahl neutral „–“, keine erfundene Null. Bei abgeschlossenen Ereignissen konkret erkannte fehlende Enddaten und historische Importlücken verständlich kennzeichnen. Reale Abruf-/Freshness-/Berechtigungsfehler, Sicherheitswarnungen und handlungsrelevante offene Angriffe nicht verstecken. Keine pauschale Entfernung wichtiger Warnungen. Ranked-Leistungsübersicht: „Angriff“ und „Verteidigung“, Dreierquote je Seite (Verteidigung = gegnerische Dreier gegen eigene Spieler, niedriger besser); Detailmethodik nicht in Hauptkachel. Gilt als dauerhafte Copy-Regel, gezielte Umsetzung #491, übrige appweite Prüfung im bestehenden #226/#46.

**Ranked-Auszeichnung:** Im UI „Bester Spieler“ mit tatsächlichem Wochenbeginn statt umgangssprachlich „Ehrenplatz“. Nur belegtes Endergebnis der höchsten nachweisbaren Liga auszeichnen; Datumsbezug bei verspäteten Endbelegen erhalten. Keine ungeprüfte Siegerbehauptung.

## Spielbegriffe (Nutzerentscheidungen 24.12.2026)

- **Hitrate** ist der einheitliche Begriff, nicht „3★-Quote“ oder „Dreierquote“: Anteil der 3-Sterne-Angriffe an den gemachten Angriffen. Welche Angriffe zählen (z. B. nur gleiches RH, Zeitraum), steht dabei.
- **Form** ist eine verfeinerte Hitrate (wie gut ist jemand gerade in Form), keine zweite, unabhängige Kennzahl.
- **2 Sterne sind 2 Sterne:** Zerstörungsprozente zählen bewusst nicht in die Form.
- Spielersprache verwenden (Triple, Dreier, Dip, RH, CW, CWL) und nicht umschreiben („wer trifft wie gut“). Bezeichnungen, die die App schon nutzt, gehen vor. „Verpasster Angriff“ statt „Fehlangriff“ im Fließtext, weil Letzteres nach einem misslungenen Angriff klingt.
- Vor neuen Nutzertexten prüfen, wie das Spiel (deutsche Supercell-Texte) und Spieler es nennen.

Stand: Die In-App-Hilfe nutzt „Hitrate“ (PR #504). Die übrigen LIVE-Beschriftungen heißen noch „3★-Quote“/„Dreierquote“; Umbenennung ist als Folgepunkt in #226 festgehalten.

## Einheitliche Begriffe

| Anwendungsfall | Kurztext im UI | Erläuterung |
| --- | --- | --- |
| Dreisterne aus belegten Angriffen | **Hitrate** | Reale Anzahl der 3★-Angriffe im gewählten Zeitraum; kein Prognosewert |
| Spielerform nach Beleglage | **Angriffsmenge & Hitrate** | Zuerst nach 15 / 6–14 / 1–5 / 0 passenden Angriffen gruppiert, dann innerhalb der Gruppe nach Hitrate |
| Spielerform ohne Gruppierung | **Hitrate (auch bei wenigen Angriffen)** | Auch ein einzelner Dreisterne-Angriff kann 100 % ergeben |
| Passende Formangriffe | **Angriffe auf gleiches RH** | Angreifer und Gegner mit derselben Rathausstufe; nicht automatisch Mirror oder gleich schwierige Basis |
| Frischer automatischer Abruf | **Kriegsdaten zuletzt erfolgreich geprüft** | Erfolg heißt nicht, dass der aktuelle Krieg bereits endgültig ausgewertet ist |
| Verspäteter Abruf | **Neue Kriegsdaten kommen möglicherweise verspätet** | Der bisherige Stand bleibt sichtbar, aber neue Angriffe könnten fehlen |
| Abgeschlossener Nachweis | **Verpasster Angriff** | Nur bei vollständig bestätigten Kriegs-/Aufstellungsdaten; sonst „offen“/„unbekannt“ |
| Rollen und Handlungen | **Clanführer / Vize / Beobachter; Prüfung, Vorschlag, Bestätigung** | App-Berechtigung und Ingame-Rang nicht vermischen; nie automatische Clash-Änderung behaupten |

## Clanverwaltung: Begriffe für Entscheidungen (v1.16.65)

- **Vorschlag offen:** Eine manuelle Prüfung steht an; daraus folgt keine Beförderung und keine automatische Ingame-Aktion.
- **Geprüft:** Ein Vorschlag wurde abgehakt. Neue entscheidende Nachweise können wieder eine Prüfung auslösen.
- **Ausgeblendet:** Nur dieser Vorschlag für diesen Spieler in diesem Cloud-Clan wird verborgen; mit „Wieder anzeigen“ rückgängig.
- **Clanzeit:** Nur durch regelmäßige vollständige Listen bestätigte Zeiträume, kein verlässlicher Beleg für den allerersten Ingame-Beitritt.
- **Clash-Rang vs. App-Besitzer:** Aktueller Rang aus Clash; Entscheidungen nur durch berechtigten Besitzer in der Web-App und keine Änderung am Spielkonto.

## Bestandsaufnahme und Priorisierung

| Oberfläche | Befund / nächster Schritt | Stand |
| --- | --- | --- |
| **Plan / normale CW / letzte CWL** | Wichtigsten Krieg zuerst, kompakter Saisonrückblick, 1./2. Angriff und neutrale Nicht-Nachweis-Texte | v1.16.61–.62 in Produktion; später allgemeine Feinprüfung |
| **Statistik → Überblick / Spielerform** | Formsortierung und Health-Status waren zu technisch; Haupttexte kurz, methodische Details bereits in Hilfe/Disclosure | v1.16.64 als erstes Teilpaket #226 |
| **Clanverwaltung** | Aktionen „Als geprüft markieren“ / „Vorschlag ausblenden“, aussagekräftige Kriterien und verständlicher Status; Datenlücken in bestehender Hilfe und ausklappbar | **v1.16.65 Teilpaket**; weitere Regeltexte später prüfen |
| **Einsätze / Mitglieder** | „Tagesregeln anzeigen/schließen“, klare Ziele (Plan vs. feste Vorgabe), offene Einsätze und 8★-Sortierung; ausstehend bleibt der umfangreiche weitere Gesamt-UX-Audit | **v1.16.67 erstes Copy-Paket**; spätere Detailprüfung offen |
| **Statistik → Vergleiche / Verlauf / Kriege** | Kalenderwoche erklärt, Kennzahl pro Angriff präzisiert; keine berechnete 0 bei fehlenden Kriegen/Angriffen; Sternsumme aus erfassten Angriffen, kein finales Kriegsergebnis | **v1.16.68 Copy-Paket**; größere UX-Prüfung offen |
| **Mehr / Einstellungen / CWL-Archiv / Konto** | Klarere Einstiege, App-Rechte, Lesemodus-Hinweis, Gruppenarchiv vs. Planarchiv und lokales JSON vs. gemeinsame Plan-Sicherung | **v1.16.69 Copy-Paket**; weiterführendes UX-Review offen |

Die Bestandserfassung basiert auf sichtbaren Titeln, Feldbeschriftungen, Statusmeldungen und Erklärungen im Quelltext; sie ist **keine** abgeschlossene Nutzer-UAT. In jedem Teilpaket die bestehende **Hilfe-Seite aktualisieren**, keine Berechnung/Cloud-Daten/Clash-Aufstellung ändern und die reale Geräteabnahme #213 offen lassen.

## Einsätze nach beendeter CWL (v1.16.70, erste Etappe #187)

- **Keine scheinbar laufende Liga:** Bei verifiziertem Postseason-/Übergangsstatus oder bestätigter CWL-Pause zeigt der Einsätze-Tab die ruhige Meldung „Aktuell keine CWL-Einsätze“ und „CWL-Archiv ansehen“. Die Filter, alten Spielerbalken und 8★-Ziele sind dann nicht interaktiv sichtbar.
- **Nicht nach Datum schätzen:** Die Oberfläche richtet sich nach derselben CWL-Lifecycle-Darstellung wie der Plan. Monat, fehlende Online-Verbindung und ein temporär unvollständiger Clash-Abruf alleine belegen weder Ende noch neue Saison.
- **Neue Planung:** Sobald die bestehende Saisonlogik wieder einen tatsächlich neuen Plan anzeigt – bereits vor dem ersten Kriegstag – werden die aktuellen Einsätze regulär sichtbar. Der Archivlink ist auch für Beobachter lesbar.
- **Alte Ergebnisse:** Bestehende Gruppenergebnisse und Plan-Archive sind weiter verfügbar; keine historischen Sterne/Ziele aus aktuellen Spielerstatistiken nachberechnen. Die vollständige historische Einsatzmatrix und gemeinsamer Freigabe-Lifecycle sind weiterhin offene Folgearbeiten #187/#37/#227.
- **Berechnungs- und Datensicherheit:** Nur Anzeige-/Navigationsebene geändert. Keine neuen Datenfelder, kein Solver-/Statistik-/RLS-/Backend-Eingriff; Offline-PWA separat.

## Einsätze & Mitglieder (v1.16.67)

- **Klarer Soll-Ist-Vergleich:** „Im Plan: 3/4 Einsätze“ ist eine aus dem aktuellen Plan abgeleitete Anzahl, „Ziel: 3/4 Einsätze“ eine ausdrücklich festgelegte Vorgabe. Beide bleiben offen, solange nur drei Angriffe belegt sind. Geplante Einsätze zählen nicht automatisch als ausgeführt.
- **Verfügbarkeit ≠ Einsatzziel:** „6 von 7 Tagen verfügbar“ sagt, an wie vielen Tagen kein RAUS gilt – nicht, wie oft jemand tatsächlich eingeplant ist oder angreifen muss.
- **Filter:** Gewünschte kurze Chips („Ziel offen“, „Ziel erreicht“, „8 Sterne offen/erreicht“), aber ausgeschriebene Sortieroptionen („Offene Einsätze“, „Ausgeführte Angriffe“). Keine Weiterentwicklung der Filterberechnung im Copy-Paket.
- **Sicherheit bei Datenlücken:** Weder fehlende Clash-Angriffe noch ein abgeschlossener Krieg werden als bestätigter ausgeführter oder verpasster Angriff ausgegeben. Aktuelle CWL-Angriffe und letzte sieben gespeicherte CW-/CWL-Angriffe nicht vermischen.
- **Hilfeseite:** Keine namentlichen echten Spieler als Beispiele, möglichst kurze allgemeine Fälle wie 3/4 oder 1/5; bestehende Details erklären bei Bedarf mehr.
- **Spätere UX-Aufgaben:** Visuelle Datenmenge in Mitgliedern, Hitrate im laufenden CWL-Block und weitere Bedienungsfragen separat gegen #226/#213 beurteilen; nicht durch das Textpaket als erledigt markieren.

## Statistik: Vergleiche / Verlauf & Kriege (v1.16.68)

- **Zeitachse verständlich:** „KW 12/26“ bedeutet Kalenderwoche 12 im Jahr 2026. Unter Verlaufsdiagrammen ist dies sichtbar erklärt; Tagesdaten bleiben TT.MM.JJJJ und Monatsnamen deutsch. Das beeinflusst keine zeitliche Gruppierung.
- **Datenlücke ≠ 0 %:** Wurde noch kein abgeschlossener Krieg für die Filterauswahl gefunden, erscheint eine kurze Anleitung zum Wechsel von Kriegsart oder Zeitraum. Gibt es ausgewählte Kriege, aber keinerlei dokumentierte Angriffe, steht ausdrücklich „noch keine Angriffe erfasst“ – kein erfundener Prozentwert.
- **Datenbasis:** Vergleiche und Verlauf haben separate Auswahl von der Spielerstatistik. Jede 3★-Quote und Ø Sterne zeigt dokumentierte Angriffe, bei wenigen Angriffen nur eingeschränkt aussagekräftig.
- **Sterne in der Kriegsliste:** Summe aus den vorhandenen Einzelangriffen, nicht automatisch das offizielle Kriegsresultat. Bei fehlenden Einzelangriffen: unbekannt, nicht 0★.
- **Leere/gefiltete Liste:** „Noch keine Kriege gespeichert“ nur bei leerer Datenbank; bei vorhandenen Kriegen ohne Treffer: Filter bzw. Zeitraum ändern. Kein Eingriff in Collector, Statistikformeln, Kriegsdaten.
- **Weitere Prüfung offen:** Mobile-Owner-/Viewer-UAT und ein gesamtheitlicher Layout-/Informationsumfang-Review bleiben #213/#226.

## Mehr / CWL-Archiv / Clan & Konto (v1.16.69)

- **Mehr:** Kein Entwicklerstatus wie „in Vorbereitung“ für Funktionen, die bereits eine lesende Oberfläche haben. Kurze Beschreibungen statt internem Fachjargon.
- **Zwei Archivquellen:** „Gruppenergebnisse aus Clash“ sind Gruppentabelle, Runde und gespeicherte Datenstände; „Archivierte CWL-Pläne“ sind früher gespeicherte eigene Aufstellungen und Einsatzverteilungen. Eine leere Quelle bedeutet nicht, dass die andere leer ist.
- **Aufbewahrung / Löschen:** Das Löschen eines archivierten CWL-Plans ist keine Änderung des aktuellen Plans. Rücknahme erfordert eine geeignete eigene zuvor erstellte JSON-Sicherung, nicht automatisch einen gemeinsamen Plan-Sicherungspunkt. Keine pauschale Behauptung, alle Daten würden im Cloud-Backup enthalten sein.
- **Rollen:** Beobachter dürfen nachsehen, nicht planen; Vizes haben begrenzte Schreibrechte je nach Freigabe; Besitzer können Cloud-Planstände wiederherstellen. App-Rollen ändern keine Clash-Ränge. Lesemodus-Hinweis in CWL-Regeln ist eine Textanzeige und ersetzt nicht die bestehenden Zugriffskontrollen.
- **Sicherungsarten:** „Backup & Import“ exportiert/importiert eine Datei; die gemeinsamen Plan-Sicherungspunkte sind getrennt, enthalten keine Angriffsstatistik/Benutzerkonten/Rollen und ersetzen keinen umfassenden App-Export.
- **Offen:** Echte Rechte- und Gerätetests #213 sowie umfassende Rollen-/Sicherungs-UX und Off-Season-Archivdarstellung; bloßes Textpaket nicht als Vollabschluss ausgeben.

## Öffentlicher Update-Verlauf (v1.16.66)

- Unter **Mehr → Update-Verlauf** wird jede dokumentierte Version knapp und aus Nutzersicht dargestellt, nach echtem Veröffentlichungsdatum der Cloud-Releases. Frühere Prototypen ohne gesichertes Einzeldatum sind ausdrücklich separat eingeordnet.
- **Keine** internen Ticketnummern, GitHub-Bezeichnungen, Datenbanktabellen, Funktionsnamen oder unverständliche Abkürzungen im öffentlichen Verlauf. Eine Änderung = ein kurzer sprechender Titel, größere Neuerungen mit einem zusätzlichen verständlichen Satz.
- **Pflicht pro künftigem Cloud-Release:** `cloud-release-history.mjs` um genau einen datierten Eintrag ergänzen, keine Entwürfe als veröffentlicht darstellen, Versionsabgleich automatisiert testen. Den neuesten Hinweis in **Design & Aktualisierung** weiterhin separat pflegen und die Hilfe mitprüfen.
- Gruppen und Suchfilter müssen auf Smartphones lesbar, per Tastatur bedienbar und ohne Flackern/Startzeit-Verlängerung aufrufbar sein.

## Freigabe zwischen CWLs (v1.16.71)

- „Derzeit keine CWL-Planung“ statt altem Freigabe-Button bei **bestätigter** CWL-Pause oder beendetem Saisonzyklus.
- Neue bestätigte Vorbereitung (auch vor Tag 1) erlaubt wieder die Freigabe des **neuen** Plans, ohne historische Freigaben oder Vize-Vorschläge umzuhängen.
- Fehlende oder veraltete Clash-Daten gelten nicht als sicherer Abschluss; keine stillen Plan- oder Archivänderungen.
- Diese UI- und Client-Prüfung ersetzt **keinen** serverseitigen Guard gegen alte Freigabe-RPCs; #227/#213 bleiben offen.

## Pflichtcheck für neue PRs

- [ ] **Titel:** Bedeutung ohne Entwicklerkontext?
- [ ] **Status:** korrekt, auch bei fehlenden/veralteten Daten?
- [ ] **Button:** beschreibt konkrete Nutzerhandlung?
- [ ] **Leer-/Fehlerfall:** keine erfundenen 0, kein Schuldvorwurf?
- [ ] **Hilfe / Info:** Methodik korrekt, vorhandene Hilfe aktualisiert?
- [ ] **Mobile & A11y:** 320/390/430 px, Gold/Dunkel/Hell, Tastatur/Fokus, Beobachter; keine zusätzliche Kartenebene?

## Clanverwaltung: Aufgabenorientierte Übersicht (v1.25.0, 16.11.2026)

Zuerst nur **offene, tatsächlich aus belegten Rang-/Leistungs-/Treue-Regeln entstandene Hinweise**. Der zusätzliche Filter „Gesamte Liste“ zeigt die Fälle ohne offenen Vorschlag und insbesondere Datenlücken, nicht fiktive Degradierungs-/Kick-Kandidaten. Standardzeile: Name, bestätigter Clash-Rang, kurzer Status und 1–2 belegte Gründe; alle Details und Review-Aktionen ausschließlich hinter klar beschriftetem Disclosure. Kein Durchgriff auf den CWL-Plan oder tatsächliche Clash-Ränge. Geöffnete Details und Filter innerhalb eines Clans bei Refresh behalten; bei Tenant-Wechsel zurücksetzen. Owner-only, keine neue fachliche Regelberechnung. Diese Etappe erfüllt **nicht** die vollständige, weiterhin offene Clanverwaltung-Logik aus #183.
