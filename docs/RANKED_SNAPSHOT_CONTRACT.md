# Ranked im CWL-Planer (#403)

Die Ranked-Statistik liest aus persistenten, clanprivaten Turnierständen. Eine Stichprobe vom 11.12.2026 bestätigte eigene Einträge in aktuellen und unmittelbar vorherigen Ligagruppen, historische Turnierresultate und positive Defense-Trophäen. Die öffentliche Clan-Seite (#469), der CW/CWL-Audit (#468) und die bestehende Planerbewertung sind eigenständige Arbeitspakete.

## Belegte Felder und Grenzen

| Quelle | Tatsächlich beobachtet | Nutzung |
| --- | --- | --- |
| Spielerprofil | Clan, Name, Rathaus, Ligastufe, aktuelle und teilweise vorherige Saison- und Gruppenschlüssel | Clan und Spieler vor jedem Poll abgleichen. Historisches Rathaus nur behalten, wenn es im betreffenden Turnier erfasst wurde. |
| Leaguegroup | Trophäen, Angriffs-/Verteidigungszähler, pro Kampf Sterne, Zerstörung, Trophäen, Zeitpunkt und Gegner, Gruppenliste | Vorläufige Platzierung anhand eindeutiger Trophäenstände separat vom bestätigten Turnierplatz. Keine Kampf-ID bestätigt. |
| Leaguehistory | Saison, Ligastufe, endgültige Platzierung und Trophäen, Wins/Losses, Sternsumme, individuelles Limit | Historischer Import mit exakt dem verfügbaren Umfang. Der gemessene Endpunkt liefert keine Gruppenschlüssel alter Turniere und keine vollständige Einzelkampfhistorie. |
| Battlelog | Ranked-Kennung, Richtung, Zeit, Ergebnis, Gegner-Tag, Gegner-Rathaus und Dauer | Zusätzliche Details nur bei eindeutigem Match aus Richtung, Zeit, Gegner-Tag, Sternen und Zerstörung. Kein Addieren der Logs. Begrenztes rollierendes Fenster. |
| Ligastufen-Endpunkt | Kennung, Name und Bilder | Kein dort belegtes laufendes Turnierlimit. Grenzen abgeschlossener Turniere stammen aus Leaguehistory. |

Der Saisonfilter verwendet den API-Saisonschlüssel. Bei einem beobachteten Unix-Zeitstempel erscheint das Datum des Saisonbeginns. Top-Prozentwert, Umwandlungstrophäen und konkrete Modifikatoren pro Kampf wurden in den geprüften Antworten nicht beobachtet. Legende I hat einen eigenen Trophäenmodus. Legende II und III werden als Modifikator-Kontext gekennzeichnet. Die absoluten Trophäen verschiedener Modi dienen der Anzeige und Sortierung.

## Trophäen und Stichproben

- Die Trophäensumme eines Turniers kommt aus Clash. Die einzelnen Trophäen werden mit dem gelesenen Vorzeichen gespeichert.
- Bei einem verifizierten abgeschlossenen wöchentlichen Turnier kommen eine verifizierte Deckung von Kampfzahlen und Logs, fehlende Defense-Slots und die Differenz zwischen offiziellen Gesamttrophäen und summierten Kampftrophäen zusammen. Eine positive, plausible Restdifferenz wird gemeinsam als Gutschrift der offenen Slots ausgewiesen. Die API weist die Aufteilung auf einzelne Slots nicht aus.
- Das Referenzbeispiel ergibt 729 Angriffstrophäen plus 263 Trophäen aus 22 Verteidigungskämpfen plus 22 Trophäen Gutschrift bei zwei offenen Slots. Das ergibt 1.014 Turniertrophäen. Die Defense-Bilanz ist 285, der Kampfschnitt ist 263/22 und drei erhaltene Triples ergeben 3/22.
- Jede Quote und jeder Mittelwert verwendet die für diese Kennzahl vorhandenen Kämpfe. Vollständigkeit setzt übereinstimmende API-Zähler und belegte Kampfwerte voraus. Fehlende Werte bleiben unbekannt. Historische Mittelwerte der Sterne können sich auf die offizielle Sternsumme und den bekannten Zähler stützen.

## Clanüberblick und Vergleichbarkeit (ab Cloud v1.73.0, #110)

- Aktuelle Teilnahme ausschließlich anhand der heutigen Clanmitglieder und zeitlich gültiger, aktiver, bestätigter Saison-/Gruppenbelege; Deduplizierung nach PlayerTag, widersprüchliche Gruppen nicht zusammenführen. Fehlende Meldungen sind keine Nicht-Anmeldung. Aktive Kampflimits sind bislang nicht bestätigt.
- Leistungsgruppen nur mit gleicher Woche, Liga, Spielmodus und beiden belegten positiven Kampflimits; mindestens zwei Spieler. Separate gewichtete Stichproben je Kennzahl und Seite, keine Gutschriften als Kämpfe. Bei fehlender vergleichbarer aktueller Gruppe höchstens einen jüngsten angebotenen, vor dem aktuellen Wochenstart beendeten Saisonschlüssel über das bestehende clanprivate RPC lesen. Ohne aktuelle Wochenbindung keine Vorwoche geraten; ohne geeignete Vergleichsgruppe keine weiteren Wochen durchsuchen. Historische Leistung ausdrücklich datiert, getrennt von laufender Teilnahme; nur heutige Mitglieder mit bestätigtem abgeschlossenem Endstand der gewählten Woche.
- Höchste belegte Legenden-Liga nach bekannter Ordnung, sofern alle relevanten Ligen eindeutig zuordenbar sind. Keine abgeleitete Ordnung mehrerer regulärer Ligen; bei unklarer Vergleichbarkeit nur Gruppenergebnis. Gleichstände bleiben gleichrangig, Turnierlinks nutzen Spieler/Saison/Gruppe des dargestellten Stands.
- Gemeinsamer clan-/saisonbezogener Fünf-Minuten-Cache und deduplizierte laufende Anfragen; bewusster Refresh aktualisiert auch den Rückblick, ältere/fehlerhafte Antworten als gespeicherter Stand kenntlich machen. Automatische 60s-Aktualisierung aus; keine Collector- oder RLS-Erweiterung. [Implementierung und Abnahme #490](https://github.com/Smolmig/cwl_planer/pull/490).

### Freigegebene Änderung für #491 (15.12.2026; noch nicht implementiert)

Die vorherigen Regeln dokumentieren den veröffentlichten Stand v1.73.0. Für die Übersicht wird die laufende beobachtete Leistung künftig von strengen Vergleichen getrennt: bereits eine gültige Kampf-Stichprobe genügt; keine Mindestanzahl an Spielern und keine bestätigten Endlimits für deskriptive Werte erforderlich. Gleiche Woche, exakte Liga, Modus, getrennte bekannte/unbekannte Limitprofile; vorhandene getrennte gewichtete Nenner, keine Gutschriften, keine Nullannahmen. Strenge Vergleichs-/Duell-/Spieler-im-Fokus-Gates bleiben unverändert. Standard meistvertretene Liga mit verwertbarer Leistung; andere Gruppen wählbar. Live bevorzugt, ohne Leistung datierter Rückblick; manuelle Pfeilwahl zwischen beiden Wochen, Auswahl bei Refresh schützen. Vorwoche auch bei vorhandener Live-Leistung für Ehrenplatz/Umschaltung über höchstens einen jüngsten angebotenen abgeschlossenen Saisonschlüssel lesen; bestehender Cache, Dedupe, Clanbindung und Fehlerbehandlung bleiben. Ehrenplatz ausschließlich für bestes belegtes abgeschlossenes Ergebnis der nachweislich höchsten Liga, unabhängig von aktueller Auswahl, Gleichstand/Unklarheit nicht erfinden; Datum und Link zur tatsächlich ausgezeichneten Woche, alter datierter Platz bis neuer Endnachweis. Einziger Spieler nur bei nachweislich höchster Liga und belastbarem Endergebnis ohne ungeklärte Konkurrenz. Bei unbekannter Ligaordnung kein globaler Sieger. Konkrete Umsetzung/Abnahme in #110/#491. Keine neue RPC-/Collector-/RLS-/DB-Semantik; nach Umsetzung freigegebenen Ist-Vertrag aktualisieren.

## Betrieb und Wiederherstellung

Der separate Edge-Collector verwendet den bestehenden kurzlebigen Cron-Nachweis. SQL begrenzt die Arbeit auf zwölf fällige Spieler pro Lauf, frische bestätigte Clanmitgliedschaft und einen aktiven Lease. Erfolgreich geprüfte Spieler werden frühestens nach 40 Minuten erneut fällig. Die Cron-Minuten sind gegenüber Grind und dem Haupt-Collector versetzt. Bei HTTP 429 pausiert Ranked für 15 Minuten. Der Collector protokolliert nur technische Status und aggregierte Zähler.

Ein bewerteter Snapshot ersetzt den älteren für dieselbe Kombination aus App-Clan, Clash-Clan, Spieler, Saison, Gruppe und Mitgliedschaftsbesuch. Identische Kampfwerte bleiben einzelne Logzeilen. Unvollständige Antworten überschreiben keine zuvor vollständig erfasste Seite. Zeitlich überlappende Besuche werden im Leseweg nicht addiert. Ein früheres Gruppenlog wird nur mit eigener, noch bestätigter App-Clan-Zuordnung erfasst. Alte API-Turnierresultate ohne Gruppenschlüssel erscheinen als gekennzeichneter historischer Import. Die Browser-App liest über zwei RLS-gebundene Invoker-RPCs, unabhängig vom laufenden Grind. Der Tab lädt beim ersten Öffnen und bei bewusster Aktualisierung. Filterwechsel lesen höchstens je Saison nach.

Backend-Migration zuerst mit deaktiviertem Collector anwenden. Separate Edge Function installieren und den unauthentifizierten Zugriff prüfen. Scheduler installieren. Für einen kontrollierten Start die administrative Zeile in `private.cwl_ranked_collector_control` einschalten. Erst nach geprüften echten Daten veröffentlichen. Rückfallweg ist `enabled=false` in dieser Zeile und bei Bedarf Deaktivierung ausschließlich von `cwl-ranked-tournament-collector` in Cron. Gesicherte Fakten bleiben erhalten.

Das bestehende verschlüsselte Betreiber-Backup enthält alle Tabellen im privaten Schema samt Ranked-Zeilen. Die Sicherungsprüfung erfasst pro Tabelle das COPY-Schema und einen Fingerabdruck im verschlüsselten Artefakt. Für einen Wiederanlauf eines restaurierten Projekts zunächst den Collector deaktivieren und den neuen Scheduler erst nach Prüfung des Zielprojekts aktivieren. Das portable Clan-JSON behält sein bisheriges Dateiformat.


## Umsetzung des Nutzer-Nachtrags in Draft #491

Die freigegebene Änderung oben ist im Draft umgesetzt. Die Leistungsfläche gruppiert beobachtete Kämpfe je Woche, exakter Liga, Modus und Limitprofil, gewichtet die getrennten Stichproben und bindet die gewählte Gruppe an die Leistungswoche. Der Überblick ruft höchstens den jüngsten vom bestehenden RPC angebotenen und zeitlich abgeschlossenen Rückblick über den vorhandenen Lese-Cache ab. Der Ehrenplatz basiert auf der strengen Endauswertung. Bei ausstehender Endauswertung kann der bereits gelesene Ehrenplatz im selben Clan mit dem ursprünglichen Datum sichtbar bleiben. Die unabhängige Prüfung und CI-Nachweise stehen im PR.
