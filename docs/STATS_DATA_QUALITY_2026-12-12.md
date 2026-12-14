# CW/CWL-Datenqualität · Dezember 2026

## Befunde der fünf ClashPerk-Exporte

Die Zählung wurde privat sowohl mit unabhängiger Excel-Auswertung als auch mit dem App-Parser reproduziert. Vier inhaltlich unterschiedliche Arbeitsmappen enthalten zwei Angriffs- und zwei Fehlangriffs-Exporte. Die zweite CWL-Angriffsdatei ist inhaltlich gleich, obwohl ihre ZIP-Bytes abweichen. Nach Entfernen der Dateikopie bleiben 208 redundante Angriffszeilen. Ihre Kampfwerte stimmen überein, jeweils eine Zeile ergänzt Ligaangaben. Insgesamt enthalten die eindeutigen Zeilen 4.159 eigene und 3.868 gegnerische Angriffe. Gegnerische Angriffe dienen der Prüfung der Quelle. Die bestehende Statistik speichert eigene Angriffe.

| Quelle | Kriegstage | Vollständig abgeglichene eigene Angriffsbilanzen |
| --- | ---: | ---: |
| Normale CWs | 100 | 95 |
| CWL | 100 | 100 |

Die CWL-Daten enthalten zwei Siebenergruppen vom 4.–10. und 19.–25. Juni gemäß Exportstart in UTC. Die Kriegs-ID identifiziert den einzelnen Tag. Der Kalendermonat dient zur Anzeige. Die primären Fehlangriffsblätter enthalten einzelne Ereignisse. Ihre früheste und letzte Zeile bestimmen keinen Abdeckungszeitraum. 15 normale Fehlangriffszeilen gehören zu IDs außerhalb des gelieferten Angriffsexports. Zugeordnete Fehlangriffe liegen beim CWL-Export 24 Stunden nach dem Angriffsexport-Zeitstempel. Bei normalen CWs reicht der beobachtete Abstand von 24 bis knapp 27,5 Stunden. Ein zeitlicher Unterschied ist mit übereinstimmender Kriegs-ID, Kriegsart, Gegner und Größe normal. Gegenüber gespeicherten API-Starts kommt auch ein Versatz von 24 Stunden vor. Für diese Zuordnung müssen zusätzlich die Angriffsbelege übereinstimmen.

Die offenen Angriffsmöglichkeiten verteilen sich auf Juli (3), August (1), September (1), Oktober (2) und November (1). Juli und Oktober fehlt für je einen Teil der Bilanz bereits der lückenlose Teilnehmernachweis. November ist ein abgeschlossener API-Krieg mit vollständiger Aufstellung, 29 gespeicherten Angriffen und ohne dokumentierten Fehlangriff. Der gespeicherte API-Datensatz hat keinen Nachweis des offiziellen Gesamtzählers. Zwei andere ältere normale Kriege sind in der API-Speicherung als vorläufig erhalten. Für diese Exporte können die Quellen erst bei bestätigter Übernahme ergänzt werden. Der App-Import hat weiterhin eine serverseitige Schutzfrist von 72 Stunden für reine Excel-Kriege. Zum Prüfzeitpunkt enthält die Vorschau daher 198 der 200 Kriegstage und weist zwei sehr neue Tage gesondert aus.

## Produktionsstand vor der Änderung

Stichtag 12.12.2026, Datenbank vor der Freigabe. Die Tabelle zählt gespeicherte Quellzeilen. Die Anzeige gleicht verifizierte Doppelquellen pro Mandant ab. Zwei App-Profile des zweiten Clash-Clans werden für Berechtigung und Erfassungsstatus getrennt geprüft.

| Profil und Quelle | Abgeschlossen | Mit abgeglichener eigener Bilanz | Abgeschlossen in 30 Tagen | Davon abgeglichen |
| --- | ---: | ---: | ---: | ---: |
| United Fighters · API · CW | 9 | 5 | 7 | 5 |
| United Fighters · API · CWL | 14 | 8 | 7 | 7 |
| United Fighters · Import · CW | 98 | 94 | 0 | 0 |
| United Fighters · Import · CWL | 100 | 100 | 0 | 0 |
| Zweiter Clash-Clan · API · CWL, je Profil | 14 | 11 | 7 | 7 |
| Zweiter Clash-Clan · historischer Import, ein Profil · CW/CWL | 30 / 84 | 30 / 84 | 0 | 0 |

