# CWL Planer – dauerhafte UI/UX-Leitlinien

**Status:** Verbindlicher Projektstandard für neue Features, Änderungen und Reviews. Stand: 18.12.2026 (Zielbild, noch nicht implementiert).
**Gilt für:** gesamte Cloud-App (Plan, Mitglieder, Einsätze, Statistik, Mehr, Konto, CWL-Saison & Archiv), lokale Offline-PWA, Smartphone und Desktop, Gold-/Dark-/Light-Themes. Abweichungen nur mit bewusstem und dokumentiertem Grund.

Für alle nutzerseitigen Texte zusätzlich [Textstandard und laufendes Audit #226](COPY_STYLE_GUIDE.md) beachten: Titel, Status, Button, Leer-/Fehlerfall, Hilfe und Mobile/A11y separat prüfen.\n\n## Der Merksatz

> **Zeige das Wichtige zuerst, gruppiere mit Abstand statt mit Kästen, und ändere niemals ungefragt das, womit jemand gerade arbeitet.**

## Bereichsspezifische Designreferenzen

**Nutzerentscheidung 18.12.2026 (#46):** [Obsidian Gold V4.1](GRIND_OBSIDIAN_ACCEPTANCE.md) mit [Original-HTML](design/grind-obsidian-v4.1-reference.html) ist künftig die gemeinsame visuelle Grundlage der gesamten App: modularer Shell-/Komponentenaufbau, Graphit/Gold, abgestimmte Animationen/Effekte, Dunkel/Hell/System. Die bestehende Mitgliederansicht bleibt Referenz für Informationsdichte und Arbeitsabläufe, nicht für den alten Theme-Bestand. Keine schematische Übertragung der öffentlichen Event-Layoutstruktur oder ungeprüfte Änderung fachlicher Funktionalität. V2/V3 historische Entwürfe; #431 weiterhin für Grind-Details. Schrittweise Migration, echte Browser-Screenshots, Reduced Motion, Fokus/Touch/Contrast und Performance; erst nach Präferenz-/Funktionstest alte Themes ablösen. #46 führt Navigation/Scope; #356 Gast-/Offline-Ablösung. Noch nicht umgesetzt.

## Ergänzung 11.11.2026: Clankrieg und Alltag zwischen den CWLs

- **Das aktuelle Ereignis gewinnt:** Nach der CWL zeigen wir den Rückblick mit maximal drei direkt erkennbaren Reitern. In der normalen CW-Vorbereitung bleibt der alte Rückblick geöffnet; mit dem ersten echten Kampftag rückt der **normaler CW** nach oben, der vorherige Rückblick ist optional aufklappbar.
- **Besitzer einer API-verknüpften Cloud** sollen keine manuell zu startende CWL sehen: offizielle Saisonkennung statt Datumsannahmen, Archiv mit belegten unvollständigen Ergebnissen vor sicherem neuen Zyklus. Ohne berechtigten Owner darf die App einen Cloud-Zyklus nicht vorgeben; Offline bleibt bewusst manuell.
- **Textprüfung bei jedem Feature:** Sichtbare Hauptüberschriften und Aktionen brauchen Alltagssprache, nicht Codewörter, Privatszenarien, API-Datenqualitäts- oder Release-Begriffe. Erklärung der Berechnung gehört hinter Hilfe/Info. Niemals offiziell nicht verfügbare Clash-Metriken wie `Most Heroic Attack` als echten API-Wert ausgeben.

## Verbindliche Designreferenz seit 02.12.2026: Mitglieder v1.44.3

Der Nutzer hat den aktuellen Mitglieder-Tab ausdrücklich als solide Designbasis für weitere App-Bereiche bestätigt. Die bewährten Aufgaben-/Listeninteraktionen bleiben erhalten; die ausdrücklich am 18.12. gewählte neue visuelle Basis und modulare Architektur haben Vorrang vor alten Themevorgaben.

- **Anwendungsfall zuerst:** Mitglieder, Einsätze, Teilnehmerlisten, Archivlisten und vergleichende Statistiken verwenden ausgerichtete, kompakte Zeilen. Kriegstag-Workflows erhalten phasengerechte direkte Ansichten; Einstellungen und Konfigurationen zusammenhängende Feldgruppen, Diagramme dort, wo sie Erkenntnis liefern. Nicht jede Seite zwanghaft in eine Mitgliederliste verwandeln.
- **Eine primäre Aufgabe je Ansicht:** kompakte Aktionen/Filter, klare aktive Ansicht, kein verschachteltes Fenster-in-Fenster, keine inneren Scrollflächen. Sekundäre Informationen erst beim Öffnen einer einzelnen Detailebene; echte separate Aufgaben über Tabs oder Unteransichten.
- **Vergleichbarkeit:** gemeinsame Spalten, ein primärer Wert, eindeutige Einheit, Name vollständig lesbar. Keine redundanten Badges oder standardmäßig aufgeblähten Erklärungen. Ausnahmehinweise (z. B. Basis: RH18 + 19) nur wenn tatsächlich relevant; neutral bei reinen Datenhinweisen.
- **Responsive:** Desktop/Ultrawide sinnvoll für parallele Information verwenden, Eingabefelder und lange Texte begrenzen. Mobil kompakte vollständige Zeilen, mindestens 44px für wichtige Aktionen, keine horizontalen Überläufe oder abgeschnittenen Namen.
- **Wiederverwendung statt Sonderdesign:** bestehende Typografie, Theme-Tokens, Button-/Filter-/Tab-/Disclosure-Muster verwenden. Grün/Orange/Rot ausschließlich semantisch, kein neuer flächiger Kartenstil.
- **Abnahme:** repräsentative echte Browser-Screenshots bei 320/360/390/430 (Smartphones), 768/1024 (Tablet bzw. schmale Fenster), 1100/1280/1366/1440/1920 (normale Laptops/Desktops) und 2560/3440 CSS-px (große Monitore), Dark/Light plus Theme-Stichproben, realistische Inhalte, Scroll-/Fokus-Erhalt und Touch/Tastatur. Layoutwechsel nach tatsächlich verfügbarer Inhaltsbreite, auch bei geöffneter/geschlossener Seitenleiste und Zoom, nicht allein nach der Monitorgröße. Bei Listen mit vergleichbarer Informationsdichte gelten die Mitglieder-Referenztests als Mindeststandard; abweichende Anwendungsfälle mit eigenem begründetem Layout-Gate. Keine Verschlechterung der bereits bestätigten Mitgliederansicht.

Referenz: [Neuentwurf der Mitglieder/Kaderplanung](ROSTER_WORKSPACE_REDESIGN.md), [responsive Abnahme](MEMBERS_RESPONSIVE_WORKSPACE.md), PR #370/#371/#372/#373. Das Nutzerfeedback ist eine Designfreigabe der aktuellen Mitgliederansicht, keine pauschale Abnahme aller App-Bereiche.

## Ergänzung 03.12.2026: laufende CWL

- Kriegstage: Gruppenstand direkt erreichbar; Vorbereitung mit einer gemeinsamen markierten Aufstellung (15 tatsächliche Spieler, rote Auswechselkacheln, grüne Statusanzeige, Einwechselspieler in der Kurzliste und Popover), keine redundante Wechsel-Unteransicht.
- Planungsmodus: eigener direkter Arbeitsbereich; Freigabe/Vorschläge ausschließlich in Mitglieder. Desktop: kompakte Navigation, schmale Informationsspalte und parallele Hauptfläche für den tatsächlichen Kriegstag; Modusfelder sinnvoll begrenzen statt volle Breite. Mobile einspaltig. Bei temporär fehlender Live-Bestätigung Einstellungen sichtbar lassen, aber Änderungen/Berechnung sperren. Rollen-/Speicherregeln unverändert.
- 2.0 (Oliver 24.12.2026, 11:08Z, nach Sicht der Testseite): „CWL aktuell“ steht im Plan ganz oben. Planungsmodus und Planfreigabe gehören zu den Mitgliedern (Kader), der Plan zeigt nur noch, welcher Plan gilt. Am Vorbereitungstag stehen unter „Aufstellung“ immer die Spieler; wer raus soll, hat wie in LIVE nur einen roten Rahmen und rote Statuszeile (keine rote Fläche, Oliver 24.12. 11:30Z), Antippen zeigt die Einwechselspieler in einem Fenster über den Kacheln (wie LIVE, Oliver 24.12. 11:32Z; nichts verschiebt sich). Ersetzt für 2.0 die Festlegung vom 22.12. (strategischer Planer als Teil der Planansicht).

## 1. Informationsarchitektur & Navigation

- Täglich relevante Aktionen und aktuelle CWL-Informationen gehören in den zugehörigen Haupt-Workflow. Seltene Verwaltung, historische Daten, Import/Export und Kontoeinstellungen gehören unter „Mehr“.
- Ein Feature hat **einen primären Einstieg**; Duplikate in mehreren Menüs nur bei echtem, belegbarem Bedarf. Beispiel: aktuelle CWL-Saison unter „Plan“, alte Saisons unter „Mehr → CWL-Archiv“.
- Haupttabs bleiben stabil; Unterseiten führen mit einem klaren Zurück-Ziel dorthin zurück, von wo sie sinnvoll geöffnet wurden. Keine unerwarteten Sprünge im Scrollbereich.
- Relevante Statuswerte (z. B. aktiver Tag, tatsächlich spielende Teilnehmer, Datenstand) sichtbar und verständlich, nicht hinter generischen „Aktionen“ verstecken.

## 2. Visuelle Hierarchie: Flächen statt Kartenstapel

- **Standard für lange, gleichartige Daten: Liste, Tabelle, Zeilen + Trennlinien.** Keine Karte um jede Zeile. Nutze großzügige Abstände, Überschriften, Schriftgewicht und wenige dezente Trennlinien für Hierarchie.
- **Karte nur dann**, wenn ein inhaltlich eigenständiges, gemischtes Objekt oder ein fokussierter Dashboard-KPI wirklich als Gruppe wirken soll. Vermeide insbesondere „Karte > Karte > Karte > Karte“ und einheitliche Rahmen für alles.
- Pro Seite möglichst nur **eine starke Container-Ebene**. Untergeordnete Runden/Teams/Spieler erhalten eher Zeilen und subtile Trenner; einzelne Highlights über schmale Akzente statt vollflächige Dekoration.
- Nutze das Gold-Theme als kontrollierten Akzent, nicht als überall sichtbare Einfassung. Klare Kontraste und Lesbarkeit in allen Themes sind wichtiger als Zierlinien oder Hintergründe.
- Maximal zwei bis drei sichtbare Hierarchieebenen in einer Ansicht; bei tieferem Detail besser eine Unteransicht/Disclosure verwenden.

### Semantische Schriftfarben – appweit (27.11.2026)

- Nutzerpräferenz: positive Ergebnisse und erfüllte Kriterien in dezentem Grün, Handlungsbedarf in hellem Orange, ernsthafte Warnungen oder Konflikte in Rot. Nur gezielt an passenden Stellen, insbesondere Plan, Mitgliederform, Einsätze, Statistik, Goldpass, Clanverwaltung und Einstellungen.
- Gemeinsame Theme-Tokens `--green`, `--amber`, `--red`; für neue einfache Status-Texte `.semantic-text[data-tone="positive|warning|negative"]` verwenden. Arena-Warnton #ffd39a, Dark #ffda94, Cyber #ffe0a3; auf hellen Hintergründen ausreichend dunkler Orange-Ton statt Pastellschrift. Gold bleibt der Marken-/Navigationsakzent, nicht die universelle Warnfarbe.
- Farbe unterstützt die Bedeutung, ersetzt niemals die eindeutige Beschriftung. Fehlende oder unbestätigte Daten neutral darstellen; keine positiven/negativen Tatsachen aus Unsicherheit ableiten. Geschlossene Fälle neutral. Vorschläge bleiben Vorschläge. Normale Auswahl-/Navigationselemente nicht nach Rot/Grün einfärben.
- Bevorzugt nur den Status oder relevanten Wert einfärben, nicht die ganze Spielerzeile. Dezente Hintergrundfläche nur für wirklich relevante Konflikte/Handlungsbedarf; kein zusätzlicher Kartenstapel. Kontrast für normale Schrift mindestens 4,5:1 gegen die tatsächliche Oberfläche in allen Themes.
- Bei jeder passenden UI-Überarbeitung vorhandene Statusdarstellungen daran angleichen, ohne Zahlen, fachliche Bewertung oder Rechte zu verändern. Kein blindes globales Umfärben dekorativer Diagramme oder bestehender Kategorien. Bestehende Warn-Tokens profitieren bereits von der helleren Palette; einzelne Altansichten separat prüfen.

### Einstellungs-Unterseiten: ein Rahmen genügt (05.11.2026)

- Desktop: Einstellungs-Unterseiten dürfen **einen gemeinsamen ruhigen Inhaltsrahmen** haben; innere Gruppen mit Weißraum oder feinen Trennlinien, nicht mit weiteren Karten.
- Smartphone: Dieselben Inhalte **ohne äußeren Rahmen**, mit klaren Überschriften, guter Lesbarkeit und ausreichend großen Touch-Flächen.
- Gold und Cyberpunk dürfen responsive Regeln nicht durch alte Theme-Spezifität überschreiben. Versionshinweise sind normale Inhalte statt einer Karte in der Karte.
- Installationsanleitungen für iPhone, Android und Desktop jederzeit anwählbar, unabhängig vom besuchten Gerät; keine aufdringliche Installationsmeldung.

### CWL-Sternenziel und unverbindliche Empfehlungen (05.11.2026)

- **8 Sterne** sind die offizielle Grenze für die **volle reguläre Ligamedaillen-Belohnung**, nicht für den zusätzlich verteilten Anführerbonus.
- Im Live-Plan nur aus den tatsächlichen, aktuellen CWL-Angriffen abgeleitete Sterne zeigen; fehlende, doppelte oder alte Daten nicht als 0 oder garantiert interpretieren. Mehrfach angegriffene Gegnerbasen ohne sichere Zuordnung als Unsicherheit behandeln.
- Künftige Einsätze ermöglichen maximal drei weitere Sterne je Angriff, keine sichere Prognose. Konkrete Tauschtage nur bei von Clash bestätigter Vorbereitung zeigen; bei unbekanntem Kriegstag keine scheinbar ausführbare Wechselanweisung. Für exakte Einsatzziele, Fix, Muss, Raus, gespielte und laufende Kriege **keine Änderung oder Vorschläge gegen harte Regeln**.
- Sternenziel-Hinweise bleiben **read-only** und erhalten geöffneten Zustand bei Live-Refresh. Automatische Umverteilung, Stärkeprofile und Ziel-RH-Prognosen nur im separat getesteten Experiment.
- Zurück-Schaltflächen für „Mehr“-Unterseiten bleiben in der Regel unter der Überschrift links. **Explizite Ausnahme:** „Clan & Konto“ erhält gemäß Nutzerpräferenz den Zurück-Button auch mobil **rechts oben**, ohne Titel-Überlappung und mit mindestens 44 px Touchfläche.

### Vergessene Angriffe: Datenqualität statt Schein-Nullen (05.11.2026)

- Versäumte Angriffe nur als exakte Zahl aus **vollständigem** Kriegs-Roster/Attack-Log oder vollständigem Missed-Log präsentieren; bei Teilimporten ist die Zahl eine **Untergrenze**.
- Vor allem CWL-Historien mit fehlenden historischen Aufstellungen dürfen bei einem Spieler, zu dem kein Angriff dokumentiert ist, **nicht** automatisch „0 verpasst“ anzeigen. Auch die Sortierung nutzt bestätigte Untergrenzen.
- CW und CWL **getrennt** nach Quellenabdeckung darstellen; 30/30 vollständige normale CWs bleiben exakt, selbst wenn 21 von 22 CWL-Tagen keine vollständigen Aufstellungen haben.
- Information dezent als Text unter den Statistik-KPIs und im bestehenden Spieler-Feld, nicht als zusätzliche Karte. Hinweise bleiben auch mobil lesbar; keine unnötige Änderung der 3★-/Ø-Sterne-Auswertung.

### Transparente Leistungsanalyse bei kleinen Stichproben (05.11.2026)

- Die **letzten sieben Angriffe** sind eine schnelle historische Vorschau, aber für eine belastbare aktuelle CWL-Stärke zu wenig: keine automatische Rangliste aus diesem Wert ableiten.
- 30 Tage gleiches Rathaus und 90 Tage zeitgewichtete gleich-RH-Angriffe nur als **Beobachtungswerte** anbieten, inklusive CW/CWL-Anteile, effektiver Stichprobe, konkretem Zeitraum und Datenqualität. Mehr Daten sind nicht automatisch bessere Daten.
- **Gleiches RH ist nicht dasselbe wie Mirror oder gleiche Baseausbaustufe**; fehlt die Position, nicht „Gegenüber“ behaupten. Sonderfälle Cleanup, gerushtes RH, neue Meta und fehlende Roster später getrennt erfassen.
- Vergessene Angriffe zählen in eine unabhängige Zuverlässigkeitsbewertung, **nicht** als künstliche 0★ in eine HitRate. Importoberflächen nennen tatsächliche Anzahl versäumter Angriffe und Log-Zeilen separat.
- Technisch beobachtete Quoten niemals als individuelle Erfolgswahrscheinlichkeiten oder Basis für automatische CWL-Wechsel verkaufen, bevor **chronologische Backtests** Gewichte und Kalibrierung nachgewiesen haben.
- Die neue Analyse unter bestehenden Statistik-Inhalten als **einzige ausklappbare, rahmenlose Gruppe** platzieren; Mobile und alle Themes auf horizontale Überläufe prüfen.

### CWL: offene und verpasste Angriffe sind Hinweise, keine Strafen (05.11.2026)

- Während eines laufenden Krieges **offene Angriffe in der letzten Stunde** im Live-Plan anzeigen, nur mit frisch abgerufenen, vollständig zugeordneten Roster-Tags und gültiger Endzeit. **Vor Kriegsende niemals „verpasst“ behaupten**; ein Angriff fünf Minuten vor Schluss ist weiterhin möglich.
- Erst bei bestätigtem abgeschlossenen Krieg mit vollständigen eigenen und gegnerischen tatsächlichen Aufstellungen, Endzeit und API-Stand „verpasst“ ausgeben. Fehlende Daten nicht als Spielerfehler interpretieren.
- Nach Kriegsende Hinweis auf notwendige **manuelle Entscheidung vor dem nächsten Krieg**. Keine automatische Pause, keine unerbetene Änderung von Tagesregeln, Einsatzzielen, Fix-Status, gespielten Tagen oder Aufstellungen. Clanwechsel und Saisonwechsel dürfen Hinweise nicht übernehmen.
- Die App kann nicht selbst einen Spieler in Clash entfernen. Aktualisierung im offenen Browser ca. alle fünf Minuten, **keine garantierte Push-/Hintergrundüberwachung**; für kurzfristige Entscheidungen aktiv frisch laden. Ein später gemeldeter Angriff löscht den offenen Hinweis bei der nächsten erfolgreichen Abfrage.
- Warnungen nicht als Pop-up oder weitere Kartenwand anzeigen, sondern dezent im bestehenden CWL-Überblick. Vervollständigter Krieg kann zur bereits bestehenden Archiv-/Missed-Statistik beitragen, ist aber keine automatische Disziplinarmaßnahme.

## 3. Verhalten und Aktualisierungen: Kontext erhalten (HARTE REGEL)

- **Auto-Refresh darf niemals geöffnete Bereiche schließen.** Bewahre expandierte Saison-, Runden-, Team-, Filter- und Einstellungsbereiche mit **stabilen fachlichen Schlüsseln** (Clan + Saison + Tag + Spieler bzw. vergleichbare ID).
- Während einer Aktualisierung dürfen **Scrollposition, Fokus, Auswahl, eingegebene Formulare, aktive Tabs, Suchtext und offene Menüs** nicht ohne notwendige Benutzeraktion verloren gehen. Kein Ganzseiten-Reset nur für einen neuen API-Wert.
- Bei Live-Updates **inkrementell DOM/Knoten aktualisieren**; wenn ein Rerender unumgänglich ist: vorher UI-State sichern, nachher synchron wiederherstellen. Kein flackernder „Lädt …“-Ersatz für bereits sichtbare Inhalte. Eine dezente `zuletzt aktualisiert`-Angabe reicht meistens.
- Bei bewusstem Clanwechsel/Saisonwechsel darf der sichtbare Kontext kontrolliert zurückgesetzt werden, aber fremde alte asynchrone Antworten dürfen niemals im neuen Clan erscheinen.
- Abgeschlossene CWL-Kriege, tatsächlich gestartete Tagesaufstellungen und bereits bestätigte Daten sind nicht von vorläufigen API-Antworten zu überschreiben. Quellen/Zustände sauber trennen.
- Nicht automatisch im Hintergrund navigieren oder Scrollposition zurücksetzen. Bei laufender Interaktion **keine überraschenden Strukturänderungen**.
- Beim Austausch langer Listen den sichtbaren Datensatz über eine **stabile ID als Scroll-Anker** erhalten (nicht pauschal dieselbe Pixelposition oder automatisch die erste Zeile anzeigen). Nur für echte Hintergrund-Updates; bewusste Filter/Sortierung darf das Ergebnis passend neu positionieren.
- **Statistik-Tabs haben getrennte Datengrundlagen:** Clanüberblick nutzt alle gespeicherten abgeschlossenen CW/CWL-Kriege; freie Spielerstatistik benutzt die dort explizit gewählte Kriegsmenge, Form 30/90/180 Kalendertage, Vergleiche und Verlauf jeweils ihre eigenen Filter. Nie in einem unabhängigen Tab von „oben ausgewählten Kriegen“ sprechen. Bei null Kriegen einen neutralen Leerzustand statt einer leeren Ausfallaufzählung zeigen.
- **Mitgliederliste bei Realtime-Nachladen (08.11.2026):** Beim gleichen Cloud-Clan offene Spielerdetails, Filter und Tastaturfokus behalten. Ein sichtbarer fokussierter Spieler ist der primäre Scroll-Anker, sonst eine stabile Mitglied-ID am sichtbaren Listenanfang. Niemals beide gegensätzlich scrollen; bewusstes Suchen und Sortieren bleibt normal. Auch Namens-Bearbeiten und lesende Viewer-Details prüfen.
- **Statistik-Spielerzeilen:** Beim tatsächlich geänderten Ergebnis eines Nachladens offenen Detailzustand, Tastaturfokus und den obersten sichtbaren Spieler über den normalisierten Player-Tag erhalten. Keine Scroll-Korrektur beim aktiven Suchen, Filtern und Sortieren; bei Clanwechsel private alte Zeilen sofort entfernen.
- **Statistik-Rathausvergleich (08.11.2026):** Das Detail „Weitere Rathaus-Kombinationen und Sternverteilungen“ muss bei same-clan-Datenupdates offen, per Tastatur fokussiert und an seiner Leseposition bleiben, wie die vorhandenen Spielerduell-Details. Bewusste CW-/CWL- oder Zeitraumfilterwechsel dürfen nicht an alte Scrollpositionen gebunden werden.
- **Verlauf & Kriege: Datumsformate (08.11.2026):** Die Zeitachse muss die Intervallart sofort erkennbar machen. Tagesansicht österreichisch `TT.MM.JJ`, Wochenansicht ausdrücklich `KW NN/JJ` mit ISO-Kalenderwochenjahr (auch am Jahreswechsel), Monatsansicht `Mon JJ` mit deutschen/österreichischen Monatsnamen. Tooltips und Verlaufstabelle mit vollständigem Datum bzw. KW-Beginn. Die zugrunde liegenden UTC-Perioden, zeitlichen Abstände, Lücken und Zähler nicht verändern; keine abgeschnittenen ISO-Werte wie `11-03` ausgeben.
- **Statistik-Vergleiche und Kriegsverlauf:** Bei einem tatsächlichen Daten-Reload desselben Clans offene Sternverteilungs- und Zeitraum-Details samt Tastaturfokus auf ihrem `<summary>` erhalten. Bei langer Kriegsliste die erste sichtbare Karte anhand des stabilen `war_key` als Anker verwenden, selbst wenn neue Kriege oberhalb eingefügt werden. Nur Daten-Updates verankern; manuell geänderte Spieler, Kriegsart, Zeitraum und Trendkennzahl dürfen normal navigieren.
- Ein Overlay wie die Einstellungen darf beim Öffnen und Schließen die Scrollposition des darunterliegenden Haupttabs nicht verändern. Mobile Bottom-Navigation und Desktop-Sidebar geometrisch unterscheiden.

- **Statistik-Herkunft als progressive Information (08.11.2026):** Im Clanüberblick KPIs, Kriegsumfang und Missed-Abdeckung sofort zeigen; längere saisonale Erklärungen in ein natives Disclosure statt zusätzliche sichtbare Karte. Touchhöhe mindestens 44 px, Open-State bei Reload behalten, bei Clanwechsel/Leerzustand leeren. Selbst kompakte Hinweise zu `mind.`/`k. A.` müssen klarmachen, dass eine unbestätigte 0 unbekannt ist. Diagrammlegenden erklären Daten, nicht Themes.

- **Fünf Statistik-Tabs (08.11.2026):** Bei maximal 720 px fünf eindeutige Einstiege in zwei ausgewogenen Reihen (3 + 2) statt 2 + 2 + 1; am Desktop fünf gleichmäßige Spalten. Jede aktive oder inaktive Tab-Schaltfläche mindestens 44 px hoch, Fokusmarkierung, deutliche aktive Auswahl und umbrechende lange Namen. Tab-/Panel-Zuordnung und Filter müssen bei Datennachladung erhalten bleiben; keinen unnötigen horizontalen Tab-Scroller einführen.

- **Statistik-Anzeigenamen vs. unveränderliche Angriffsidentität (09.11.2026):** Aktuelle Clanmitglieder sollen in Spielerstatistik, Spielerform und Duellen denselben **aktuellen Namen** aus ihrem gewählten Clanprofil erhalten; Suche/Sortierung folgen der Anzeige. Frühere Mitglieder behalten belegte historische Angriffsnamen. Nur Anzeige, niemals historische `attacker_name`-Rohdaten, Clanzugehörigkeit, Player-Tags oder Trefferquoten umschreiben.
- **Freie Spielerstatistik: abgeschlossene Kriege (09.11.2026):** Bei „Alle CWs“ nicht `Bis zu all` anzeigen. Ausgewählte und gesamte Kriegsanzahl verwenden exakt dieselbe abgeschlossene Kriegsgrundlage wie die eigentlichen Quoten: keine unfertigen API-Kriege im Nenner. Bei null abgeschlossenen Kriegen den Leerzustand erklären statt Datumsstriche oder künstliche 0-%-Werte zu erzeugen. Keine Filterkopplung an eigenständige Spielerform.
- **Spielerform Datenlücken (09.11.2026):** Ein aktuelles Clanmitglied mit gültigem Player-Tag bleibt auch ohne dokumentierten Angriff in der Formliste; die Quote ist unbekannt, niemals 0 % oder „0 von 0“ und beweist keinen verpassten Angriff. Aktuelle Namen kommen ausschließlich aus dem gewählten Cloud-Profil, frühere Spieler sind gekennzeichnet. Gleich-RH-Datenlücken und Stichproben bleiben sichtbar. Hintergrund-Reload desselben Clans erhält einen stabilen Player-Tag als Leseanker, bei bewusstem Filtern/Sortieren oder Clanwechsel nicht verankern.
- **Spielerform Mobile-Bedienung (08.11.2026):** Zeitraumwahl (30/90/180 Tage) auch bei 320 px in lesbarer 13-px-Schrift statt mit 11 px; bei Bedarf Texte umbrechen lassen, Zusatzzeile 12 px und ausreichend große Schaltflächen. Form-/Vergleichsfilter mindestens 44 px hoch. Im Status Zeitraum, belegte gleich-RH-Spieler und Sortierbezug in Alltagssprache nennen; die Datenmengen-Grenzen und genaue Methodik gehören in den vorhandenen aufklappbaren Erklärungsteil. Die 3★-Quote bleibt mit Stichprobe verknüpft, Listenplätze sind keine verifizierte Stärke.

- **Vergleiche mit zwei Spielerseiten (08.11.2026):** CW-/CWL-Zeilen dürfen Prozentwerte nicht nur über ihre Position den darüberliegenden Spielerkarten zuordnen. Kennzeichne die Spielerköpfe als A/B und verwende direkt über den Zahlen eine leicht lesbare dreispaltige Kopfzeile `Kriegsart / Spieler A / Spieler B`, die in allen Breakpoints **dieselbe Grid-Aufteilung** wie die Datenzeilen nutzt. Eine zusätzliche Karte ist nicht nötig; für Screenreader Spielerseite, Kriegsart und Wert gemeinsam benennen. Lange Spielernamen sauber umbrechen lassen, 44-px-Details und Fokus bei Reload bewahren.

- **Statistik → Verlauf & Kriege auf Mobilgeräten (08.11.2026):** Eine 3-Spalten-Tabelle mit Zeitpunkten und Prozentwerten plus Angriffszahl darf unter 320–430 px **nicht** die ganze Seite horizontal verbreitern oder zu 10-px-Superskripten zusammengedrückt werden: separate, keyboard-fokussierbare Scrollregion mit beschriebenem Zweck; 12-px-Tabellenüberschriften, 3 lesbare Spalten und echte Angriffszahlen. Beim gleichen Clan-Daten-Reload Fokus und horizontale Scrollposition erhalten; absichtliche Trendfilterwechsel nicht verankern. Kriegskarten und Angreifer-/Gegnerangaben brauchen auf Mobilgeräten eigene Zeilen statt nebeneinander gequetschter Flexkinder; lange Ingame-Namen stets vollständig umbrechen. Große Einzelangriffsdaten weiterhin erst durch Aufklappen montieren, Desktop-Zweispalten-Darstellung beibehalten.

- **Einsätze → Spielertage (08.11.2026):** Das Namensfeld ist ein echter Ein-/Ausklappbutton und muss den aktuellen Zustand sowohl über `aria-expanded` als auch im sprechenden/Tooltip-Label eindeutig („anzeigen“ / „schließen“) ausdrücken. Nur ein tatsächlich geöffneter Tagesbereich erhält eine eindeutige `aria-controls`-Referenz. Bei Smartphones einschließlich Querformat und Breiten bis 699 px mindestens 44 px Touchfläche; Fokus und Such-/Filterzustände bei UI-Refresh bewahren. Öffnen darf die Planungsberechnung oder die gespeicherten Einsätze **nicht** verändern.

## 4. Progressive Offenlegung mit Gedächtnis

- Die zuerst sichtbare Zeile beantwortet den primären Bedarf (z. B. Runde, Gegner, Sterne, Status). Details wie einzelne Spieler und Angriffe nur bei explizitem Aufklappen.
- Zusammenklappbare Bereiche haben verständliche Labels, passende Chevron-Drehrichtung, ausreichend große Touch-Flächen und Tastaturfokus. **Geöffnet bleibt geöffnet** bis der Nutzer es selbst schließt oder bewusst die Datengrundlage wechselt.
- Wenn möglich offene Unterbereiche (z. B. Team in Runde 1) auch bei Refresh erhalten. Beim nächsten aktiven Aufruf kann Zustand innerhalb der laufenden Ansicht beibehalten werden; persistente Speicherung nur, wenn explizit sinnvoll.

## Installierbarkeit und Startziel (Cloud / Offline strikt trennen)

- Cloud und lokale Offline-PWA sind **zwei unterschiedliche Installationsidentitäten**: Cloud-HTML verlinkt `cloud-manifest.webmanifest` mit `id` und `start_url` auf `./cloud-app.html`; lokales `index.html` verlinkt ausschließlich `manifest.webmanifest` mit `start_url: "./"`.
- Installations-Hinweise müssen klar sagen, welche Variante geöffnet wird. **Nicht** zwei HTML-Einstiege mit demselben Manifest verknüpfen. Android Chrome/Firefox Home-Screen-Verhalten testen.
- Bestehende installierte Startbildschirm-Icons ändern sich nicht automatisch bei einem Manifest-Fix; kein automatisches Entfernen des Offline-Caches oder fremder lokal gespeicherter Profile. Bei manueller Deinstallation vorher Backup empfehlen.
- **Installieren ohne Nerven:** Unter „Mehr“ jederzeit eine plattformgerechte Anleitung anbieten, statt auf jedem Seitenaufruf ein Popup zu erzwingen. iOS kann `beforeinstallprompt` nicht; Safari benutzt „Teilen → Zum Home-Bildschirm hinzufügen“. Kleine Hinweise nur in passendem Kontext und mit dauerhaft speicherbarer Ablehnung.
- Native installierbare Android-Browser-Prompts nicht durch ein eigenes `preventDefault()` unterdrücken. Bereits installierte App via `display-mode:standalone` bzw. `navigator.standalone` erkennen und Installationshinweis ausblenden.

### Spielerstärke und Statistik: erst Evidenz, dann Einordnung (05.11.2026)

- **Einfach statt pseudoexakt:** 3★-Quote bedeutet reale Dreier pro durchgeführtem Angriff; direkt daneben Attack-Zahl und betrachteten Zeitraum zeigen. **2/2 = 100 %** ist keine starke Leistungsevidenz. Rot/Grün darf aus der Rohquote keinen fertigen Leistungsrang suggerieren.
- **Vergleichbares von Rohdaten getrennt halten:** Die Form betrachtet ausschließlich dokumentierte Angriffe gegen dasselbe RH. Das unterscheidet nicht automatisch Base-Stärke, Rush-Base, Mirror, Cleanup oder Erstangriff.
- **Zuerst 30-Tage-Quote, 90-Tage-Trend und Zahl der Fälle.** Datenqualität direkt am Spieler in Alltagssprache („Wenig Daten“, „Erste Tendenz“, „Mehr Vergleichsdaten“), nicht als internen `n_eff`-Fachwert oder 0–100-Score.
- **Unvalidierte Siegerdarstellungen vermeiden:** Keine „Bester Spieler“-Krone, keine objektive Spielerqualität, keine ungeprüfte Erfolgswahrscheinlichkeit. Eine vorläufige Vergleichssortierung muss als solche erklärt sein; bei zu kleiner/alter Stichprobe nicht ranken.
- **Methodik optional:** Wilson-Untergrenze, Effektivstichprobe, Quellen, CW/CWL-Anteile und Ausnahmen im zugänglichen Detailbereich; Hauptansicht bleibt ohne Fachsprache lesbar.
- **Unvollständige Historie:** Verpasste CWL-Angriffe nur mit nachweisbar vollständigen Aufstellungen und Missed-Logs als exakt ausgeben. „Unbekannt“ ≠ „0“. Exporte bei Bedarf gezielt von ClashPerk anfordern, nie pauschal historische Lücken auffüllen.
- **UI-Tests:** 320/390/430/768/1366 px, Gold/Dark/Light/Cyber, Textauswahl und offene Details bei Refresh. Rohstatistik und Formvergleich bleiben unterschiedliche Kennzahlen und dürfen sich nicht durch unklare Filter beeinflussen.

Weitere Fachreferenzen:
- [Nielsen Norman Group – Data Tables: Four Major User Tasks](https://www.nngroup.com/articles/data-tables/) (relevante Werte leicht finden und direkt vergleichen)
- [Office for National Statistics – Showing Uncertainty in Charts](https://service-manual.ons.gov.uk/data-visualisation/guidance/showing-uncertainty-in-charts) (bei zu großer Unsicherheit nicht scheinbar präzise vergleichen)
- [Government Analysis Function – Testing Dashboards for Design and Accessibility](https://analysisfunction.civilservice.gov.uk/policy-store/data-visualisation-testing-dashboards-for-design-and-accessibility/) (Daten, Metadaten und Qualität klar trennen)

## 5. Mobile zuerst, Desktop gezielt erweitern

- Smartphone zuerst testen: 320, 375/390, 430 px und iPhone Safari. Dazu Tablet/Browserspanne und 1366+ px Desktop.
- Kein horizontaler **Seitenscroll** durch Tabellen; breite Tabellen dürfen in ihrem eigenen Container horizontal scrollen. Lange Clannamen lesbar halten; Sterne/Zahlen mit tabellarischen Ziffern.
- Bedienelemente mit ausreichend großen Treffflächen (Richtwert rund 44 × 44 CSS-Pixel für wichtige Touch-Aktionen), erkennbarem aktivem Zustand und klaren Beschriftungen.
- Desktop nutzt verfügbaren Platz, z. B. Sidebar, sinnvoll breitere Spalten und weniger unnötige Karten; nicht einfach ein hochskaliertes Mobil-Layout.
- Animationen kurz, funktional und reduzierbar via `prefers-reduced-motion`. Kein ruckeliger Full-List-Rerender bei jedem Poll.
- **Low-End-Performance:** Lange Spieler- und Statistiklisten ohne teure Einzelkartenschatten, fixierte Verlaufshintergründe oder nicht notwendige Whole-List-Rerender; nur Elemente im sichtbaren Bereich zeichnen, wenn dies die Scrollposition nicht verschlechtert.
- Geschlossene Historien-/Detailbereiche erst beim aktiven Öffnen mit vielen Einträgen füllen; Filter und Live-Updates verwenden unveränderte DOM-Zeilen und Berechnungen möglichst wieder.
- Regressionen synthetisch in 320/390/1366px prüfen; reale schwache Büro-PCs und iPhone Safari bleiben ein separater Praxistest, nicht durch synthetische FPS-Versprechen ersetzen.

### Aktions-Typografie und Touch-Flächen (05.11.2026)

- **Statistik-Zeilen (Nutzerentscheidung 15.12.2026):** Dezente gemeinsame Zeilenhervorhebung, einzelne Namen und Aktionen (Info, Verlauf, Turnierpfeil) bei direktem Maus-Hover durch Akzentfarbe hervorheben. Keine zusätzlichen Unterstriche oder unteren Zierlinien in diesen Zeilen. Eindeutige Fokusumrandung bei Tastatur, erkennbarer Aktivzustand und semantische Button-/Touch-Bedienung bleiben. Keine pauschale Entfernung der Unterstreichung echter Textlinks in anderen Bereichen.

- Lesbare **Textschaltflächen** als Standard: mobile wichtige Aktionen ungefähr **13–14 CSS-px**, Hauptnavigation möglichst **11–12 CSS-px** statt unter 10 px; Desktop-Sekundäraktionen mindestens 13 px, sofern Platz vorhanden.
- Nicht einzelne Buttons auf 9–10 px schrumpfen, nur damit ein langer Text in eine Zeile passt: natürliche Mehrzeiligkeit, flexible Breite und `min-width:0` verwenden. Bei Bedarf zwei Reihen statt gequetschten Labels.
- Primäre Touch-Targets in Hauptabläufen ca. **44 CSS-px** hoch; bewusst kompakte Badge-/Info-/Icon-Elemente und kurze Querformat-Ansichten nicht pauschal aufblasen.
- Bei Anpassungen Nav-Labels, CWL-Tagesaktionen, Mitgliederaktionen und Statistik-Kontrollen zusammen prüfen (320/375/390/430 px; Gold, Cyberpunk, Hell/Dunkel) und Desktop-Sidebar unverändert funktional lassen.
- Typografie getrennt von dekorativen Zierelementen testen: nur tatsächlich klickbare Aktionsbeschriftungen priorisieren, nicht KPI-/Tabellen-/Statuswerte.

## 6. Texte und Zustände

- Deutsche, kurze, klare Begriffe für Clanmitglieder ohne Entwicklerwissen. Benenne die **Wirkung** einer Aktion („Wechseltext kopieren“) statt generischer interner Begriffe („Abgleich kopieren“).
- Datenherkunft und Status sichtbar unterscheiden: „Clash · Aufstellung fix“, „Läuft“, „Vorbereitung“, „Archivierter Plan · nicht mit Clash bestätigt“.
- **Unbekannt ≠ 0**. Keine fiktiven Sterne, Platzierungen, Kriegsresultate oder Spielerleistungen.
- Gute Empty States mit Ursache und nächstem sinnvollen Schritt; keine Dauer-Fehlermeldung beim normalen Laden.
- Farben unterstützen die Bedeutung; nicht allein auf Grün/Rot/Gold verlassen. Status zusätzlich als Text.

## 7. Cloud, Sicherheit und Datenpflege

- Beobachter dürfen lesen, **nicht bearbeiten**; gesperrte Aktionen gar nicht anbieten oder eindeutig deaktivieren. Keine UI-Aktion auslösen, die nur wegen RLS mit Fehler scheitern kann.
- Keine ungeprüfte Datenmutation im Zuge eines reinen UI-Redesigns. Laufende CWL-Pläne, Fixspieler, Freigaben, Archive und Accountdaten sind tabu, sofern nicht ausdrücklich beauftragt.
- Auth, Clanwechsel, Speicherung, RLS und Automatik unabhängig testen. Reconnect/Refresh darf Nutzerinteraktionen nicht zurücksetzen.

## 8. Verbindliches UX-Review vor jedem Merge

1. **Warum ist dieses Element hier?** Operativer Inhalt versus Verwaltung; keine doppelten oder versteckten Einstiege ohne guten Grund.
2. **Ist der Rahmen nötig?** Wenn ein Abstand, Abschnittstitel oder Trenner genügt: Rahmen entfernen.
3. **Was passiert beim Live-Refresh?** Offene Details, Tab, Filter, Fokus und Scroll bewahren; Testfall mit geöffneter mehrstufiger Ansicht.
4. **Kann ein Beobachter dies sicher sehen?** Rollencheck, keine versteckten Schreibaktionen.
5. **Passt es auf 320–430 px und Desktop?** Keine abgeschnittenen Namen/Zahlen, sauberer Gold-/Dark-/Light-Kontrast.
6. **Versteht es jemand ohne App-Vorwissen?** Präzise Texte, verlässliche Zustandslabels, klares Feedback.
7. **Sind Daten und Planung geschützt?** Kein ungeplanter Reset, keine neuen Sync-Schreibfehler.
8. **Gibt es einen passenden Regressionstest?** Layout, Navigation, API-Zustände und UI-State nach Hintergrundrefresh.

## Referenzen und Herleitung

Dies sind praktische Designprinzipien für *unsere* App, kein wörtlicher Abdruck externer Richtlinien:

- Apple Human Interface Guidelines – [Lists and Tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables): textlastige Daten als scannbare Reihen/Tabellen, klare Hierarchie und Feedback.
- Apple Human Interface Guidelines – [Design](https://developer.apple.com/design/human-interface-guidelines): klare visuelle Hierarchie, plattformgerechte Bedienung.
- [Queensland Government Design System – Cards](https://www.design-system.health.qld.gov.au/components/card/tabs/overview): Karten für eigenständige Inhalte, nicht als Ersatz für geordnete Tabellen und zusammenhängende Texte.
- [Nielsen Norman Group – Accordions](https://www.nngroup.com/articles/accordions-on-desktop/): progressive Offenlegung bewusst und mit verständlicher Struktur einsetzen.

**Dieses Dokument ist bei jeder künftigen GitHub-/Supabase-/UI-Entwicklungsrunde vor dem Umbau zu berücksichtigen.**


## 9. Wartungspflichten, Sprachen und Designstandard (09.11.2026)

- **Hilfe ist ein Release-Artefakt:** Jede Funktionsänderung – neue Funktion, umbenannter Button, geänderte Rolle, Statistikdefinition, Filter, Fehlerfall oder Navigation – gegen die sichtbare Hilfe-Seite und Tooltip-/Info-Texte prüfen. Betroffene Hilfetexte **im selben PR** aktualisieren oder ausdrücklich „unverändert und geprüft“ in der PR-Checkliste bestätigen. Mindestens Cloud und separate Offline-Funktionalität differenzieren. Vollständiger Bestands-Audit offen in [#46](https://github.com/Smolmig/cwl_planer/issues/46).
- **Deutsch bleibt Standard:** Künftige englische App-Sprache in [#177](https://github.com/Smolmig/cwl_planer/issues/177). Nach Einführung müssen **sämtliche** neuen/geänderten UI-Texte einschließlich Hilfe, Fehlern, Tooltips, Accessibility und Datum/Zahl-Format in **DE und EN gleichzeitig** gepflegt werden; vor Einführung alle neuen Texte bereits lokalisierbar planen. Keine Nutzer-/Clannamen automatisch übersetzen.
- **Gold ist das gewünschte Default-Theme:** für neue/noch nie ausdrücklich gewählte Theme-Präferenzen nach [#46](https://github.com/Smolmig/cwl_planer/issues/46). Bestehende Auswahl anderer Themes niemals überschreiben; Frischstart, Reload, PWA, Gast/Cloud und Offline prüfen. Dies ist **bis zur Implementierung nur eine Anforderung**, keine Behauptung über den aktuellen Default.
- **Ein einziges Cloud-App-Backup** in [#178](https://github.com/Smolmig/cwl_planer/issues/178): interne automatische Sicherungen sind Technik/Recovery; für Nutzer genau eine **vollständige** Cloud-App-Backup-Datei (inkl. Mitglieder, Pläne, CWL-Archive, Statistiken, Kriege/Angriffe und Einstellungen) plus ein korrespondierender kontrollierter, idempotenter Restore. Kein separates Statistik-Backup, kein zweites generisches Cloud-Importmenü. Offline behält **Einzelprofil-/Alle-Profile-Backup und -Import**. Berechtigungen, Multi-Tenant-/RLS-Schutz, Herkunft und Datenabdeckung bleiben erhalten.
- **Statistikberichte ≠ Backup:** [#176](https://github.com/Smolmig/cwl_planer/issues/176) erlaubt anschauliche, filterbare und teilbare Berichtsexporte sowie spezialisierte **ClashPerk-Originaldatenübernahme für Erstnutzer**; letzteres ist kein zweiter Restore. Berichte sind nicht als vollständige Datenbank-Rohdatenbackups zu verkaufen.

## Semantische Hinweise (Nutzerwunsch 26.11.2026)
Dezente rot/grün getönte Statusflächen mit kleinem Warnsymbol bzw. Haken und explizitem Titel. Theme-Textfarbe, keine bloße Farbcodierung, keine Kartenstapel. Nur echte Konflikte, belegte positive Ergebnisse und handlungsrelevante Empfehlungen hervorheben. Kontrast, mobile Umbrüche und WebKit prüfen.


## Nicht blockierende Ladezustände (Nutzerwunsch 03.12.2026)
- Gemeinsames ruhiges, themeabhängiges Bewegungsmuster für längere Abrufe/Berechnungen; Status in der betroffenen Ansicht, ohne weitere Karten oder Modal-Overlays. Reduced Motion respektieren. Bei einer sicheren Erstinitialisierung oder einem tatsächlichen Clanwechsel darf das bestehende Tenant-Sicherheitsgate bleiben.
- Echte Phasen und empfangene Mengen anzeigen, z. B. geladene Kriege/Angriffe; keine erfundenen Prozentwerte, keine nicht beobachteten Serverphasen. Wartezeit auf ein Serverergebnis ist keine nachgewiesene aktive Berechnung.
- Gleicher Clan: vorhandene gültige Daten, Eingaben, Navigation und Fokus während einer Aktualisierung erhalten. Fehler und Offline klar vom laufenden Abruf unterscheiden; manuelle Wiederholung anbieten, ohne parallele Schreibvorgänge auszulösen.
- Fachlich identische Eingaben wiederverwenden; Cache-Schlüssel und verspätete Antworten an Benutzer/Clan/Rolle/Revisions-/Saisonkontext binden. CPU-intensive Vorschau außerhalb des UI-Threads berechnen. Änderungen an tatsächlichen Regeln, Gegnern und Nachweisen weiterhin berücksichtigen.
- Releaseprüfung: lange Antwort, Fehler, schneller Clanwechsel, doppelter Klick, Reduced Motion, mobile und Desktop-Ansicht. Kein automatischer Fortschritts- oder Auth-Sicherheitsverlust zugunsten einer schöneren Animation.
