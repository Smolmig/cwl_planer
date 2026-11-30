# Grundlegender UX-Neuentwurf – Mitglieder und Kaderplanung
30.11.2026, Nutzeraufnahmen 3440×1380 (Desktop und mobile Emulation, je ca. 41 s). Desktop 6s Kartenwand; 12–24s extrem verteilte Formulare; 30s schmale Ergebnisliste. Mobil 6–18s überhohe Karten; 24–30s sequentielle lange Kaderansicht. v1.42.0 war ein technischer Layout-Patch, aber kein ausreichender Informationsarchitektur-Entwurf.
## Recherche
- https://www.nngroup.com/articles/data-tables/ — ausgerichtete Zeilen für Vergleich, nicht Karten.
- https://www.nngroup.com/articles/progressive-disclosure/ — sekundäre Daten erst bei Bedarf.
- https://www.nngroup.com/articles/content-dispersion/ — große Breiten begrenzen und sinnvoll gruppieren.
- https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines — zusammenhängende Toolbar und Zeilenexpansion.
- https://www.w3.org/WAI/WCAG22/Understanding/reflow — Reflow bei 320 CSS px; keine verlorenen Aktionen.
- https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum — ausreichende Zielgrößen, hier wichtige Aktionen 44 px.
## Implementierung
Eigener Branch auf v1.42.0. Zeilenliste mit identischen bestehenden Inputs, ausgerichteten Desktop-Spalten, kompakter mobiler Kurzansicht und Details auf Abruf. Kein neuer Speicher-/Schreibpfad; Datenqualität sichtbar; Quellen/weitere Kennzahlen bei Expansion. Sichtbare Arbeitsbereiche Mitgliederliste/Kaderplanung, nur bei verfügbarem Kaderkontext, Rückkehr über Namen im Ergebnis oder Tab. Kaderkonfiguration als begrenzte Feldgruppen links, Ergebnis rechts, auf Mobil gestapelt. Keine neuen Modell-/DB-/Berechtigungsänderungen.
## Abnahme
55 Spieler, 320–3440 CSS-px, Dark/Arena und Light, Desktop echte Zeilen statt Karten und begrenzte Breite, mobile Zeilenhöhe, keine abgeschnittenen Namen/Overflow, unveränderte Sortierung/Schreibpfade. Kader Tabwechsel und Kontextwechsel. Neue CI und tatsächliche Screenshot-Abnahme noch offen. Weitere appweite Screens (Plan, Einsätze, Mehr) sind separat zu überarbeiten; keine Produktivfreigabe dieses Entwurfs.

## Flacher Ablauf statt verschachtelter Panels
Erster Stand 567638f: 2/3 CI grün, Regression 1087/1088; einziger Fehler: deaktiviertes content-visibility:auto für große Listen. Paint-Skipping wiederhergestellt, kompakte intrinsische Höhe. Ein Spieler gleichzeitig geöffnet (auch Desktop); Cloud-Tagesregeln in der einzigen Detailebene direkt sichtbar, keine zweite Aufklappaktion. Kaderplaner im Mitgliederbereich jetzt drei direkt erreichbare Schritte Konfiguration, Teilnahme, Ergebnis: Teilnahme ersetzt Form/Ergebnis, Ergebnis nach Berechnung automatisch aktiv; auf Mobil ersetzt Ergebnis das Formular, auf Desktop bleibt die Konfiguration daneben. Ergebnisliste sofort sichtbar, keine zweite Disclosure-Aktion. Kein verschachtelter Scrollcontainer. Entwurfsantworten bleiben beim Schrittwechsel, Kontextwechsel/Invalidierung wie bisher. Legacy-Plan-Host behält seine bestehenden Disclosure-Pfade. Integrierter Chromium/WebKit-Test prüft echte Navigation, Auswahl, Berechnung, sofortige Tabelle, mobile Sichtbarkeit und Screenshots (390/1440). Noch keine neue CI oder visuelle Abnahme, kein Release.
