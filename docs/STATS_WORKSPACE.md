> **PATCH v1.71.1:** Bei der Statistikform gilt eine persönliche Slotbilanz als bestätigt, wenn dokumentierte Angriffe und explizit belegte Ausfälle zusammen genau das individuelle CW-/CWL-Limit ergeben – auch ohne vollständiges Clanroster. Keine unbekannten Ausfälle ableiten. Ungeklärte persönliche Slots bleiben ohne Rang. Dieser opt-in Pfad gilt für die Statistik inklusive Formkurven und Trends; andere Aufrufer des Formkerns bleiben unverändert.

# Statistik 2.0 · Paket 3 · v1.71.0

## Architektur und Nutzung

- Die sechs Bereiche teilen sich Kopfzeile und Breite bis 1440 px. Die früheren Spieler-, Form-, Vergleichs- und Verlaufstabellen sind entfernt. Der Überblick enthält den direkten Import für Owner und Editor sowie eine aufklappbare Anleitung mit Abdeckung und Quellenabgleich. Im gemeinsamen Profil liegen der gezielte RH-Abruf und der getrennte Abruf weiterer berechtigter Clans. Daten aus diesem Abruf gehen nicht in die Clan-Statistik ein.
- cwl-stats.mjs liest weiterhin mandantengebunden, paginiert und gleicht API und ClashPerk vor der Übergabe ab. Die Übersicht lädt nur ausgewählte Felder des Berichts. Gruppenarchive werden aus der bestehenden Abfrage des ausgewählten Clans weitergereicht. Mitgliederwerte, Solver und Grind haben keine neuen Berechnungswege.
- cwl-stats-workspace.mjs verwaltet createEvidence, statsUI, Bereichszustand und den gemeinsamen Dialog. Wechsel der Kriegslisten oder der Mitgliederdaten sowie fünf Minuten Zeitfortschritt beim Rendern erneuern den Index. Pro Instanz höchstens 24 Auswahlen und 80 Kurven. Tabwechsel nutzen die vorhandenen Daten. Der Wiedereinstieg nutzt eine frische Historie für 60 Sekunden, die Ranked-Übersicht für fünf Minuten. Keine privaten Daten im Browser-Verlauf oder persistenten Cache. Ein Clanwechsel verwirft den Dialogstapel und offene Leseergebnisse.
- Profil und Bericht lassen sich über die Kopfzeile mit der Maus verschieben. Escape oder Zurück führt zur vorigen Ebene. X schließt den Stapel. Filter und Seite bleiben im jeweiligen Bereich. Listen zeigen 6, 8 oder 10 Zeilen, die Spielersuche im Duell jeweils fünf.
- Die Form nutzt computePlayerFormWindows mit identischen Gewichten, Wilson z = 1,28, 65 % Leistung gegen gleiches RH und 35 % Zuverlässigkeit. Reguläre Ränge setzen eine bestätigte Zuverlässigkeit und 6/12/20 relevante Angriffe in 30/90/180 Tagen voraus. Gute Basis ab 15/30/50. Historische RH bleiben maßgeblich. Eine Kurve enthält 31 Stichtage im Abstand 1/3/6 Tage. Fehlende Werte unterbrechen die Linie. Die Berechnung verwendet die individuellen Angriffe, verpassten Angriffe und Aufstellungsbelege desselben Spielers. Paritätstest gegen das vollständige Clanmodell inklusive RH-Wechsel.
- cwl-stats-analysis.mjs berechnet die Vergleiche aus derselben Auswahl. Das Spielerduell startet mit gleichwertigen Angriffen. Die RH-Matrix nutzt nur historische Paare. Verpasste Angriffe hängen vom Einsatz ab. Das Ranked-Duell gruppiert die jeweils neuesten verfügbaren Meldungen nach Modus, Turnierstart und gemeldeten Limits. Unbekannte Limits bleiben offen. Kampflogs lädt weiterhin nur die Ranked-Detailansicht. Zeiträume sind direkt benachbart, die gemeinsame Grenze zählt zum neueren Fenster. Die relative Achse hat 30 gleich lange Abschnitte. Der Kalenderverlauf nutzt computeStatsTimeline mit UTC-Gruppierung und Einzelangriffen. Gestrichelte Linien markieren Lücken, keine zusätzlichen Messpunkte.
- cwl-stats-archive.mjs verknüpft CWL-Tage über die tatsächliche Kriegs-ID mit summarizeCwlGroup. Ohne Zuordnung werden beobachtete Durchgänge zeitlich gruppiert. Nur tatsächlich vorhandene Tage sind navigierbar. Ein fehlendes Einzelprotokoll verhindert keine belegte Gruppenwertung. Einzelberichte werden nach Clan, Krieg und Datenstand geprüft. Eigene Angriffe stammen aus dem abgeglichenen Log. Die globale Reihenfolge wird ausschließlich über orders ergänzt. Angriffe ohne belegte Reihenfolge erscheinen am Ende. Gegenangriffe kommen aus defenses. Kartenpositionen sind keine Ziele. Fehlende Ergebnisse bleiben offen.
- Kein verlässlicher Siegesserienwert im verwendeten Datenvertrag, keine erfundenen Ligabezeichnungen, Spielupdate-Termine oder besten Angriffe. Keine manuelle Fenstergrößenänderung. Die bisherigen Rollen und RLS bleiben bestehen.

