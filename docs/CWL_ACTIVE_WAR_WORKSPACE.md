# CWL-Kriegstags-Arbeitsbereich (01.12.2026)
Ausgangsbasis: v1.43.0 / main 0e334939, Mitglieder- und Kaderworkflow #369 gemergt. Priorität Dezember-CWL.
## Erster struktureller Schritt
- Tatsächlich gestarteter, verfügbarer CWL-Krieg: eigene offene Angriffe standardmäßig direkt sichtbar, keine zweite Aufklappaktion. Eigene Teamliste, Gegnerteam und geplante/fixierte Aufstellung per vier klaren Ansichten. Nur der gewählte Inhalt sichtbar; vorhandene Planaktionen erreichbar über Aufstellung.
- Bestehende Angriffsdaten/Zeilen, Vorbereitung, Wechselprüfung, Missed-Review, API-Freshness und Rechte unverändert. Kein Eingriff in Solver, Speicherung oder API. Gespeicherte Daten ausdrücklich gekennzeichnet; unvollständiges Roster bekommt keine scheinbar bestätigte Zahl offener Angriffe.
- Anzeigeauswahl pro Clan/Saison/Krieg im Arbeitsspeicher; Rücksetzen bei Kontextwechsel. Direkter Aktueller-Krieg-Button nur bei eindeutigem frischen API-Krieg. Kein automatischer Sprung weg von einem bewusst gewählten historischen Tag.
- Begrenzte Arbeitsbreite, mobile 44px-Schalter und Zeilen statt Kartenwand. Bisherige Vorbereitung/abgeschlossene Kriege bleiben zunächst in der bisherigen Darstellung.
## Abnahme vor Freigabe
Neue echte Chromium-Browser-Interaktion mit synthetischen 15-Spieler-Angriffsdaten in 320/390/1366/3440px, Arena/Light: offene/alle eigene/gegnerische/Plan-Ansichten, keine sichtbaren Disclosure-Summaries im aktiven Angriffsbereich, kein horizontaler Overflow, 44px-Touchziele, Warnung bei unvollständigem gespeichertem Stand. Noch erforderlich: vollständige Regression, visuelle Abnahme, echte integrierte Refresh-/Rollen-/Kontextprüfung inkl. Vorbereitung und Kriegsende, ggf. Anpassung der Übersicht oberhalb des Tages, Release/Cache-Keys. Keine Produktionsfreigabe in diesem Commit.

## Erweiterung vor Dezember-CWL
- Vorbereitung startet mit Aufstellung und bestehendem Clash-Wechselabgleich; In Clash und Gegner sind eigene direkte Ansichten. Kopieraktion bleibt im Plan sichtbar. Nach Start neuer Phasenstandard Offene Angriffe, nach Ende Unser Team (kein Offen-Tab). Auswahl bleibt je Krieg und Phase erhalten, nicht über Clans/Saisons hinweg.
- Aktueller Krieg und Vorbereitung: separate Schnellwahl außerhalb des auf Mobilgeräten ausgeblendeten Headers; ausschließlich eindeutige frische Runden. 30er-Roster ohne eigenen Scrollcontainer.
- Vorgängercommit e877700: 1089/1089 Regression, alle drei Workflows erfolgreich, Arena-Screenshots bei 320/390/1366/3440 geprüft. Die erweiterte Variante und v1.44.0 benötigen neue CI- und visuelle Abnahme. Reale Dezember-CWL/UAT weiterhin offen.
