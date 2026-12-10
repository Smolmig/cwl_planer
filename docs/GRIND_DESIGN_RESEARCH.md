# Goldpass Grind: Designvergleich (10.12.2026)
Browser-Basis e31012a0: Public Grind responsive browser UAT 48540653949 erfolgreich (Chromium/WebKit, sechs Viewports 320–3440 px, 50 synthetische Teilnehmer). Vollständiger Regressionstest beim letzten Abruf noch laufend. Kein Live-Event.

## Recherche
- Supercell, https://supercell.com/en/games/clashofclans/blog/news/big-changes-are-coming-to-gold-pass/ — Aufgaben, Reward-Track, Motivation durch erreichbare Meilensteine. Kein Nachbau geschützter Assets, kein falsches Versprechen einer garantierten Belohnung.
- Android Developers, https://developer.android.com/codelabs/adaptive-material-guidance — adaptive Layouts je verfügbarer Breite. Mobile Personal-first, Desktop parallele Detail-/Listenansicht.
- Linear, https://linear.app/docs/board-layout — alternative Listen-/Board-Darstellungen für kompakte Übersicht; keine Rangliste als Teilnahmebedingung.
- NN/g, https://www.nngroup.com/articles/progressive-disclosure/ — selten benötigte Datenaktualität und technische Details erst bei Bedarf.
- WCAG 2.2, https://www.w3.org/TR/wcag/ — Ziel: Status nicht ausschließlich Farbe, ausreichend Kontrast, Reflow, Tastaturbedienung. Noch keine formale Konformitätsprüfung.

## Vergleich
A Gold Track: persönliche Meilensteine, Losstatus und Ziele zuerst, kompakte Mitspieler-Karten. Gut für schnellen Handybesuch; keine übermäßige Gamification.
B Clan Atlas: kühle, dichte Matrix, Werte aller Spieler und Detailansicht nebeneinander; auf schmalen Viewports umbrechen. Sehr guter Vergleich, weniger Eventcharakter.
C Event Hall: warme Gold-/Bronze-Inszenierung, Preis und Eventstatus prominent, ausführlichere Karten. Gute Abschluss-/Ziehungsstimmung, mehr Platzbedarf.
Vorschlag: A als Standard, B als Desktop-Ansichtsoption, C gezielt für Ergebnis/Verlosung. Kein Zwang zu drei parallelen Produktdesigns; nach Nutzerfeedback ein konsistentes System festlegen.
Standalone `grind-design-preview.html` nutzt 12 identische synthetische Spieler, 6 Kategorien, 4 notwendige Kategorien, maximal 2 Bonuslose. Umschaltbar und Spielerwahl/Suche bleibt erhalten; reine lokale Demonstration ohne API und ohne Schreibzugriff. Keine produktive Änderung. Browser-/visuelle Abnahme der Konzepte noch offen.
