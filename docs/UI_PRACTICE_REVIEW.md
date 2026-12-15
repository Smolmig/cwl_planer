# Prüfbericht zur UI-Praxisrunde nach Cloud v1.72.0

Branch `feat/110-ranked-praxis` von main `5fd017a1787170cc990fe4a9fecd0b979e866168`. Der Ausgangsstand enthält die Auftragsdokumentation nach d3b65fe. [Main-Regression](https://github.com/Smolmig/cwl_planer/actions/runs/49482879120) erfolgreich. Die genauen Git-Stände, Commits und Dateien stehen in revisions.txt der Abnahme-ZIP und im Draft. Maßgeblich sind dessen aktueller Head und die zugehörigen Läufe. Der abschließende PR-Kommentar ergänzt diesen Bericht um Zahlen und Links.

## Abschließender Release-Status (15.12.2026)

[PR #490](https://github.com/Smolmig/cwl_planer/pull/490) technisch freigegeben und gemergt. [v1.73.0](https://github.com/Smolmig/cwl_planer/releases/tag/v1.73.0) auf `a6ae2d42eebff8a2aa246188e0801508305654aa`, 13:27:58 MEZ. Integrierter Kandidat d87f4ab: [1429/1429](https://github.com/Smolmig/cwl_planer/actions/runs/49530862105), 10/10 Workflows, 19/19 Jobs; [Main 1429/1429](https://github.com/Smolmig/cwl_planer/actions/runs/49539249710), [Pages](https://github.com/Smolmig/cwl_planer/actions/runs/49539244545) und offizieller Release erfolgreich. Build-Artefakt gegen Merge-Blobs geprüft. Nutzerfreigabe zur nachgelagerten Geräte-UAT ausdrücklich dokumentiert, [#213](https://github.com/Smolmig/cwl_planer/issues/213#issuecomment-7733525637) offen; kein direkter Live-HTTP-/Login- oder echter Geräte-Nachweis. Die folgenden Review-/Codex-Abschnitte sind historische Phasen-Nachweise, keine aktuelle Draft- oder Freigabesperre.

## Unabhängige Delta-Abnahme auf 7f8a386 (15.12.2026)

- Originalregression [1429/1429, 0 Fehler/Skips](https://github.com/Smolmig/cwl_planer/actions/runs/49491982385/job/152360630058), neun Workflows, 18 Jobs unabhängig bestätigt. Delta-ZIP SHA-256 `ff78bf7e6cecb1e1a5bca4d6dc20fd742ee03112188c118c79ce05f8a8a4059c`, Revisionen stimmen; repräsentative neue mobile Chromium-/WebKit- und Desktop-WebKit-Bilder tatsächlich visuell geprüft. Keine neue eigene Browserausführung.
- Fachlogik, Saison-/Clan-Cache, RPC-Lesegrenzen, Stichproben, Liga-/Gruppenspitze und saubere Refresh-Disclosures plausibel; keine neuen blockierenden Codebefunde. Reiner Produktions-Leseabgleich 15.12. bestätigt fehlende laufende Limits und vorhandene vergleichbare Vorwoche (keine Spieler-/Accountdaten publiziert).
- MINOR-Kandidat v1.73.0 wegen neuer eigenständig nutzbarer Clanübersicht. Neuere main-Dokumentation bleibt bei Integration erhalten, Hilfe/Versionsartefakte synchron. Vollständige CI am integrierten Kandidaten erneut erforderlich. Echte iPhone Safari/PWA, Desktop-Praxis, VoiceOver und tatsächlicher Zoom sind **nicht** abgenommen; VERSIONING.md Geräte-Gate vor Merge beachten. Kein Merge/Release/Deployment aus diesem Review.

## Delta nach unabhängiger Prüfung von 4cf715f

[Review 7727244780](https://github.com/Smolmig/cwl_planer/pull/490#issuecomment-7727244780). Dieser Abschnitt ersetzt die Aussagen zur fehlenden Rückblickfunktion und zum Bildumfang im nachfolgenden ursprünglichen Bericht.

- Die aktuelle Woche enthält ausschließlich bestätigte Teilnehmer und Ligen der heutigen Mitglieder. Ohne geeignete Gruppe liest der Überblick über cwl_ranked_overview genau den jüngsten angebotenen, vor dem aktuellen Start beendeten Wochenschlüssel. Gibt es dort keinen Vergleich, folgt keine Suche durch ältere Wochen. Keine Ableitung der Limits aus Zählern. Ohne aktuelle Wochenbindung wird keine Vorwoche geraten.
- completedRanked berücksichtigt nur heutige Mitglieder mit passender Saison, inaktivem Endstand der Phase finished und Beobachtung ab Wochenende bis jetzt. Ehemalige bleiben ausgeschlossen. Die Zahl der Spieler bezieht sich auf die gewählte Vergleichsgruppe, die Nenner auf tatsächlich belegte Kämpfe je Kennzahl. Keine Fortschreibung der alten Werte in den aktuellen Spielerfokus. Synthetischer Prüffall mit zehn Endständen, 24/24 und 231 Angriffen bzw. 217 Verteidigungen.
- Das RPC-Schema liefert keine vollständige Ligareihenfolge. Der bekannte Legendenkatalog und die reguläre Familie aus collector-ranked-snapshot.mjs (tierMode) erlauben die höchste Legende auch neben regulären Ligen. Zwischen mehreren regulären Ligen wird keine Reihenfolge geraten. Bei unklarer Spitze ist nur das beste Ergebnis innerhalb der ausgewählten vergleichbaren Gruppe beschriftet. Gleiche Höchstwerte bleiben gleichrangig. Der Link verwendet Spieler, Saison und Gruppe des angezeigten Stands.
- cwl-stats.mjs teilt den Fünf-Minuten-Cache und laufende Anfragen pro Clan und Saison mit der Rangliste. Manueller Refresh wartet auch auf den Rückblick. Bei Fehlern oder rückläufigen Beobachtungszeiten sind gespeicherte Werte markiert. Leere gültige Antworten ersetzen die Anzeige. Tests decken den Wechsel des Clans bei ausstehender Antwort ab.
- Die Cyber-Felder verwenden Themefarben. Ein sauberes Neuladen derselben Verlosung erhält offene Details anhand von Zusammenfassung und ggf. Spieler-Tag, Fokus und Scrollposition. Es werden keine Eingabewerte zurückgeschrieben.
- Reproduktion mit WIDTHS=320,390,1366 node scripts/ui-practice-review.cjs . review/chromium-after --delta und entsprechend CWL_TEST_BROWSER=webkit. Vorher mit einem Export von 4cf715f und --before. Die neue ZIP cwl-ui-review-delta enthält nur die betreffenden Ansichten, Messprotokolle und Git-Revisionen. 320-ranked zeigt den Kontrast, 390/1366-overview die Trennung, 390-leader und 390-stale den Rückblick sowie 390-cwl-disclosure und 390-grind-disclosure die geöffneten Details. Uhr und Bezeichnungen im Fixture sind synthetisch. Die vollständige Ausgangsgalerie bleibt im [Original-Lauf](https://github.com/Smolmig/cwl_planer/actions/runs/49487065209).

## Ursprüngliche Änderungen und Prüfpunkte auf 4cf715f

|Bereich|Code und Ergebnis|
|---|---|
|A #110|cwl-ranked-view.mjs und cwl-ranked.css trennen die Zeile in zwei native Buttons. Name mit Person öffnet Profil, Kontext und Kennzahlen mit Pfeil öffnen Turnier. Rückkehr über Tag, Saison, Gruppe und Bildschirmposition. Fehlendes Ziel fällt bei Turnierrückkehr auf Suche zurück.|
|B #110|cwl-stats-analysis.mjs und cwl-stats-workspace.mjs bilden die aktuelle Woche ab. Auswahl nur zwischen vergleichbaren Gruppen. Bei zu wenig Evidenz bleiben Teilnahme und Ligen sichtbar. Die Hilfe steht in cloud-app.html.|
|C #110 #226|cwl-stats-workspace.css und cwl-stats.mjs vereinheitlichen mobile Border-Box, Höhe, Schriftfamilie, Padding, Ausrichtung, native Select-Darstellung und Pfeil. In Chromium waren zuvor bereits 44 px messbar. Die native Optik in Safari bleibt eine plausible Ursache. Detailtext zum Datenstand ist aufklappbar. Warnungen und Fehler bleiben direkt sichtbar.|
|D #489|cwl-live.mjs und cloud-app.html blenden nur die Leiste des bestätigten Clan-Kontexts bei Pause oder Rückblick aus. Übergang, unbekannter Zustand und lokale Planung behalten ihren Status. #407 bleibt separat.|
|E #118 #424|cwl-activity-campaign-view.mjs und cwl-goldpass-view.mjs verwenden im privaten Bereich den gemeinsamen Ring mit einer Statusmeldung. Refresh zeigt den Ring im Button. Die explizite Verwerfung ungespeicherter Entwürfe bleibt bestehen. Ein fehlgeschlagener CWL-Abruf verwirft wie bisher die Serverbestätigung.|
|F #110 #213|Gemeinsamer manueller Refresh mit den bestehenden Scope-, Versions- und Fehlerprüfungen. Rückkehrfokus nach DOM-Ersatz berücksichtigt die Spieleridentität. Keine Historienkorrektur aus #468.|
|G #46|Nur Analyse des bestehenden Meldelinks, siehe unten.|

### Fachliche Grenzen

Der Vertrag in supabase/migrations/20261211210946_ranked_tournament_statistics.sql (cwl_ranked_overview und cwl_ranked_player) liefert pro Spieler einen bevorzugten Stand. active bindet Saison, Gruppe und Mitgliedschaftsbesuch. currentRanked schneidet diese Zeilen mit den aktuellen Mitgliedstags. Es verlangt aktive Phase, Gruppe, bei vorhandenem Status ok und belegte Beobachtung ab Saisonbeginn bis jetzt. Das aus der API gelesene Wochenintervall läuft nach sieben Tagen aus. Ein Kalenderdatum allein aktiviert niemanden. Die jüngste gültige Woche zählt, pro Tag nur der neueste Beleg. Widersprüchliche Gruppen desselben Spielers bleiben außen vor. Keine historische Ersatzwoche.

Die Zahl mit Angriff ist separat. Ein bestätigter Teilnehmer mit null Angriffen zählt mit. Fehlende Beobachtungen belegen weder Abmeldung noch Inaktivität. Ein vollständiger Prüfnenner und eine unabhängige Anmeldeliste fehlen. Die Mitgliederzahl dient nur als Kontext. Beispiel der Testdaten mit 52 Mitgliedern und 46 bestätigten Teilnehmern in zwei Ligen bedeutet sechs ungeklärte Fälle.

cohorts trennt Saison, exakte Liga, Modus und beide positiven Limits. Mindestens zwei verschiedene Spieler je Vergleich, größte passende Gruppe zuerst. rankedSamples gewichtet je Seite nach tripleSamples, starSamples und destructionSamples. 1/1 und 3/9 ergeben 4/10 oder 40 %. Zwei belegte Sternwerte hätten unabhängig davon den Nenner 2. Unbekannte Werte erscheinen als Strich. Gutschriften sind keine Kampfbelege. Der normalisierte Collector trennt sie schon vor der Projektion.

**Wesentliche Einschränkung** — collector-ranked-snapshot.mjs übernimmt maxBattles nur aus passender abgeschlossener Historie. Aktive Stände haben derzeit typischerweise keine Limits. Daher sind laufende Vergleichswerte und Spitzenreiter mit diesem Vertrag regelmäßig offen. Die Bilder overview mit belegten Limits demonstrieren den bedingten Fall mit synthetischen Eingaben. partial zeigt den sicheren Rückfall. Separat zu entscheiden wäre eine autorisierte Quelle für laufende Limits, vollständige Abdeckung und eine versionierte Ligaordnung. Kein Rückschluss aus absolvierten Kämpfen.

Bei mehreren Ligen ist nur die bekannte Legendenreihenfolge I vor II vor III hinterlegt, entsprechend dem vorhandenen Katalog und den Modusgrenzen. Keine Sortierung nach ID oder Alphabet. Nur wenn die höchste Liga vollständig in eine vergleichbare Gruppe fällt und Aktivität sowie alle Gesamttrophäen belegt sind, gewinnt das eindeutige Maximum. Bei Gleichstand, unbekannter Ordnung oder inkompatiblen Limits bleibt die Spitze offen. Platz bzw. berechneter Gruppenrang ist Kontext. Der Link öffnet die konkrete vorläufige Spielerwoche.

## Abnahmematrix

Stand der lokalen Prüfungen. Die CI-Zuordnung für den finalen Head im PR ergänzt diese Tabelle. Bestanden gilt für die beschriebenen Testbedingungen. Keine Freigabe für echte Geräte oder Produktionsdaten.

|ID|Status|Nachweis und Prüfumfang|
|---|---|---|
|A1|bestanden|cloud-ranked-browser und ui-practice-review, Enter/Space und Touch in drei Modi, Profil und direkte Details, keine verschachtelten Buttons|
|A2|bestanden|Historienfilter und Suche inkl. fehlerhaftem Refresh in cloud-ranked-browser, Scroll- und Fokusrückkehr nach Wechsel von Zeile 26 auf 28 durch Refresh im Browservergleich, Profilrückkehr in stats-workspace-browser|
|B1|bestanden|ranked-clan-overview, 54 Mitglieder mit Duplikaten, fremdem Tag, Gruppenwiderspruch und alter Saison|
|B2|bestanden|ranked-clan-overview und partial, unbekannte Limits, Ablauf und Einzelstand|
|B3|bestanden|ranked-clan-overview, stats-analysis und ranked-statistics, getrennte Nenner und Gutschriften|
|B4|bestanden|ranked-clan-overview sowie Link zur höheren Liga im Browservergleich, Gleichstand und unklare Rangfolge|
|C1|bestanden|Chromium, sechs Tabs auf 13 Breiten, zusätzlich Profil bei 390/1366/3440. Prüfskript misst Eingaben, Selects und Tabs, keine pauschale Aussage über sämtliche OS-Auswahltexte|
|C2|bestanden|Wiederholte native Auswahl mit Fokusprüfung am 390er Touch-Viewport und bestehende Datums-/Zeitfeldtests. Tatsächliches iOS-Wheel, VoiceOver und Pinch-Zoom auf Gerät nicht möglich|
|C3|bestanden|390-players nach manuellem Refresh, lokales Chromium 156 von 139 auf 91,375 CSS-px, identische 216 Kriege|
|D1|bestanden|pause und cwl-plan-postseason-tabs-browser, Rückblick mit und ohne normalen Krieg|
|D2|bestanden|Wiederkehr des Status bei neuer Saison, ergänzende Lifecycle-/Planregression. Keine vollständige visuelle Kreuzkombination aller Rollen, Größen und Rundenzahlen|
|E1|bestanden|cwl-goldpass-loading, cwl-goldpass-view, cwl-activity-campaign-view und Browserbilder der langsamen Antworten und Fehler|
|E2|bestanden|Verzögerte Antwort, Doppelklickschutz, Kontextverlust und Refresh beider Verwaltungen in lokalen Fixtures|
|E3|bestanden|Ring im Arena- und hellen Theme, reduzierte Bewegung per emulierter Medienabfrage. Weitere Themes stichprobenartig im Statistiklauf|
|F1|bestanden|Manueller Refresh in sechs Tabs und offenem Turnier, stats-workspace-browser für Profil, Pagination und Filter, cloud-ranked-browser für veraltete Antworten|
|G1|bestanden|buildBugUrl und reportBugBtn statisch und über abgefangenes window.open mobil und Desktop. Kein Versand|

### Reproduktion und Bildindex

Node 22, jsdom 27 und Playwright 1.56.1 wie in regression.yml. Vollständige Regression mit `node --test tests/*.test.cjs`. Ergänzende Workflows für Statistics WebKit, Ranked und Goldpass. Browsernachweise mit `WIDTHS=390,1366,3440 node scripts/ui-practice-review.cjs /pfad/zur/basis vorher --before` sowie `node scripts/ui-practice-review.cjs . nachher`, jeweils auch mit `CWL_TEST_BROWSER=webkit`. Nur lokale App-Ressourcen, Cloud-Synchronisation ersetzt, Daten und verzögerte Antworten synthetisch. Die Testuhr richtet sich nach dem Lauf. Keine Produktionsanmeldung. Die sieben privaten Referenzen dienten ausschließlich zur Sichtprüfung.

Im ZIP zeigen chromium.html und webkit.html die Bildpaare mit benanntem Prüfbereich. Die externen, rein dekorativen Rathausbilder sind im isolierten Lauf deaktiviert. Im ZIP stehen je Engine die Verzeichnisse before und after mit identischen Dateisuffixen. Mit der Breite als Präfix sind folgende Stellen zu vergleichen.

|Bild|Vergleichsbereich|
|---|---|
|players|Kopf bis zur ersten Tabellenzeile, Zeitraum, Suche und Sortierung|
|ranked, profile, detail|Name links, Kennzahlen/Pfeil rechts bzw. darunter, Dialog und Zielseite|
|overview, partial|Ranked-Bereich, Verteilung, Stichproben, Spitzenlink bzw. unvollständige Woche|
|pause|Zwischen Clan-Krieg und Rückblick|
|grind-initial, cwl-initial, jeweiliges refresh und error|Verwaltungsinhalt und Aktualisieren-Button|
|sidebar, reflow|Eingeklappte Navigation und halbierter CSS-Viewport als 200-%-Reflow-Näherung|

Breiten in CSS-px 320, 360, 390, 430, 768, 1024, 1100, 1280, 1366, 1440, 1920, 2560 und 3440. Messprotokolle je Engine enthalten Höhe, Überlauf, niedrige Controls und Abweichungen. Die 44-px-Grenze wird mobil bis 430 geprüft. Bei Desktop sind kompaktere Controls zulässig. Der erste CI-Bildlauf auf 69ab57d meldete bei 320 px eine Abweichung zwischen Zeitraum und CWL. Die Tabs haben dort jetzt eine eigene Zeile. Die Ranglistenfilter für Saison und Sortierung nutzen bei sehr geringer Breite je eine volle Zeile. Die visuelle WebKit-Kontrolle zu c14b9d2 zeigte zusätzlich eine Kollision im berechneten Gruppenrang. Das Label steht nun separat über dem Wert. Die Detailprüfung misst alle sechs Werte auf Überlauf. Keine echte Safari-/PWA- oder physische Zoomabnahme.

## Problem melden

Der aktuelle Link öffnet ein vorausgefülltes GitHub-Issue mit Titelpräfix, Beschreibungs- und Reproduktionsplatzhaltern. Bereits die URL enthält App- und Formatversion, Profilzahl, aktive Teilnehmer, Fixspieler, Kriegsgröße, Tage und vollständigen User-Agent. Dadurch gelangen Daten in Verlauf und ggf. Protokolle. Ein GitHub-Konto und aktives Absenden sind nötig. Der Planer erhält keine Zustellbestätigung. Bei öffentlichem Issue sind Inhalt und GitHub-Identität öffentlich. #489 belegt eine erfolgreiche Nutzung, keine allgemeine Zustellgarantie.

Kurzfristig empfehle ich eine Vorschau mit Titel und Beschreibung, öffentlichem Ziel und Hinweis auf Anmeldung und Absenden. Nur freiwillige Angaben zu Version, Ansicht und grober Geräteklasse. Keine Zähler, Tags, Rohdaten oder vollständigen Browserkennungen. Kopieroption bei blockiertem Fenster. Geschätzt ein bis zwei Entwicklungstage inklusive Tests.

Nach Produktentscheidung wäre ein privater Dialog sinnvoll. Diagnose standardmäßig aus, genaue Vorschau und Einwilligung, Quittung mit Vorgangsnummer erst nach bestätigter Speicherung, Retry mit Idempotenzschlüssel. Authentifizierte Nutzer sehen ausschließlich eigene Meldungen, Bearbeitung nur für explizit berechtigten Support. Serverseitige Autorisierung, Längenlimits, Rate-Limits, sichere Textausgabe, Protokollierung ohne Freitext, Löschfrist und Sperren gegen Spam, Fremdzugriff und Duplikate. Keine Anhänge zum Start. Geschätzt fünf bis acht Entwicklungstage inklusive Rollen- und Sicherheitstests nach Klärung von Zuständigkeit und Aufbewahrung. Bestehende Dialog- und Bestätigungsmuster nutzbar. Keine gemeinsame Inbox oder Berechtigungen mit privaten Grind-Meldungen #448/#466.

## Prozess, Sicherheit und nächste Entscheidung

Die fünf Repo-Skills wurden in dieser Cloud-Sitzung nicht automatisch angeboten. Die SKILL.md-Dateien unter .agents/skills wurden manuell gelesen. cwl-project-review für Basis, offene Drafts und Issue-Abgrenzung, cwl-visual-qa für Gerätebreiten und Bildvergleich, cwl-independent-review für eigenen Gegencheck von Datenvertrag und Tests, cwl-database-safety für die Prüfung der Lesegrenzen und cwl-release für die Übergabe. Das ersetzt keine unabhängige Abnahme. Lokaler WebKit-Download blockiert, deshalb getrennte CI-Prüfung. Keine gemessene Zeitersparnis.

Kein Zugriff auf produktive Nutzerdaten, keine Migration, keine Änderungen an RLS, Rollen, Collector, 60-s-Automatik, Solver, Eventregeln oder öffentlicher Grindseite. Keine echte Meldung oder Ziehung. #121 bleibt unverändert. Kein Merge, Tag, Release oder Deployment.

Empfehlung MINOR wegen neuer rückwärtskompatibler Clanübersicht und Navigation. Vor einer Freigabe die unabhängige Diff- und Bildprüfung, reales iPhone in Safari und PWA, native Picker und Zoom, Screenreader, laufende Abdeckung und reale Limits mit autorisiertem Lesestand prüfen. Hilfe gegenprüfen, Update-Verlauf um Navigation, Datenbasis, Pause und Lader ergänzen. Version, Datum, Importparameter der geänderten Module, CSS-Links und Service-Worker-Cache gemeinsam erst im freigegebenen Release-Schritt prüfen.
