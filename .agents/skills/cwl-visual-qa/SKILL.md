---
name: cwl-visual-qa
description: Verify CWL Planer UI and UX changes with real browser screenshots, responsive layouts, interactions, accessibility and approved design references.
---

# Visuelle Prüfung

Projektabgleich zuerst. Lies docs/UX_DESIGN_PRINCIPLES.md, docs/COPY_STYLE_GUIDE.md und die aktuelle bereichsspezifische Referenz. Für öffentliche Grindseite insbesondere docs/GRIND_OBSIDIAN_ACCEPTANCE.md und docs/design/grind-obsidian-v4.1-reference.html; Mitglieder-Design ist allgemeine App-Referenz, Grind ist eigener freigegebener Stil. Neuere konkrete Nutzerkorrekturen haben Vorrang. Kein ungefragtes Redesign.

1. Repräsentative echte Browseransicht mit realistischen synthetischen Daten starten. Vorher/Nachher möglichst gleiche Inhalte, Viewport, Theme und Zustand. Aktuelle Route und vorhandene Fixtures/Browser-Tests über die einschlägigen Workflows in .github/workflows/ ermitteln (Grind, Statistik, Mitglieder, Strategie oder Import). Keine parallele Test-App, wenn die echte Route testbar ist.
2. Standardgrößen 320/390/430 mobil und 1366/1440 Desktop; Tablet 768/1024, 1920/2560/3440 sowie Zoom bei relevanter Layoutänderung. Keine pauschale Streckung aller Bereiche. Chromium und WebKit, relevante Themes und Rollen. Nur tatsächlich ausgeführte Kombinationen als geprüft melden.
3. Screenshot tatsächlich betrachten: Hierarchie, lesbare Zahlen/Einheiten, horizontales und vertikales Clipping, sinnvoller Platzverbrauch, Touch-/Fokusziele, sticky Header, Dialoge, lange Namen, Lade-/Leer-/Fehlerzustände. Visuelle Abnahme nicht allein aus DOM-Assertions ableiten.
4. Interaktionen prüfen: Filter/Suche/Pagination, Fokus, Scroll, Eingaben, Profile und Auswahl beim Refresh; native mobile Selects/Datumsauswahl, Tastatur, Reduced Motion, 200%-Zoom. Keine echten Eventaktionen, Clan- oder Planänderungen als Test.
5. Evidenz im PR: Gerät/Browser, Größe, Zustand, Screenshotpfad, Ergebnis und offene Fälle. Öffentliche Screenshots nur mit synthetischen oder dafür freigegebenen Daten. Emulation und echtes iPhone/Android/PWA klar unterscheiden.

## Ergebnis

Wenige repräsentative Bilder und konkrete Befunde statt einer großen Menge redundanter Screenshots. Geräte-/Live-Abnahme im passenden Issue und #213 offen halten, wenn nicht tatsächlich durchgeführt.

Für schreibende Testinteraktionen nur die kanonische GitHub-Testseite bzw. isolierte lokale Fixtures nutzen; niemals die Live-App als Testdatenbank verwenden.