## Abnahme und Rücknahme

Die bisherigen Tests der entfernten Ansichten sind in stats-integration, stats-analysis, stats-workspace und stats-workspace-browser gebündelt. Die echten Browser prüfen unter anderem Wechsel der Seiten, Infotipp, Dialogposition, Auswahl, Matrix, Diagramme, Archiv und Rückweg. Mit CWL_UX_SCREENSHOTS=ux-screenshots node --test tests/stats-workspace-browser.test.cjs entstehen synthetische Ansichten. CWL_TEST_BROWSER=webkit wählt WebKit. Die SQL-Fixture live-progress.sql leitet die lokalen Datumsspalten wie der bestehende Constraint aus den Zeitstempeln in Europe/Vienna ab, auch wenn der Runner noch den vorigen UTC-Tag hat.

Zurücknahme durch Revert des App-PR und erneute Pages-Auslieferung. Keine DB- oder Collector-Rücknahme für v1.71.0. Vor dem Schließen von #468 die persönliche UAT mit beiden Clans, echte historische Teildaten, Betrachterrolle, mobile Geräte und nächste echte CWL prüfen. Die Feldprüfungen für den Raid-Endstand am 14.12., den Übergang von laufendem CW auf Abschluss und die Clanspiele bleiben separat.

## Historischer Stand von Paket 2

Die folgenden Angaben dokumentieren v1.70.0. Für die aktuelle Oberfläche und die Rücknahme von v1.71.0 gilt der Abschnitt oben.

# Statistik 2.0 · Paket 2 · v1.70.0

## Datenvertrag und Erweiterung

- `cwl-stats.mjs` bleibt für Autorisierung, drei parallele paginierte Leseströme, Abgleich, Import, Mitgliederwerte und Lebenszyklus zuständig. `mountStatistics` erhält die bereits abgeglichenen Listen erst im aktiven Statistikbereich. Keine Tabelle mit fremden Spielerprofilen öffnen. Weder Solver noch Mitgliederform als Ersatz für Statistikform verwenden.
- `cwl-stats-workspace.mjs` exportiert `createEvidence({wars, attacks, missedEvents, memberTags, memberProfiles, now})`. Eine Instanz pro aktiver Clansicht. Die Listen aus dem Abgleich als unveränderlich behandeln und beim Refresh ersetzen. Wechsel von Clan, Kriegslisten oder Mitgliederidentität sowie eine Minute Zeitfortschritt beim nächsten Render invalidieren die Auswertung. Der Cache hält maximal 24 Auswahlen. Keine private Persistenz. Der Wechsel zurück zur Statistik nutzt einen erfolgreichen Abruf für bis zu 60 Sekunden. Manuelle Aktualisierung bleibt möglich.
- `performance({type, period, limit, match})` gibt Zeilen, Kriege und individuelle Angriffe aus. type ist all, normal oder cwl. period akzeptiert Tage, all, last oder eine ID aus `runs`. last schneidet die ausgewählte gemeinsame chronologische Liste ab. Die IDs basieren auf `groupCwlRuns`, bei fehlender Gruppenkennung auf beobachteten Kriegstagen. Monatsnamen sind keine Schlüssel. match ist leer, same, up, down oder plus. `computeWarStats.attackFilter` beeinflusst nur Leistungswerte. Der vollständige Einsatznachweis bleibt Grundlage der verpassten Angriffe. Ein fehlender Zerstörungswert verändert den Nenner für Zerstörung, niemals die Sterne.
- `forms(days,type,offset)` und `ranking(days,type)` nutzen `computePlayerFormWindows` ohne Filter auf das damalige aktuelle RH. Die Zeilen enthalten rhBasis, qualified und delta. Der unmittelbare Vorzeitraum endet eine Millisekunde vor der inklusiven Untergrenze. Trendpunkte benötigen ausreichende bestätigte Werte. Der Formwert bleibt 65 % konservative Leistung (Wilson z=1,28) plus 35 % Zuverlässigkeit. Der Planungsalgorithmus bleibt separat.
- `statsUI` bündelt Kennzahlen, Auswahl, Zeitraum, Diagramme, Hinweise und Formatierung. `paginate`, `sortRows` und `highlights` sind rein. Die Fokusauswahl rotiert pro Wiener Kalendertag nach Kategorie und bei Gleichstand nach Tag, ohne künstliche Rangfolge. Tabellen legen Suche, Mitgliedschaft, RH und Sortierung über die gecachten Werte. Erweiterte Bestandsansichten bleiben unter den Listen verfügbar, insbesondere der gezielte RH-Abruf und berechtigte verknüpfte Historien.
- `workspace.open(tag, tab)` öffnet das gemeinsame Dialogprofil. tab ist overview, players, form oder ranked. Bestehende Duell- und Lognamen verwenden data-stat-profile. Neue Bereiche können denselben Einstieg nutzen. Die Quellliste bleibt montiert. Der Browser-Verlauf erhält nur eine Markierung ohne Spieler- oder Clan-ID. Ranked teilt die jeweils neueste Übersicht für fünf Minuten. Kampflog und Verlauf werden erst im bestehenden Ranked-Modul geöffnet. Keine gemeinsame Rangliste über inkompatible Modi.
- Paket 3 ersetzt die Vergleichs- und Archivansichten. Für die Saisonzuordnung Kriegstags-IDs mit dem Gruppenarchiv verbinden. Das report-Feld nur beim Öffnen eines autorisierten Einzelkriegs lesen. Die gegenüberliegenden RH, die tatsächlichen Aufstellungen und fehlende Daten getrennt behandeln. Keine historischen Berichte aus bloßen Spielerprofilen rekonstruieren.

