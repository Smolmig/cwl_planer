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
