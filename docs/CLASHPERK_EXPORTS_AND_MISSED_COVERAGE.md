# ClashPerk-Exporte: Welche helfen unseren CWL-Statistiken?

> **Aktueller Scope 15.12.2026:** Die maßgebliche Importerweiterung einschließlich Exporttypen und Sicherheits-/Abnahmegates steht in [#269](https://github.com/Smolmig/cwl_planer/issues/269), historische Gegner-/Endergebnisse in [#468](https://github.com/Smolmig/cwl_planer/issues/468), spätere Aktivitätsdarstellung in [#96](https://github.com/Smolmig/cwl_planer/issues/96). Die folgenden älteren Quellenprüfungen bleiben Nachweise; sie sind keine abschließende Liste aller relevanten Exporte. Neue Schemas zuerst an Originaldateien verifizieren.

<a id="originalinventur-15122026--acht-relevante-exporttypen"></a>

## Originalinventur 15.12.2026 – neun relevante Exporttypen

Privat bereitgestelltes ZIP mit 17 XLSX, 38 Tabellenblättern einschließlich Header-only-Blätter, ergänzt um zwei separate Capital-Raids-Originale (Limit 52 und Limit 1) (insgesamt 19 XLSX/40 Blätter). Keine Originaldateien, Tags/Namen/Discord-IDs oder personenbezogene Einzelzeilen im Repo. Analyse der tatsächlichen XLSX-Zellen, keine Produktionsabfrage oder Speicherung. Die frühere 100-CW-Messung unten/#468 ist ein älterer Export, nicht zusätzlich zu den neuen Zeilen zu addieren.

| Quelle | Geprüfte Struktur und Umfang | Semantik / Grenze |
| --- | --- | --- |
| Attack Log Regular (Limit 100) | 5.112 Zeilen, 100 War IDs, 2.676 eigene/2.436 gegnerische, kein doppelter War-ID/Attack-Order-Schlüssel; beide Seiten 100/100, Reihenfolge und New-Stars/best-target-Summen 100/100, Tag-Teilnehmerzahl 98/100 beidseitig passend | War Start Time als Quellfeld, nicht blind Endzeit; neuer Export enthält auch sehr junge/zeitlich unklare Kriege, bestehende 3-Tage-/Abschluss-Gates bewahren. |
| Attack Log CWL (Limit 100) | 3.129 Rohzeilen, 100 War IDs (disjunkt zu Regular), 208 wiederholte Angriffsschlüssel in 7 Kriegen; gleiche Kernfakten, jeweils leere vs. Champion League III Liga-Metadaten beider Seiten. Nach Dedupe 2.921, davon 1.485 eigene/1.436 gegnerische; Reihenfolge und New-Stars/best-target-Summen 100/100, beidseitige Tag-Teilnehmerzahl 100/100, beide Seiten mit AG 99/100. | Ergänzbare Sparse-Metadaten von echten Konflikten unterscheiden, nicht 208 weitere Angriffe erzeugen; keine pauschale Finalisierung. Friendly-Log nur Header, keine freundschaftlichen Kriege erzeugen. |
| Missed | 5 Varianten (Regular/CWL getrennt, kombiniert, seit Juli 2025, Limit 100). Primärblatt 587 Zeilen → 296 eindeutige War-ID/Tag/War-Type-Belege, keine Zählkonflikte, Summe 378 Misses, 139 War IDs; 89 in neuen Attack-Logs, 50 außerhalb. Pivot-Blätter keine neuen Ereignisse. | Positive Belege deduplizieren; fehlender Eintrag ≠ 0, ohne belegte Zuordnung kein neuer fiktiver Krieg. Älteste belegte Zeile Juli 2025, nicht vollständige Erfassungsdauer. |
| War Stats | 2 Dateien Juni–Dezember laut Nutzer-/Dateikontext, 53 Regular bzw. 54 kombiniert Spielerzeilen; 1.451 bzw. 2.183 Attack-Summen, 780 bzw. 1.491 Defense-Summen. Header Wars Participated, Number of Attacks, Total/Avg Stars/True Stars/Dest, 0–3 Stars, Missed, Defense, Positions-/TH-Abstände. | **Spieleraggregate**, keine War-ID-/Endresultatliste. Perioden/Modus nicht sicher aus Blatt/Dateiname allein, Scope bestätigen; keine Einzelangriffe generieren und überlappende Aggregate nicht addieren. |
| CWL Stats November | 10 Blätter: 19 Spieleraggregate, Ranking 8 Clans, Rounds 7, Round 1–7 je 15 eigene Spielerzeilen (Attacker/Defender Tags, Stern-/Zerstörungs-/Positions-/TH- und Defense-Felder). | Explizite beidseitige Rundenresultate, Ranking inkl. Bonus; Gegnerdetails separat aus Attack Log. Alle 7 Runden anhand Gegner-Tag + vollständiger eigener Angriffs-Fingerprints jeweils exakt einem CWL-Log-War zugeordnet, Quellzeitstempel 04.–10.11.2026; Angriffszahlen, Sterne und Zerstörung beider Seiten 7/7 exakt gleich. 105/100 AG, 297/256 Rundensummen, 6 Siege/1 Niederlage; Rang 1/357 Tabellensterne = 297 + 60 Siegbonus. Gleiche Quelle, kein unabhängiger offizieller API-Endbeleg. Saison/Runde/Clan/Gegner mit bestehendem WarTag/CP-Alias sicher zuordnen, Juni-Doppeldurchgänge schützen. |
| Season Stats | 2 Blätter mit expliziten Zeiträumen 26.01.–23.02.2026 (51 Tags) und 02.11.–30.11.2026 (60 Tags), include Past Members. Felder Total Donated/Received/Attacks, Versus Attacks, Trophies Gained/Season-End, War-/CWL-Stars Gained, Gold/Elixir/Dark Elixir Looted, Clan Games, Capital Gold Looted/Contributed, Activity Score; Current Clan, TH; private Discord/Username/ID-Spalten. | Zeitraumaggregate, kein Tagesereignis, Current Clan nicht historische Clanbindung. November Export-Summen 144.017 Spenden, 144.277 erhalten, 181.500 Clan Games, 3.135.070 Capital Loot; keine vollständige Clanbilanz behaupten. Total Attacks auffällig: 7/60 nichtnull/128 gesamt bzw. 8/51/118; Bedeutung/Abdeckung nicht bestätigt, nicht als MP-Siege oder vollständige AG labeln. Fremder Activity Score kein Planer-Score. Discord/Username/ID bewusst ignorieren. |
| Members | 3 Blätter All Members, Units, Equipment, jeweils 44 Tags. Rollen/TH/Trophäen/League/War Preference/Rushed %, Lab/Hero Upgrades, Helden/Pets/Truppen/Zauber/Belagerung/Ausrüstung, benannte Achievements. Units/Equipment überlappen. | Beobachtungs-/Exportmomentaufnahme, kumulative Achievements nicht als Saisonwerte, keine rückwirkenden Upgrade-Ereignisse oder automatischen Roster-/Rechteänderungen. Flexible Einheiten-Namen/Level, Dedupe, externe Rushed-%-Semantik nicht mit eigener Bewertung vermischen; private Discord-Felder ausschließen. |
| Clan Capital Stats | 10 Wochenenden 09.10.–11.12.2026, League, Total/Avg Loot, Total Attacks, Raids Completed, Offensive/Defensive Reward, Trophy Gained, Remark. | Clan-/Wochenendaggregat, keine individuellen Angriffe/Limits, nicht in Grind-Qualifikation umdeuten. Abschlussbezug/Quelle prüfen. |
| Capital Raids (Limit 52) | Ein Blatt mit Clan-Tag im Blattnamen und 106 eindeutigen Spielertags; Name, Tag, Total Loot, Attack Limit, Bonus Attack Limit, Attacks Used, Attacks Missed, Participation, Weekends (52 in allen Zeilen). In 106/106 Zeilen gilt Attack Limit + Bonus Attack Limit = Attacks Used + Attacks Missed. Export-Summen: 36.814.126 Loot, 8.776 genutzte / 295 verpasste Angriffe. | Spielerbezogene Mehrwochenaggregate, keine einzelnen Raid-/Wochenenddaten, keine exakten Start-/Enddaten im Blatt. Nicht als aktuelle Mitgliederliste oder individuelle Wochenendbelege verwenden; keine Überschneidungen mit anderen Aggregaten addieren, keine Grind-/Eventwertung. Zeitraum/Exportzeitpunkt und Provenienz vor Speicherung klären. |
| Capital Raids (Limit 1) | Gleiches Schema und Clan-Tag wie Limit 52; 33 eindeutige Spielertags, jeweils 5 reguläre + 1 Bonusangriff, 6 genutzt, 0 verpasst, Participation=1, Weekends=1. Summen 198 genutzte, 0 verpasste AG, 876.829 Loot. Beide Summen stimmen exakt mit dem datierten Clan Capital Stats-Wochenende 11.12.2026 überein; kein anderes der zehn Wochenenden passt. | Belegbare Zuordnung auf Spieler-Wochenendebene durch eindeutigen Clan-/Summen-/Quellenabgleich bei Limit 1; Datum im Spielerblatt selbst fehlt. Im Import eindeutige Zuordnung und Abschluss prüfen, sonst explizite Datumsbestätigung oder keine datierte Speicherung. Kein einzelner Raid-/Angriffsverlauf. Limit 52 und Limit 1 überlappen; niemals addieren. Keine fehlenden Spieler automatisch als inaktiv/missed interpretieren, keine rückwirkende Grind-Wertung. |
| Last Played Wars | 2 Blätter je 44 Spieler, Name/Tag/Clan, Total Wars, Last War Date, Duration. Variante mit gewünschter Saison Aug 2025 enthält tatsächlich Last War Dates Okt–Dez 2026; andere Juni–Dez 2026. | Teilnahmeaggregat/letzte Beobachtung; kein Einzelkriegsroster, keine Misses oder sichere historische Periodenzuordnung. Bei Zeitraumwiderspruch nur nach klar bestätigtem Scope speichern. |

Gesamt Attack-Logs: 8.241 Rohzeilen, 3.975 rohe Gegnerzeilen; **8.033 eindeutige War-ID/Attack-Order-Schlüssel, 4.161 eigene + 3.872 gegnerische** nach Dedupe. 200 unterschiedliche War IDs; Anzahl sicher importierbarer/abschließbarer Kriege erst im Vorschau-/Bestandsabgleich. Capital-raids als separates Original geprüft; rosters/clans optional, users bewusst ausgeschlossen. Keine neuen Schemas erraten. Dauerhafte Umsetzung/Sicherheitsgates in #269, Ergebnissemantik #468, neue Statistikoberfläche #96. 

**Stand: 05.11.2026 · Datenprüfung read-only · keine Nutzer-/Spielerdaten aktualisiert.**

## 1. Der bereits importierte Datenbestand

Die frühere von United Fighters bereitgestellte Datei `United_Fighters_Statistik_50_Kriege_mit_CWL_Missed.json` wurde wiedergefunden. Sie enthält 50 Kriege (29 reguläre, 21 CWL), 1.139 individuelle Angriffe und 44 nachgewiesene Missed-Zeilen: **57 reguläre** plus **2 CWL** verpasste Angriffe. Die Daten wurden bereits in das clan-geschützte Statistikformat importiert; zusätzlich sind inzwischen zwei abgeschlossene API-Kriege (48 Angriffe) erfasst. Die gesamte aktive DB hat daher **52 Kriege, 1.187 Angriffe und 59 explizite Misses**.

Vom 05.11.2026 verifizierte Abdeckung:
- Reguläre CW: **30/30** Kriege bzgl. Missed vollständig auswertbar (29 vollständige Missed-Logs + 1 abgeschlossener vollständiger API-Krieg). **57 versäumte Angriffe exakt**.
- CWL: **1/22** Kriege bzgl. Missed vollständig auswertbar (aktuell vollständig archivierter API-Krieg). Bei 21 älteren CWL-Tagen ist ein lückenloser Missed-Nachweis nicht belegt. **Mindestens 2 CWL-Misses** sind belegt, nicht zwingend alle.
- Kombinierte Anzeige: **mindestens 59** verpasste Angriffe, nicht 59 als garantierter Gesamtwert. Normale CW-Misses bleiben unabhängig davon exakt.
- Die Spielerstatistik benutzt für Sterne/Hit-Rate nur tatsächlich ausgeführte Angriffe; Missed-Angriffe sind eine separate Zuverlässigkeitskennzahl.

## 2. Priorisierte Nachlieferungen

**P1 – 21 alte CWL-Kriegstage: finale tatsächliche Tagesaufstellungen plus Angriffsnachweise oder vollständige Tages-Missed-Logs.**

Am hilfreichsten: Für jeden CWL-Kriegstag Teamliste der 15/30 tatsächlichen Teilnehmer **mit Player-Tags**, Kriegs-ID/War-Tag bzw. Gegner + Startdatum, tatsächlich ausgeführte Angriffe und die nicht angreifenden Teilnehmer. Das erlaubt, die nicht genutzten Angriffe mit 1 möglichem Angriff pro Tag zu verifizieren. Nur die initiale CWL-Anmeldung mit 30–50 Spieler-Tags reicht dafür **nicht**.

Falls Discord auf deinem Server die beiden Logtypen aktiviert hat, sind sie dafür relevant:
- `CWL Missed Attacks Log`: tatsächliche Nicht-Angreifer eines abgeschlossenen CWL-Tages.
- `CWL Embed Log`, `CWL Lineup Change Log`: historische Kriegstagslisten und Änderungen (letztere **alleine** kein endgültiger Roster-Beleg).
ClashPerk dokumentiert die Einrichtung unter `/setup clan-logs`, die konkreten Optionen bitte im Discord-Slash-Menü prüfen. Wenn es **keinen rückwirkenden Log** gibt, kann eine Aktivierung heute vergangene Lücken **nicht** nachträglich beweisen.

**P2 – Original-Excel/Google-Sheet mit Angriffseinzelzeilen inklusive der Map-Positionen und Angriffsreihenfolge.**

Wenn der Export oder der Attack-Log die eigene Basisnummer und die Zielnummer liefert, kann man „Mirror“ = dieselbe Nummer verifizieren, statt Angriffe pauschal aufzuwerten. Zusätzlich wichtig: Angriff auf bereits vorangegriffene Basis (Cleanup), gleiches/höheres RH, 0–3 Sterne, Zerstörungsgrad, Spieler-/Ziel-Tags, CW/CWL, Startdatum. Viele Exporte enthalten Aggregatwerte statt dieser Einzelzeilen – das müssen wir am tatsächlichen Sheet prüfen. Auch zwei 3★-Angriffe gegen die gleiche schwache Basis dürfen nicht als gleich schwierige Benchmark gelten.

**P3 – Neue Spieler: Spielerseitige historische War-Ansicht über mehrere Clans.**

ClashPerk bietet öffentliche Spieler-Kriegshistorien mit Attacken, gegnerischen Rathäusern und früheren Clanwechseln (historische Verfügbarkeit abhängig von Tracking). Link oder exportierbare Tabelle je **Player-Tag**, nicht nur der wechselbare Name. Über diesen Link lassen sich Daten aus vorherigen Clans fachlich prüfen. Keine bestätigte frei nutzbare Bulk-API; nicht ohne Prüfung der Nutzungsbedingungen scrapen.

**P4 – Datenergänzung mit niedrigem Mehrwert für das Missed-Problem:**
- Ein erneuter Export der **gleichen letzten 50 Kriege** ohne erweiterte Teilnehmerliste bringt voraussichtlich wenig.
- Ein **CWL-Roster-/Anmelde-Export** allein beweist **keine Teilnahme in den tatsächlichen Kriegstagen**. Er ist aber nützlich, um Spieler-Tags, Aussteiger und den geplanten Pool zu kontrollieren.
- Aktivitäten/Last Seen, Ranked-Liga und Profil-Kriegssterne sind höchstens schwache Zusatzinformationen zur späteren Leistungsbewertung, kein Ersatz für echte Angriffseinzelzeilen.

## 3. Aktuelle Exportmöglichkeiten – was bestätigt ist

- Die ClashPerk-Website bewirbt „Advanced Data Exports“ von **Rosters, Season War Stats und Member Data nach Google Sheets**.
- Offiziell dokumentiert ist `/export rosters category: WAR or CWL` mit Player-Tag, Clan, RH, War Preference, Gruppen, Combined Heroes. Die Web-/Sheet-Ausgabe lässt sich herunterladen.
- `/export wars` und `/export cwl` sind in älteren Community-Anleitungen beschrieben und vermutlich relevant für die bereits gelieferte Datei, aber **die heutigen Slash-Unterbefehle und Export-Spalten wurden nicht aktuell offiziell verifiziert**. Im Discord-Kanal `/export` tippen und **nur die tatsächlich angebotenen Optionen verwenden**; lieber den Unterbefehls-Screenshot/Export schicken als einen erfundenen Befehl zu übernehmen.
- ClashPerk-Logs für reguläre CW-Misses, CWL-Misses, CWL-Embed und Lineup-Changes sind offiziell dokumentiert. Einzelne Historien stehen auf der ClashPerk-Webseite zur Verfügung; nicht alles davon muss als CSV exportierbar sein.
- Eine andere, optional zu prüfende Quelle ist die dokumentierte ClashKing-API mit historischen War-Endpunkten und Exportfunktionen. Eine direkte Integration erfordert Nutzungs-/Rate-Limit-/Datenschutzprüfung und fachliche Provenienz.

## 4. Sicherer Nachimport

1. Zuerst im getrennten Testkontext Originaltabelle, Gegner-Tag/Datum, Kriegs-ID und Player-Tags abgleichen. Keine E-Mail-/Discord-Namen für die Identifikation.
2. Nur eindeutig denselben Kriegen zugeordnete Daten in die bestehenden Einträge ergänzen. Keine Doppelimporte, keine automatische Zusammenführung über Spielernamen.
3. `missed_log_complete=true` nur setzen, wenn nachgewiesen **alle** Spieler und Missed-Ereignisse des jeweiligen abgeschlossenen Krieges erfasst wurden. Ein leerer einzelner CWL-Missed-Log ohne belegte Vollständigkeit ist **kein** Beweis für null Misses.
4. Vor Produktionsimport zählen: Anzahl eindeutig gematchter War-Keys, Player-Tags, fehlende/mehrdeutige Zeilen, betroffene CWL-Kriege, bisherige Mindestwerte und erwartete Verbesserung der Datenabdeckung. Vorher Daten sichern, dann nur bei Freigabe aktualisieren.
5. Keinesfalls den CWL-Plan oder die Cloud-Profile durch einen Statistikimport verändern.

## Links und Quellen
- ClashPerk [Website](https://clashperk.com/) und [Logs-Dokumentation](https://docs.clashperk.com/features/logs).
- ClashPerk [Exporting Rosters](https://docs.clashperk.com/features/rosters/exporting-rosters).
- ClashPerk [FAQ / API-Erfassungsintervalle](https://docs.clashperk.com/faq).
- Beispiel [öffentliche Spieler-Kriegshistorie](https://clashperk.com/web/players/%23V0R9YQGU/wars).
- Community-Hinweis zu historischen `/export wars` und `/export cwl`: https://www.reddit.com/r/ClashOfClans/comments/1e8t8t5/


## Sichere API-/ClashPerk-Zusammenführung (v1.19.1)

Bei einem Test mit UF 2 wurden dieselben sieben abgeschlossenen CWL-Kriegstage unter zwei Schlüsselarten gespeichert: offizieller API-WarTag und ClashPerk-War-ID. Die Zeitstempel lagen jeweils **24 Stunden auseinander**, alle **100 einzelnen Angriffe** stimmten bei Angreifer, Ziel, Sternen und Zerstörungswert überein. Beim Anzeigen werden die Quellen nur dann als ein Krieg ausgewertet, wenn Gegner-Tag, Kriegstyp, Teamgröße, zeitliche Nähe und **die gesamte Angriffsliste** eindeutig übereinstimmen. Fehlende oder widersprüchliche Angriffsnachweise berechtigen **nicht** zur automatischen Zusammenführung. API-/CWL-Pläne und ursprüngliche Herkunftsdaten bleiben gespeichert. Bei einer vollständigen Missed-Quelle werden die nachgewiesenen verpassten Angriffe ohne Doppelzählung übernommen. Die Herkunft des konkreten Krieges bleibt nachprüfbar.

Für die vollständige Historie jeweils separat empfehlen: `/export attack-log` für Regular und CWL sowie `/export missed` für Regular und CWL, soweit die Discord-Auswahl angeboten wird. Alle passenden Exporte können gemeinsam oder in mehreren Schritten hochgeladen werden. Für umfangreichere Historie alte Exporte archivieren; `limit: 100` garantiert keine vollständige Lebenszeit-Historie. Vor großen Nachimporten in United Fighters zunächst im Vorschaufenster auf 'Neue Kriege', 'Bereits vorhanden' und 'Als API-Krieg wiedererkannt' achten. Bei unklarer Zuordnung wird nicht gespeichert. Reine DB-Rohzeilenzahlen können größer sein als die **logisch deduplizierten** Statistikzahlen; die Originalbelege werden aus Sicherheitsgründen nicht einfach gelöscht.