## Stichproben am 12. Dezember 2026

Aggregierte Vorprüfung der gespeicherten abgeschlossenen Kriege je Profil, aktuelle Tags ohne former/kept, mindestens ein gleichwertiger Angriff als Aktivitätsbeleg. Kein Import. Die Zahlen messen die Angriffsmenge vor zusätzlicher Prüfung der Zuverlässigkeit und des Quellenabgleichs. Die Profile wurden nicht zusammengeführt.

| Profil | 30 Tage aktiv / ≥6 / ≥15 | 90 Tage aktiv / ≥12 / ≥30 | 180 Tage aktiv / ≥20 / ≥50 |
| --- | --- | --- | --- |
| United Fighters | 25 / 17 / 8 | 32 / 22 / 18 | 35 / 23 / 15 |
| UF 2 | 13 / 1 / 0 | 15 / 4 / 0 | 19 / 1 / 0 |
| UF2 | 10 / 1 / 0 | 16 / 1 / 0 | 16 / 0 / 0 |

Die vorgeschlagenen Grenzen sind für das Hauptprofil praktikabel. Bei den dünner erfassten Profilen würde ein harter Ausschluss fast alle Spieler ausblenden. Deshalb bleiben kleine Stichproben direkt sichtbar, mit eigener Kennzeichnung ohne Rang. Unbekannte Zuverlässigkeit erzeugt keinen Ersatzwert. Nach Erweiterung der Historie erneut prüfen.

## Messung und Abnahme

Node 24.24, synthetisch 200 abgeschlossene Kriege, 30 Spieler, 10.500 Angriffe. Je Zyklus 30-Tage-Gesamt, CW, CWL und Form mit Vorperiode. Drei Aufwärmrunden und 30 Messungen. Neue Instanz inklusive Index und Auswertung Median 16,25 ms, P95 30,09 ms. Identische vier Zugriffe auf bereits berechnete Ergebnisse Median 0,0010 ms, P95 0,0022 ms (Mittel aus je 100 Zugriffen). Reine Modellmessung ohne DOM, Netzwerk oder ältere Zusatzansichten. Kein Vergleich der produktiven Ladezeit mit v1.69.0.

`CWL_UX_SCREENSHOTS=ux-screenshots node --test tests/stats-workspace-browser.test.cjs` erzeugt synthetische Ansichten in Chromium. Mit CWL_TEST_BROWSER=webkit in der Browser-UAT wiederholen. Prüfen lassen sich jetzt Profile, Filter, Scrollposition, Rückkehr, bestehende Ranked-Logs und Raid-Entwürfe. Abnahme auf physischen Geräten und laufende Spielereignisse bleiben gesondert.

## Grind und Rücknahme

Die Prognose verwendet Freitag 07:00 UTC bis Montag 07:00 UTC und Wiener Eingabezeiten. Eventstart < Raid-Ende < Eventende. Ab Sonntag muss der Owner bestätigen, falls Grundziel oder Bonus das erste Wochenende benötigen. Die Bestätigung gilt nur für die aktuelle Anfrage. Die vorhandene serverseitige Policy-Prüfung prüft weiterhin Pflicht- und Wahlziele. Der neue Trigger prüft Grund- und Bonuswert unabhängig vom Aufrufer. Bestehende Auslosungen werden nicht geändert. Für bestehende Kampagnen ohne exakte Zeiten bleibt der alte Pfad erhalten. Die realen Endzeiten aus der API bleiben für die tatsächliche Wertung entscheidend.

Bei Rücknahme zuerst neue Raid-Entwürfe pausieren. App-Commit zurücknehmen, Default von raid_by_end auf false setzen, Trigger check_raid_target und die gleichnamige private Funktion entfernen, private.cwl_activity_manage_timed aus 20261210151543 wiederherstellen. Keine vorhandenen Kampagnen umwerten. Vorher sichern und Rücknahme isoliert prüfen.