Die API-Speicherung umfasst bei United Fighters zwei zusätzlich vorläufige normale CWs im 30-Tage-Fenster. Für normale CWs des zweiten Clans liegen in diesem Fenster keine gespeicherten Kriege vor. Aus dieser Datenbank allein lässt sich eine Nullzahl tatsächlich gespielter Kriege nicht ableiten.

Der erste in [#104](https://github.com/Smolmig/cwl_planer/issues/104) belegte autonome Lauf war am **7. November um 11:29 Uhr MEZ**, am selben Tag ist ein zweiter Lauf dokumentiert. Das belegt den Betriebsbeginn, keine lückenlose Abdeckung. Der tatsächlich vorliegende Cron-Verlauf belegt 381 erfolgreiche Ausführungen im 30-Minuten-Abstand vom 4. Dezember, 05:05 Uhr, bis 12. Dezember, 03:05 Uhr MEZ. Alle drei Profile meldeten im letzten beobachteten Lauf Erfolg. Ein erfolgreicher Trigger allein ist kein Befund über eine einzelne API-Antwort.

| Beleg | Frühester vollständiger gespeicherter API-Krieg |
| --- | --- |
| United Fighters · CW mit quellgebundenem Abschluss | 19.11.2026, 22:28 Uhr MEZ |
| United Fighters · CWL | 09.11.2026, 20:55 Uhr MEZ |
| Zweiter Clash-Clan · CWL, je Profil | 06.11.2026, 20:48 Uhr MEZ |
| Beide Clans · vollständiger abgerechneter CWL-Durchgang | 7 von 7 Tagen im Dezember 2026 |

Zwei Grenzen bleiben. Bei einem regulären Krieg kann nach einem Wechsel des ephemeren `currentwar`-Endpunkts der Abschluss verloren sein. Die gespeicherten JSON-Planarchive und Ergebniszusammenfassungen können bei älteren Kriegen keine fehlenden individuellen Angriffsdaten ersetzen. Bei CWL erlaubt ein noch verfügbares Kriegstag-Objekt eine erneute Prüfung über die echte War-ID. Gleichzeitig begrenzen vorhandene Aufrufbudgets die Abrufe. Beim Clanwechsel bleiben Clan-ID und verknüpfter Clash-Tag die Prüfschlüssel. Aktuelle Aufstellungen und eigene vollständige Angriffsbilanzen belegen keine vollständige gegnerische Aufstellung oder Defense-Historie.

## Statistik und Formwert

Die 3★-Quote teilt Triples durch dokumentierte ausgeführte Angriffe der gewählten Datenmenge. Sterne werden über denselben Nenner gemittelt. Zerstörung wird separat über gültige Prozentwerte gemittelt, inklusive belegter 0 %. Rathausvergleiche verwenden die Level zum jeweiligen Angriff. Fehlende RH schließen nur die betroffene Vergleichskennzahl aus. Die Zahl der möglichen Angriffe setzt sich aus den bekannten gespeicherten Kriegen mit 2 pro Spieler im CW und 1 pro Spieler in der CWL zusammen. Die dokumentierte Nutzung ist bei offener Bilanz eine Untergrenze. Ein fehlender Missed-Beleg entwertet ausgeführte Angriffe für Trefferquote, Stern- und Rathausvergleich nicht. CW/CWL, Zeiträume und die Spieleransicht nutzen denselben gewählten Kriegssatz. Kriegsabstände im Verlauf werden nicht als 0-Angriffe ergänzt.

Die produktive Statistikform kombiniert zu 65 % den konservativen gleich-RH-Leistungswert (Wilson-Untergrenze) und zu 35 % die Zuverlässigkeit. Der Index dient zum Vergleich. Er ist keine kalibrierte 3★-Wahrscheinlichkeit. Gleiche Rathäuser verbessern die Vergleichbarkeit, reduzieren aber die Stichprobe und blenden gezielt leichter oder schwerer gewählte Gegner aus. Der 90-Tage-Index gewichtet Ereignisse innerhalb des Fensters gleich. Die 30-/180-Tage-Fenster zeigen aktuelle bzw. längerfristige Leistungen. Der Wilson-Abzug dämpft kleine Stichproben. Misses fließen separat in die Nutzung ein. Ältere normale Kriege mit vollständiger Aufstellung können in der bestehenden Formfunktion einen zu harten Zuverlässigkeitswert erzeugen. Das sollte bei einer späteren fachlichen Freigabe separat rückgetestet werden. Die Auswertung des Planers, seine Gewichte und die produktive Formformel bleiben bei diesem Release unberührt.

Privater Rücktest auf den Originalexporten. Prognose für jeden vollständigen CWL-Durchgang vor dessen Beginn eingefroren, 90 Tage Training, 72 Stunden Abstand zum letzten berücksichtigten Kriegsstart. Ausgewertet wurden nur spätere gleich-RH-Angriffe. 11 Durchgänge, 992 geeignete Angriffe, 817 mit aktuellem Formwert im gemeinsamen Vergleich. AUC misst die Trennung von Triples und übrigen Ergebnissen innerhalb desselben Durchgangs. Je höher, desto besser. Brier bewertet echte Wahrscheinlichkeitsschätzungen, je niedriger, desto besser.

| Modell | AUC | Brier |
| --- | ---: | ---: |
| Produktiver zusammengesetzter Formwert | 0,7513 | — |
| Produktiver Wilson-Leistungswert allein | 0,7497 | — |
| Gleich gewichtete eigene 90-Tage-Quote | 0,7379 | 0,1972 |
| Eigene Quote, 30 Tage Halbwertszeit | 0,7408 | 0,1950 |
| Gewichtete Quote mit acht clanweiten Vorab-Beobachtungen | 0,7444 | 0,2013 |
| Clanweite Basisrate des Trainingsfensters | 0,5000 | 0,2380 |

Der Vorsprung des kombinierten Indexes vor dem Wilson-Leistungswert ist klein und wurde nur in einem Clash-Clan geprüft. Für die spätere Planung wäre eine separat dargestellte Wahrscheinlichkeitsprognose mit zeitgewichteten RH-spezifischen Daten prüfenswert. Für eine neue Gewichtung fehlen ein unabhängiger Clan, mehr Daten zu schwereren oder leichteren Gegnern und Gegenproben auf Spielerauswahl und nicht ausgeführte Angriffe.

## Betrieb und nächste Oberfläche

Der neue Import nutzt den vorhandenen atomaren RPC-Vertrag. Eine zusätzliche Funktion ergänzt nur fehlende historische Rathauswerte auf exakt verifizierten Importzeilen. RLS und Datenstruktur bleiben bestehen. Die bisherige RPC bleibt parallel für ältere Clients. Der Collector wiederholt verfügbare, bisher unvollständige CWL-Tage. Beide Zeitpläne nutzen dieselbe mandantengebundene Datenbank-Transaktion. Ein neuer Endstand muss alle zuvor gespeicherten Kampfresultate enthalten. Ein verspäteter Abruf kann einen bestätigten Endstand nicht zurücksetzen. Vollständig gespeicherte Tage werden bei der regulären Erfassung übersprungen. Browser-Snapshots aktualisieren die Ansicht. Die autonome Erfassung schreibt die neuen API-Belege.

Rückfall bei Problemen: den vorherigen Cloud-Stand per Revert veröffentlichen und bei Collector-Problemen das vor dem Rollout gesicherte Edge-Bundle erneut bereitstellen. Die alte Importfunktion bleibt erreichbar. Die neue Funktion ändert durch ihre Installation keine gespeicherten Zeilen. Die Original-Exporte sind Prüfmaterial und bleiben bis zu einer ausdrücklichen Freigabe der Vorschau außerhalb des Produktionsimports.

Für Teil 2 sollten sichtbare Abdeckungsangaben zwischen gespeicherten Kriegen, ausgeführten Angriffen und belegter Teilnahme unterscheiden. Der Spielerdetailbereich kann die jeweiligen Einzelangriffe, den Typfilter und den Zeitraum gemeinsam anzeigen. Private Rohdaten oder vollständige Datenbankinhalte werden dabei nicht veröffentlicht.

## Abgleich in der laufenden Produktion

Eine eigene Gegenrechnung aus den gespeicherten Einzelangriffen stimmt mit der App-Berechnung für United Fighters in allen vier Zeitfenstern überein. Acht eindeutig übereinstimmende API-/Importquellen wurden kanonisiert. Die Rechnung verwendet die zum Prüfzeitpunkt gespeicherten Daten.

| Zeitraum | Kriegsart | Abgeschlossene Kriege | Dokumentierte Angriffe | 3★-Quote | Ø Sterne | Vollständige eigene Bilanzen |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 30 Tage | CW | 7 | 206 | 67 % | 2,54 | 5 |
| 30 Tage | CWL | 7 | 104 | 77 % | 2,71 | 7 |
| 90 Tage | CW | 28 | 863 | 69 % | 2,56 | 23 |
| 90 Tage | CWL | 21 | 314 | 74 % | 2,69 | 21 |
| 180 Tage | CW | 51 | 1.391 | 66 % | 2,55 | 44 |
| 180 Tage | CWL | 49 | 732 | 70 % | 2,65 | 49 |
| 365 Tage | CW | 106 | 2.837 | 61 % | 2,51 | 99 |
| 365 Tage | CWL | 91 | 1.351 | 61 % | 2,56 | 91 |

Die 29 Angriffszeilen des offenen Novemberfalls stimmen zwischen Excel und Datenbank exakt in Angreifer, Gegner, Sternen und Zerstörung überein. Für die verbleibende Möglichkeit fehlt weiterhin der Nachweis, ob sie verpasst wurde. Innerhalb des 30-Tage-Fensters liegt die mittlere Zerstörung auf gespeicherten ausgeführten Angriffen bei 91,32 % im CW und 97,62 % in der CWL.

Produktionsmigration `20261212024510`, Code-Referenz `20261212022721`, und Collector v30 sind installiert. Ein echter bisher bestätigter Krieg nahm beim Replay den unveränderten `already_final`-Pfad. Ein signierter Hintergrund-Testlauf antwortete um 03:46 MEZ mit HTTP 200, 3/3 geprüften Profilen und ohne Fehler. Ohne Signatur antwortete dieselbe Funktion mit HTTP 401. Während des Testlaufs war kein neuer Endstand verfügbar. Das Speichern und blockierte Überschreiben eines neuen Abschlusses wurde vollständig in isoliertem PostgreSQL 17 geprüft.

## Freigabe und Nachweise

[Cloud v1.67.0](https://github.com/Smolmig/cwl_planer/releases/tag/v1.67.0) wurde am 12.12.2026 um 03:56 Uhr MEZ veröffentlicht. [PR #471](https://github.com/Smolmig/cwl_planer/pull/471) ist nach 17/17 grünen Workflows gemergt. Die [Main-Regression](https://github.com/Smolmig/cwl_planer/actions/runs/48921901072) bestätigt 1.385 Tests. Die ausgelieferte [Cloud-App](https://smolmig.github.io/cwl_planer/cloud-app.html) und die betroffenen Module stimmen bytegenau mit dem geprüften Stand überein.

- [Echte lokale Supabase-Anmeldung, Chromium und WebKit](https://github.com/Smolmig/cwl_planer/actions/runs/48921494214) mit erstem Import, Wiederholung ohne weiteren Schreibaufruf und Beobachterrolle.
- [Atomare SQL-Verarbeitung und Mandantengrenzen](https://github.com/Smolmig/cwl_planer/actions/runs/48921494251), [HTTP/RLS](https://github.com/Smolmig/cwl_planer/actions/runs/48921494146) und [Statistik-Backup/Restore im isolierten PostgreSQL](https://github.com/Smolmig/cwl_planer/actions/runs/48921494199) geprüft.
- Vor Produktivänderungen [verschlüsseltes Produktionsbackup](https://github.com/Smolmig/cwl_planer/actions/runs/48877596179) mit [geprüftem Restore](https://github.com/Smolmig/cwl_planer/actions/runs/48879546101).
- Das aktuelle öffentliche Grind-Dashboard war lesbar. Das Berechtigungsprofil der Problemmeldung und der unabhängige Ranked-Collector wurden im Live-Katalog geprüft. Ein neuer realer CW-/CWL-Abschluss konnte außerhalb der aktiven Saison im Live-Testfenster nicht beobachtet werden. Die Browserprüfung auf Smartphonebreite lief mit WebKit.

## Paket 1/3 · Live-Daten und Quellenabgleich

Stand 12.12.2026, [PR #472](https://github.com/Smolmig/cwl_planer/pull/472). Dieser Nachtrag aktualisiert die Befunde zu v1.67.0 oben.

### Private Trockenprüfung

Fünf Originaldateien lokal mit openpyxl ausgelesen, Datumszellen als Excel-Seriennummern übergeben, leere Zeilen ausgelassen, Tabelleninhalte verglichen. Die Statistikmodule wurden mit den gelesenen Tabellen und einer privaten, lesenden Abfrage der 223 Kriegszeilen des gewählten Clans ausgeführt. Die Testdaten in GitHub sind synthetisch. Kein Excel-Schreibaufruf in Produktion.

| Prüfschritt | Ergebnis |
| --- | --- |
| Voller Export inklusive Schutzfrist | 100 CW und 100 CWL-Tage, 4.159 eigene und 3.868 gegnerische Trefferzeilen. Ein doppeltes CWL-Buch und 208 weitere redundante Zeilen. |
| Belegte eigene Bilanz | 95 CW und 100 CWL-Tage. Acht offene Slots in fünf CWs (3, 1, 1, 2, 1). |
| Vorschau am 12.12. mit 72 Stunden Schutzfrist | 100 CW und 98 CWL-Tage, 4.130 eigene und 3.838 gegnerische Angriffe, 193 belegte Bilanzen. |
| Bisher | 196 bekannte Kriege, 183 identische Importzeilen, 21 API-Treffer, zwei Blockaden. |
| Neu | 198 bekannte Kriege, 183 identische Importe, 23 API-Treffer. Davon 15 speicherbare Quellbelege mit 373 eigenen Angriffen und 21 belegten verpassten Slots. Keine neuen logischen Kriege und keine Konflikte. |
| Simulation nach Ablauf der Schutzfrist am 16.12. bei unverändertem DB-Stand | 200 bekannte Kriege, 183 identisch, 25 API-Treffer, 17 speicherbare Quellbelege. |
| Erneute Vorschau nach simulierter Übernahme | In beiden Zeitfenstern 0 neue, 0 ergänzbare, 0 widersprüchliche Datensätze. |
| 15 Missed-Zeilen außerhalb des gelieferten Angriffslogs | Alle 15 stimmen nach Kriegs-ID, Clanname aus dem geprüften Export, Gegner, Format, Größe, Zeitraum, Spielertag und Anzahl mit sechs gespeicherten Importkriegen vom 24.12.2025 bis 15.01.2026 überein. Kein zusätzlicher Eintrag. |

Die Vorschau übersprang früher vorläufige Kriege. Auch das atomare RPC verglich nur abgeschlossene Kriege auf vollständige Gleichheit. ESPARTANOS507 hat 29 von 29 identischen Angriffen plus einen belegten Fehlangriff, the winner 37 von 38 plus zwei belegte Fehlangriffe. Der Exportstart liegt jeweils genau 24 Stunden später. Ein einzelner vorläufiger Kandidat im 36-Stunden-Fenster muss zum Clan, Gegner-Tag, Format, Teamgröße, gesamten Kader und allen beobachteten Treffern einschließlich Häufigkeit passen. Mindestens zwei Treffer und eine ausgeglichene Exportbilanz sind erforderlich. Der SQL-Abgleich läuft unter derselben Mandantensperre wie der Collector. Bei Widerspruch bleibt die Transaktion atomar. Nur explizit ausgeschlossene Vorschaukonflikte werden vor dem Speichern entfernt.

Die getrennten API- und cp:-Belege bleiben nachvollziehbar. Für das Lesen liefert reconcileClashPerkApiHistory genau einen Krieg unter dem API-Schlüssel mit dessen Startzeit und den vollständigen Importangriffen. completedFromExport kennzeichnet die Ergänzung. Der API-Snapshot bleibt vorläufig und kann keine Grind-Wertung aus historischen Daten erzeugen. Das offizielle Ergebnis bleibt unbekannt. Die ältere offene Novemberbilanz mit 29 Angriffen ist ein anderer Krieg.

### Hinweise für Paket 2

computeWarStats und computePlayerFormWindows erhalten die abgeglichenen Listen. Ausgeführte Angriffe zählen für Leistung. Explizite Import-Misses und aus Endzähler, vollständiger Aufstellung und Format abgeleitete API-Misses sind über die Quellzeilen unterscheidbar. Ein Kader allein belegt keinen Ausfall. Ohne Kader oder mit offenen eigenen Slots bleibt die Zuverlässigkeit vorsichtig bewertet. Bei bekanntem Kader und ausgeschöpften eigenen Angriffen beeinträchtigen fremde Lücken die eigene Nutzung nicht. Die 65/35-Formel und die Solver-Gewichte bleiben unverändert.

### Hinweise für Paket 3

Für neue API-Snapshots cwl_stat_wars.report per clan_id und war_key bei Bedarf lesen. Version 1 enthält end, observed, state, slots, own und enemy mit Tag, Name, Clanlevel, optionaler Abzeichen-URL, Sternen, Zerstörung, Angriffszähler und lineup (tag, name, position, th). Eigene Treffer aus cwl_stat_attacks mit orders[attacker_tag][attack_order-1] verknüpfen. defenses enthält nur die gegnerische Richtung. ownBalanced und enemyLogComplete getrennt prüfen. Resultat win/loss/draw nur aus beiden endgültigen API-Stern- und Zerstörungsständen. Bei fehlenden Feldern bleibt es null. Beste Treffer pro Ziel nach Sternen und Zerstörung nur bei ausreichender Abdeckung bestimmen. Bei Gleichstand ohne Reihenfolge keinen Sieger erfinden. Offene Slots aus Format und Verbrauch anzeigen, bei abweichendem API-Limit keine Misses ableiten.

league enthält bei CWL Saison, Tag, Gruppenclans und Runden mit echten Kriegstags-IDs. Durchgänge anhand der Tags unterscheiden, nie allein am Monat. Vorhandene cwl_group_archives.group_json (clans, rounds.matches) mit summarizeCwlGroup für Gruppenstände verwenden. Keine garantierte Liga oder offizielle Endplatzierung im einzelnen Kriegsobjekt. Die Ingame-Screenshots sind Strukturreferenzen. Fehlende alte Berichte und nicht beobachtete Gegnerdaten bleiben unbekannt. Reguläre vollständige DB-Dumps umfassen die ergänzten Spalten. Der manuelle portable Clanexport bleibt unverändert und enthält report nicht.

### Live-Betrieb und Grenzen

361 reguläre Cron-Ausführungen vom 5.12. 04:05 bis 12.12. 16:05 UTC ohne SQL-Fehler. Zwölf erhaltene HTTP-Berichte ab 10:35 UTC am 12.12. ohne Profilfehler. Ein erfolgreicher Trigger beweist keine Endstandserfassung. Der 30-Minuten-Lauf bleibt bestehen. Der vorhandene signierte Fünf-Minuten-Lauf prüft aktive veröffentlichte CW-Ziele sowie bekannte CW-Enden von zehn Minuten vorher bis 35 Minuten danach. Bis zu fünf zusätzliche Spielabfragen pro Lauf, geteilt je verknüpftem Tag. Bei Zeitmangel oder HTTP 429 wird abgebrochen. Der nächste Lauf versucht es erneut. Keine Hochstufung durch Zeitablauf, bei notInWar oder einem neuen Gegner. Alte und unvollständige Antworten dürfen vorhandene Angriffe nicht verdrängen. CWL bleibt im regulären Collector.

Laufende Raids wurden früher bewusst aus der Endabrechnung gefiltert. Für die Anzeige prüft liveRaidPreview einzeln Mitglieder, Limits inklusive Bonus, Zeitraum und Summengleichheit. cwl_live_scopes und cwl_cache_live_progress sind ausschließlich für service_role verfügbar. private.cwl_grind_publications.live_progress hält den letzten Zwischenstand. cwl_grind_public_read liefert live.players nur zu veröffentlichten Teilnehmerreferenzen, höchstens zwölf Minuten lang und während des Events. CW-Werte sind Zuwächse, Raid-Werte sind Angriffe und aktuelles Limit. Die Wertung liest nur abgeschlossene Quellen. Die Zuordnung für CW erfolgt nach Kriegsbeginn, für Raids muss das ganze Wochenende im Event liegen.

17:31 MEZ, erster signierter Test mit Collector v31. Zwei Anfragen, eine Aktualisierung, kein Fehler. 16 Raid-Stände im öffentlichen RPC, zwölfmal 6/6, je einmal 1/6, 3/6, 5/6 und 0/5. Alle außerhalb der Wertung wegen Überschneidung. Kein laufender Raid im bestätigten Speicher. Event 11.12. 12 Uhr bis 28.12. 20 Uhr MEZ. Das Wahlziel von drei vollständigen Wochenenden ist mit den zwei verbleibenden regulären Wochenenden voraussichtlich unerreichbar. Keine Regeländerung. Reale Abschlussübergänge und eine neue CWL bleiben zur Beobachtung offen.

### Deployment und Rückfall

Die drei versionierten Migrationen provisional_import, live_war_reports und atomic_report wurden am 12.12. als 20261212163044, 20261212163045 und 20261212163046 installiert. Collector v31 nutzt die bestehende interne Signaturprüfung und getrennte Mandanten. Für einen Rückfall zuerst Collector v30 und den vorigen Cloud-Stand bereitstellen. Die Vorschau läuft nach zwölf Minuten aus. Bei Bedarf die vorherigen Definitionen des kanonischen Imports aus 20261114223000, des Schreibers aus 20261212022721 und des öffentlichen Lesers aus grind-replacement-draw.sql mit bisherigen Rechten wiederherstellen. Keine Spalten, Ereignisse oder Belege löschen.

## Korrektur v1.68.1 – Weihnachts-Grind

Die frühere Einschätzung zur Unerreichbarkeit ist überholt. Für 3a1e7f19-a6c1-4e3c-9094-8b08a412c814 gilt das Wahlziel 3/3 für den 11.–14., 18.–21. und 25.–28. Dezember. Das Kampagnenmerkmal raid_by_end (Standard false) lässt auch das am 11. Dezember vor 12 Uhr MEZ begonnene Wochenende zu. Das Ende muss nach Beginn und vor dem exklusiven Eventende liegen. Auch bei bereits vor Start erreichten 6/6 zählt nur der bestätigte persönliche Endstand. Live-Daten erzeugen keine Lose.

Die Migration 20261212171000 erweitert nur für den grenzüberschreitenden Endstand das Fenster für Wochenenden und Abdeckung. Rohwerte für Stadtgold und Angriffe behalten ihr Zeitfenster. Der bestehende Collector trennt laufende und beendete Raids. Der SQL-Test christmas-raid-window prüft 2 gegen 3, 5/6, Wiederholung und Abdeckung. live-progress prüft die Vorschau ohne Gutschrift. Erste reale Endstandskontrolle ab 14. Dezember nach 08 Uhr MEZ. Für einen Rückfall vor Ziehung das Merkmal allein an dieser Kampagne deaktivieren, Vorschau neu laden und regulär auswerten. Keine Belege oder Ziehungen ändern.

## Grind-Live-Fortschritt v1.69.0

Alle öffentlichen Zielkarten, Kurzansichten, Ringe und Balken lesen dasselbe Anzeigemodell. Es kombiniert jeden neuen bestätigten Stand einmal mit der aktuellen Vorschau. Die bestätigten Werte und Status bleiben gesondert erhalten. Bei 5/5, 5/6 und 6/6 zeigt ein anrechenbares Wochenende nacheinander einen, null und einen zusätzlichen Punkt. Der CW folgt weiter dem Kriegsbeginn im Event und den bereits beobachteten Angriffen im aktiven Event. Der öffentliche Abruf schließt finalisierte oder abgelaufene Kriege und beendete Raids auch zwischen zwei Cache-Aktualisierungen aus. Bis zur Veröffentlichung des Endstands kann kurz der letzte bestätigte Stand sichtbar sein. Interne Schlüssel bleiben privat. Qualifikation, Lose und Ziehung verwenden weiterhin die bestätigte Auswertung.

**Clanspiele am 12.12.2026**. Beide Jobs liefen in der geprüften Stunde je 12-mal erfolgreich. Der Collector startet alle fünf Minuten. Bei höchstens 48 Anfragen je Runde und gewöhnlich zwei Anfragen je Profil wechseln sich bei 47 Mitgliedern zwei Gruppen ab. 47/47 anwesende Mitglieder hatten einen aktuellen Games-Champion-Ausgangswert für denselben Clanbesuch. Die laufende Erfassung erneuert ihn vor den Spielen weiter. Die öffentliche Auswertung läuft alle fünf Minuten, die offene Seite fragt jede Minute ab. Ausfälle, weitere Clans oder verzögerte API-Daten können die Anzeige verzögern.

Der Profilzähler gilt für den Account. Nur positive Differenzen innerhalb derselben beobachteten Mitgliedschaft und vollständig innerhalb des Events zählen. Nach Rückkehr, Rückgang oder über drei Stunden Lücke beginnt eine neue Messreihe. Fehlende Werte bleiben offen. Ein unbemerkter Wechsel zwischen Messungen ist nicht beweisbar. Der Zeitpunkt der Erledigung ist aus dem Zähler nicht ableitbar. Ohne Anstieg gibt es keine geschätzten Punkte. Beim Weihnachts-Grind folgt nach 4.000 bestätigten Punkten das Bonusziel 10.000. Es gelten weiterhin die Bonusgrenzen.

**Offene Feldabnahme**. Bei den nächsten Clanspielen den ersten tatsächlichen Punkteanstieg im Spiel mit dem Profilzähler, dessen Messzeit und der veröffentlichten Differenz vergleichen. Grundziel und Bonusübergang bei erreichbaren Schwellen prüfen. Die Verzögerung des Anbieters ist aktuell unbekannt. Für einen Rückfall die vorherige öffentliche Ansicht wiederherstellen. Der neue Lesefilter bleibt mit ihr kompatibel.

## Paket 2 · Spielerprofile und Raid-Machbarkeit

[Modell, Stichproben, Abnahme und Rollback](STATS_WORKSPACE.md). Kein historischer Massenimport. Die Feldprüfungen für den ersten gewerteten Raid-Endstand, den CW-Live-Übergang, tatsächlichen Clanspiele-Fortschritt und die erweiterte Erfassung während der nächsten CWL bleiben offen.

## Paket 3 · Quellen für Archiv und Vergleich

Lesende Vorprüfung am 13.12.2026 über die gespeicherten Profile vor dem Quellenabgleich. 137 abgeschlossene normale Kriege und 226 abgeschlossene CWL-Tage ohne Einzelbericht. Vier Gruppenarchive ließen sich 28 eigenen CWL-Tagen über Kriegs-IDs zuordnen. Von drei nicht finalisierten normalen Datensätzen enthielt einer einen laufenden API-Bericht mit Aufstellungen und Gegenangriff. Dies ist keine Abnahme eines finalen API-Berichts. Keine Migration und kein Massenimport. Weitere Details in [Statistik-Arbeitsbereich](STATS_WORKSPACE.md).

## #468 · Review vom 14.12.2026

Bestätigte Ergebnisse haben Vorrang. Bei fehlendem Ergebnis zählt nur ein vollständiger finaler v1-API-Endstand oder ein eindeutiger abgeschlossener CWL-Einzelkrieg aus der eigenen Gruppe. Beide Sternwerte und beide Gesamtzerstörungen müssen im zulässigen Bereich liegen. Liga-Siegboni bleiben außen vor. Ein alter inWar-Stand ist keine Bestätigung. Auffällige Zuordnungen und Teilimporte sind markiert. Keinerlei Speicherung aus der Anzeige.

Für fehlende Berichte werden die originale Kriegs-ID, Clan, Gegner, Teamgröße, Zeitraum und beide Endstände benötigt. Alternativ müssen vollständige authentische Aufstellungen, Angriffszähler und vollständige Protokolle beider Seiten vorliegen. Eigene Treffer und einzelne gegnerische Treffer belegen kein Ergebnis. scripts/preview-war-score.mjs prüft nur bereits abgeglichene normale CWs mit bestätigter Vollständigkeit, ganzzahligen Prozenten und eindeutigen Angriffsslots. Keine Netz- oder Schreibfunktion. Je Ziel zählt der beste Treffer, dann wird durch die volle Teamgröße geteilt. Die Stärke des Herkunftsnachweises muss vor Verwendung separat geprüft werden.

Ein späterer Reparaturauftrag benötigt autorisierte Originalquellen, eine Vorschau je Mandant und Kriegsschlüssel mit Quellhash und Änderungsstand sowie einen separaten freigegebenen Schreibweg. Nur bei unveränderter Revision und fehlendem Ergebnis schreiben. Konflikte aussortieren, identischen zweiten Lauf ohne Änderung testen, Backup und Rollback auf Staging nachweisen. Die Juni-Durchgänge 04.–10. und 19.–25.06.2026 UTC bleiben getrennt. Keine Originaldaten oder Exporte wurden in dieser Runde gelesen.
