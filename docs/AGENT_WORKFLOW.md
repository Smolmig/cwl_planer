# Agenten-Workflow, Modellwahl und Kontingenteffizienz

Stand 18.12.2026. Nutzerentscheidung: Jede vorbereitete Entwicklungsübergabe enthält neben Prompt und ggf. ZIP eine passende Empfehlung für Umgebung, Modell und Denkstufe. AGENTS.md bleibt verbindlich. Diese Seite ist der einzige gepflegte Index für Agenten-Workflow, Modellwahl, Plugins und Skills; keine zweite Roadmap und keine neuen Freigaberechte.

## 1. Umgebung nach Aufgabe

| Umgebung | Bevorzugte Aufgaben | Grenze |
| --- | --- | --- |
| ChatGPT-Projektchat | Ideen, Feedback, Produktentscheidungen, Planung, unabhängige Abnahme, geeignete kleine Korrekturen | Werkzeug-/Testfähigkeit prüfen; kein fehlender Zugriff als Erfolg |
| Claude Code | Bevorzugte Umsetzung im Quellrepo, Branch/Draft-PR, Tests und dokumentierte Nacharbeit | Initial ohne Produktionscredentials/Merge/Release; tatsächliche GitHub- und CI-Rechte prüfen |
| Codex | Alternative Umsetzung, bestehende laufende Aufträge, gezielte Fehlersuche | Gleiche Gates, keine parallele Änderung desselben Branches |

GitHub ist das gemeinsame Gedächtnis. CLAUDE.md importiert AGENTS.md; .claude/skills enthält kleine Verweise auf .agents/skills. Keine doppelte Pflege. Beide Umgebungen lesen vor Arbeit main-Handoff, auch wenn der Arbeitsbranch älter ist. Im ersten Claude-Auftrag Erkennung, GitHub-Zugriff, Tests und PR-Übergabe praktisch prüfen. Eine Agentensitzung pro Branch, Review in unabhängiger Sitzung. Keine automatische Test- oder Live-Veröffentlichung. Einzige Testseite und DB siehe AGENTS.md.

### Kontrollierte GitHub-Übergabe

Nutzerentscheidung 18.12.2026 (aktualisiert nach dem Automatisierungspiloten): Reviews und Koordination werden ausschließlich auf ausdrücklichen Nutzeranstoß gebündelt durchgeführt, nicht bei jedem GitHub-Ereignis. Die automatische Review-Koordination ist pausiert; keine Wiederaktivierung oder neue Hintergrundüberwachung ohne ausdrückliche Nutzerentscheidung. Wenn der Nutzer einen Zwischenstand oder Abschluss meldet, aktuelle zusammengehörige PR-Heads, CI, Deltas und offenen Gates einmal gebündelt prüfen. Bereits abgenommene unveränderte Teile nicht erneut prüfen; bloße Fortschrittsmeldungen sind keine neue Review-Runde. Relevante Sicherheits-/Datenintegritätsbefunde weiterhin vollständig im erforderlichen Umfang prüfen. Keine eigenständige Kette aus Review, Nacharbeit und erneutem Review im Hintergrund. Nach einer manuell angeforderten Prüfung die bestehende Entwicklungssitzung bevorzugt mit einem gebündelten, konkret ausführbaren GitHub-Auftrag im schon freigegebenen Scope fortführen, wenn sinnvoll; alternativ dem Nutzer einen passenden Prompt für den bestehenden oder neuen Thread geben. Keine neuen Produktentscheidungen oder Freigaben ableiten. Kein zusätzlicher Kopierprompt allein aus Gewohnheit. Sobald ein Auftrag geschrieben ist, Abschlussstatus erst beim nächsten Nutzeranstoß prüfen; eine unmittelbare einmalige Kontrolle der beobachtbaren Reaktion im selben manuellen Lauf ist zulässig. Keine redundanten Anstöße.

**Vor dem Kommentieren:** Aktuellen PR-Head, laufenden Scope, zuständigen Thread, Abhängigkeiten und bisherige Freigaben prüfen. Auch ein Review kann eine automatische Agentenreaktion auslösen. Nutzerentscheidungen zuerst abstimmen, konkurrierende Arbeit schützen. Bei mehreren PRs gemeinsame Kandidaten und Deployment-Verantwortung koordinieren.

**Ausführbarer Kommentar:** Klar als ARBEITSAUFTRAG kennzeichnen, Ziel und betroffenen PR/Head, konkrete Befunde mit Evidenz, fachliche Anforderungen und Nutzerentscheidungen, Umfang/Nicht-Ziele, Abhängigkeiten, geeignete Tests und Abnahmekriterien, erlaubte Umgebung und Freigabegrenzen, Doku/Handoff sowie Endpunkt/erneute Review-Anforderung enthalten. Referenzen statt unnötig duplizierter Dateien nutzen. Technisch notwendige Nacharbeit innerhalb des freigegebenen Scopes selbstständig erledigen. Reine Information bzw. ausstehende Entscheidung ausdrücklich als nicht ausführbar kennzeichnen; keine versteckte Auftragserweiterung. Kommentare mit bereits abgeschlossenem Review ohne offene Nacharbeit lösen keine weitere Entwicklung aus.

**Rückmeldung an den Nutzer:** Kommentar verlinken; Status unterscheiden: veröffentlicht (Weiterarbeit nicht bestätigt), Weiterarbeit nachweislich begonnen, wartet auf Entscheidung/Freigabe, abgeschlossen. Neue Commits, relevante Agentenrückmeldung oder CI können Fortschritt belegen; ein Kommentar, grüner Alt-Run oder Zeitablauf allein nicht. Live-Threadstatus nur behaupten, wenn aktuell tatsächlich sichtbar. Angeben, ob ein manueller Prompt erforderlich, nicht erforderlich oder derzeit nicht entscheidbar ist, was der Nutzer als Nächstes tun soll und bei manueller Übergabe Umgebung, Modell und Denkstufe empfehlen. Bei fehlender Bestätigung nicht vorschnell doppelt beauftragen; gezielt nachsehen, bei Bedarf einmal manuell im zuständigen Thread übergeben. Keine Hintergrundüberwachung versprechen, wenn keine entsprechende Funktion aktiv ist.

### Alternative Rollenverteilung (Claude-Koordination)

Nutzerentscheidung 18.12.2026: Der Claude-Koordinator (Claude-Projekt-Chat) kann bei Bedarf die bisher von ChatGPT wahrgenommene Projektkoordination übernehmen, damit das Projekt auch bei erschöpftem GPT-Kontingent weiterläuft. GPT/Codex-Zusammenarbeit bleibt unverändert nutzbar; jeder Koordinator kann den anderen ersetzen. GitHub bleibt die einzige verbindliche Wissensbasis, sodass jeder Anbieter ohne Informationsverlust übernehmen kann.

| Rolle | Aufgabe |
|---|---|
| Koordinator (Claude, alternativ ChatGPT) | Prüft Stand anhand AGENTS.md, START_HERE, ACTIVE_PROJECT_HANDOFF, #121, PRs, CI und Fachverträgen; erkennt offene Pakete, Abhängigkeiten und nächste Schritte; bereitet vollständige Aufträge samt Tests, Abnahmekriterien, Nicht-Zielen und Modell-/Denkstufenempfehlung vor. |
| Entwicklungsthreads | Setzen abgegrenzte Pakete auf ihrem Branch um; Aufträge bevorzugt an bestehende zuständige Threads oder kontrolliert über GitHub (siehe oben). Ist die Weitergabe nicht zuverlässig möglich, erhält der Nutzer den vollständigen Prompt und die Angabe, welchen bestehenden oder neuen Thread er nutzen soll. |
| Unabhängiger Reviewer | Separate Sitzung, nicht nur der Entwicklungsagent. Prüft Änderungen, Fachlogik, Tests, CI-Nachweise und Risiken selbst und übernimmt Agentenberichte nicht ungeprüft. Bei umfangreichen oder kritischen Reviews bevorzugt Opus mit hoher Denkstufe. Nacharbeiten gebündelt an den zuständigen Entwicklungsagenten zurück. |
| Nutzer | Wesentliche Produktentscheidungen und Freigaben (Merge, Release, TEST-/LIVE-Deployment, Produktionsänderungen). |

**Grenzen:** Keine eigenständigen wesentlichen Produktentscheidungen, keine ungefragten Deployments, Produktionsänderungen, Merges oder Releases; Trennung von Entwicklung, unabhängiger Abnahme und Nutzerfreigabe bleibt. Keine konkurrierenden Aufträge, keine Unterbrechung laufender Arbeit; zuerst prüfen, welche Schritte tatsächlich offen sind.

**Kontingenteffizienz:** Größere, fachlich zusammenhängende Pakete; keine unnötigen Review-Schleifen, Vollprüfungen unveränderter Teile oder redundanten Prompts. Koordination und Reviews nur auf ausdrücklichen Nutzeranstoß, gebündelt, ohne Hintergrundprozesse oder Endlosschleifen. Qualität, Datenintegrität und notwendige unabhängige Prüfungen werden nicht aus Kontingentgründen reduziert.

**Übernahme zwischen Anbietern:** Der zentrale Ist-Stand liegt nur in ACTIVE_PROJECT_HANDOFF, Issues und PRs; Chat- oder Projektgedächtnisse ergänzen nur.

## 2. Vorläufige Modellwahl (keine gemessene Projekt-Rangliste)

**Nutzerpriorität:** Erst gleichwertiges, zuverlässig abgenommenes Ergebnis; dann möglichst wenig Gesamtkontingent. Zeit ist nachrangig (30, 45 oder 60 Minuten sind bei delegierten Aufgaben kein Problem), außer bei echten Fristen. Eine niedrigere Stufe darf mehr Zeit oder einzelne zusätzliche Versuche benötigen, wenn sie insgesamt weniger Kontingent verbraucht und alle Gates erfüllt. Nicht allein wegen höherer Laufzeit eskalieren; bei wiederholtem Stillstand, fehlender Sicherheit oder ineffizienten Schleifen begründet eskalieren. Keine pauschale Gleichwertigkeit schwächerer Modelle behaupten.

| Aufwand/Risiko | Startempfehlung am 15.12.2026 |
| --- | --- |
| Text/CSS, isolierte reversible Änderungen | GPT-6.2 Sol Low/Medium |
| Klar abgegrenzter Bugfix | Sol Medium |
| Normale Feature-Arbeit, klarer Review-Nachtrag | Sol Medium/High (bei mehreren Abhängigkeiten High) |
| Ambitionierte visuelle Implementierung, komplexes Feature/Fehlerbild | GPT-6.3 Astra Medium; bei Bedarf High |
| Solver, Architektur, komplizierte Regression | Astra High |
| Kritische Datenmigration, Auth/RLS, sicherheitsrelevante Analyse | Astra High/XHigh plus unveränderte unabhängige Sicherheitsgates |

Standardgeschwindigkeit als sichere Basis; aktuelle offizielle Speed-/Abrechnungsregeln prüfen. Max/Ultra/persistent nur mit begründetem Zusatznutzen, nicht als Standard. Kein pauschales High für alle Aufgaben. Bei wiederholten Fehlern, unklarer Fachlogik oder fehlender Testabdeckung nicht auf Kosten der Qualität beim billigeren Modell bleiben; gezielte Eskalation statt endloser Neuversuche. Konkrete Modellnamen, unterstützte Stufen und Verfügbarkeit am Auftragstag prüfen, bei neuen Modellen diese Tabelle aktualisieren; keine dauerhafte harte Modellbindung in AGENTS.md oder Skills. Benchmarks und API-Preise sind keine festen Multiplikatoren des persönlichen Kontingents. Keine garantierte Prozentprognose.

Jeder Übergabeprompt beginnt/endet mit einer kurzen Startempfehlung außerhalb des eigentlichen Prompts: Umgebung (ggf. bestehende Sitzung), Modell, Denkstufe, Speed (falls relevant), Scope, Begründung, Freigabegate. ZIP nur wenn Referenzen nicht bereits eindeutig im Repo/PR verfügbar oder private Nutzerbilder nötig sind. Verbindliche Repo-Regeln referenzieren statt den gesamten Inhalt in Prompt/ZIP zu duplizieren.

Claude Code: Für den ersten Implementierungsauftrag ein zurzeit verfügbares ausgewogenes Modell mit normaler Denkstufe wählen. Bei Import-/SQL-/RLS-Arbeit bei Bedarf stärkeres Modell bzw. höheren Denkaufwand einsetzen; unabhängige Sicherheitsprüfung unverändert. Kein behaupteter Kosten- oder Qualitätsvorteil ohne Praxisnachweis. Aktuelle Modellnamen aus der tatsächlichen Umgebung übernehmen.

## 3. Aufwand reduzieren, ohne Qualität zu reduzieren

**Historischer Modellversuch 16.12.2026 (nicht aktuelle Auftragszuweisung):** #493 wurde laut Nutzer mit Astra Niedrig entwickelt; bisherige unabhängige Teilprüfung positiv, vollständige Abnahme offen, Verbrauch nicht quantifiziert. Damals war für den gebündelten #493/#492-Abschlussauftrag Astra Niedrig/Standard vorgesehen, unabhängige Erstprüfung im Projektchat mit Sofort anhand tatsächlicher Diffs, CI, Daten und verfügbarer Laufzeit. Bei unzureichender Evidenz, komplexen Befunden oder Fehlern gezielt höhere Denkstufe einsetzen. Dies ist ein praktischer Versuch, keine bestätigte Gleichwertigkeit und keine Absenkung der Sicherheitsgates. Die allgemeine risikobasierte Tabelle bleibt Eskalationsreferenz.

**Nutzerfeedback 16.12.2026 – vereinheitlichte Chat-Oberfläche und Instant:** Instant für Koordination, dokumentierte Faktenabgleiche und risikoarme Aufgaben nutzen, sofern die tatsächlichen Werkzeuge und Nachweise ausreichen. Beobachtete Schwäche: zu viele Zwischenstopps, unvollständige Prüfungen und Verlust des Hauptziels bei unterstützenden Aufgaben. Vor jeder Arbeit Hauptziel aus #121 benennen, notwendige Teilaufgaben selbstständig bündeln und bis zur nächsten echten Freigabe-/Zugriffsgrenze bearbeiten. Keine wiederholten Weiter-Bestätigungen oder bloßen Ankündigungen. Bei komplexer Sicherheits-/Architekturprüfung oder fehlender Laufzeit gezielt einen zusammenhängenden Codex-Auftrag vorbereiten, bestehende Sitzung schützen und offene Gates exakt übergeben. Keine Gleichwertigkeit von Instant mit hoher Denkstufe voraussetzen; Dokumentationspflicht und unabhängige Abnahme bleiben unverändert. Unterstützende Infrastruktur nicht ohne fachliche Notwendigkeit zum Hauptprojekt machen.

- Ein zusammenhängendes, überschaubares Paket, klare Nicht-Ziele, betroffene Issues und Abnahmeszenarien; kleine Änderungen direkt, wenn die Umgebung eine angemessene Prüfung ermöglicht.
- Zuerst gezielte Tests und Repro, dann für den freizugebenden Stand die vorgeschriebenen vollständigen Regressionen, Sicherheits- und Release-Checks. Keine identischen Volltests bei jeder kleinen Zwischenänderung ohne Anlass. CI am exakten Head verwenden, nicht alte grüne Läufe umetikettieren.
- Visual QA: gemeinsame realistische Fixtures, automatisierte Geometrie-/Overflow-/Interaktionsprüfung auf den relevanten Breiten/Engines; visuell wenige repräsentative Bilder pro geändertem Zustand tatsächlich prüfen, bei Fehlern gezielt vertiefen. Vollständige notwendige Browserabdeckung erhalten, keine pauschale Pflicht zu 176 Bildern oder wiederholter Vollgalerie. Bei Delta-Review nur veränderte Szenarien erneut bildlich belegen, solange unveränderte Nachweise weiter gültig sind. Echte Geräte separat.
- Wiederholte stabile Shell-/Test-/Release-Rezepte in vorhandene Skripte und CI verlagern statt immer neu analysieren. Vorhandene Setup-/Dependency-Caches nutzen, sofern korrekt versioniert und reproduzierbar; keine neuen bezahlten Dienste. Erst bei beobachteter Wiederholung oder Engpass neue Skripte schaffen.
- GitHub als Faktenquelle; nur relevante Diffs, Ausschnitte, Fehlerlogs, Artefakte laden. Pflicht-Projektabgleich kurz, nicht dieselben vollständigen Dateien mehrfach lesen. Bei Kontingentende kleine sichere Commits, Teststatus und nächster Schritt dokumentieren. Keine automatische Zukäufe/Resets.

## 4. Plugins und Skills

Product Design: neue/grundlegend geänderte Nutzerflüsse, Prototypen und UX-Audits; vor teurer Implementierung konkrete Richtung mit Nutzer klären. Keine Pflicht bei jedem CSS-Fix.
Context7: versionierte externe Bibliotheken/APIs, wenn aktuelle Dokumentation fehlt oder Unsicherheit besteht; vorhandene Projektverträge und Tests bleiben maßgeblich. Kein pauschales Laden von Dokumentation bei einfachen JS-/CSS-Änderungen.
Superpowers: gezielt strukturierte Fehlersuche, Test-first, Planung oder schwieriges Review; keine doppelte Plan-/Review-Schleife neben unseren Repo-Skills ohne Nutzen. Verbindliche Vorgaben der tatsächlich verwendeten Skills respektieren.
Die fünf repo-lokalen Skills unter `.agents/skills/`:

| Skill | Einsatz |
| --- | --- |
| [cwl-project-review](../.agents/skills/cwl-project-review/SKILL.md) | Projektabgleich, Scope und kompakte Übergabe |
| [cwl-independent-review](../.agents/skills/cwl-independent-review/SKILL.md) | Unabhängige Prüfung von Anforderungen, PR, Tests und Agentenergebnissen |
| [cwl-visual-qa](../.agents/skills/cwl-visual-qa/SKILL.md) | Echte Browserbilder, responsive Darstellung, Interaktionen und Barrierefreiheit |
| [cwl-database-safety](../.agents/skills/cwl-database-safety/SKILL.md) | Datenqualität, Migration, RLS, Backup und isolierter Restore |
| [cwl-release](../.agents/skills/cwl-release/SKILL.md) | SemVer, Cache, Hilfe, Update-Verlauf, CI, Release- und Live-Gates |

Nur den passenden Workflow laden, z. B. `$cwl-independent-review` (Codex) oder `/cwl-independent-review` (Claude Code), Referenzen bedarfsweise. Automatische Erkennung und GitHub-/CI-/Supabase-Zugriff nicht voraussetzen. Bei fehlender Erkennung direkt im Repository lesen. Erkennung/Umgebung/Branch/Startpfad bei der nächsten geeigneten Sitzung prüfen; Manifest und Links bei Bedarf kontrollieren. Pflege nur bei geänderten Verträgen, defekten Verweisen oder beobachteten Qualitäts-/Effizienzproblemen. Keine aktuellen Spielerdaten, Versionsstände oder Ergebnisse im Skill speichern. Keine zusätzlichen Skills allein für mehr Anleitung, keine nachgewiesene Ersparnis behaupten, keine zusätzlichen Freigaberechte ableiten. Kein App-Release für Skill-/Dokupflege. Product Design, Context7 und Superpowers sind in ChatGPT als installiert bestätigt; Verfügbarkeit in anderen Oberflächen/Sessions separat prüfen. Keine neuen Plugins/Hosting/Abhängigkeiten ohne konkreten Nutzen.

## 5. Abnahme und Nutzerfeedback

Bei wesentlicher sichtbarer UX-/Produktänderung möglichst früh Design/Prototyp oder repräsentative Browseransicht abstimmen. Technische Umsetzung im Draft-PR mit vereinbarten Tests; unabhängige Abnahme des Diffs, fachlicher Ergebnisse und relevanter Screenshots im Projektchat oder geeigneter separater Umgebung. Blockierende Befunde vor Release im gleichen PR beheben. Bei wichtigen Produkt-/Designentscheidungen Nutzerfreigabe der Richtung/Ergebnisse einholen, bei kleinen reversiblen Korrekturen keine unnötigen Freigabeschleifen. Nach Veröffentlichung kurze konkrete manuelle Checkliste mit betroffener Ansicht, Aktion, Soll-Ergebnis, Gerät/Rolle und offenen Live-Szenarien; Nutzerfeedback wieder dem passenden Issue zuordnen. Kein CI-/Agentenbericht als Ersatz für echte Geräte, praktische CWL oder Nutzerurteil. Review-Gates aus konkretem Auftrag (z. B. Draft-only) bleiben verbindlich.

## 5a. Eigenständige, produktorientierte Koordination (Claude und GPT gleichermaßen)

Nutzerentscheidung 19.12.2026. Der Koordinator ist technischer Projektpartner, kein Auftragsverwalter. Gilt für jeden Anbieter, der koordiniert; keine neuen Freigaberechte.

- **Gesamtbild vor Einzelissue:** Vor Planung und Priorisierung den tatsächlichen Stand (Branches, Heads, CI, TEST-`stand.json`, offene Gates) mit dem Produktziel und den Roadmap-Phasen abgleichen, nicht nur das aktuelle Issue abarbeiten. Handoff, PR-Beschreibungen und Issues können hinter den Branches liegen; im Zweifel gilt der verifizierte Git-/CI-Stand.
- **Kritisch prüfen und begründet widersprechen:** Widersprüchliche, veraltete oder unvollständige Anforderungen, Doppelimplementierungen, unnötige Komplexität, ausreichend abgeschlossene Pakete und unbeschriebene sinnvolle Verbesserungen aktiv benennen. Abweichende Empfehlung samt Begründung vortragen; auch gegenüber Nutzervorschlägen.
- **Technisch selbst entscheiden, Produktliches vorbereiten:** Technische Details, Reihenfolge innerhalb freigegebener Pakete, Testtiefe und Aufteilung eigenständig festlegen. Wesentliche Produkt-, Design-, Bewertungs- und Regeländerungen mit Entscheidungsvorlage (Optionen, Empfehlung, Folgen) vorbereiten und dem Nutzer vorlegen. Bereits bestätigte Grundsatzentscheidungen nicht erneut abfragen; konkrete fehlende Details davon trennen. Empfehlungen eines Agenten sind keine Freigabe.
- **Abschluss ehrlich bewerten:** Unterscheiden: implementiert, CI-grün, auf TEST bereitgestellt, unabhängig geprüft, praktisch abgenommen, produktiv. Nicht ausgeführte Szenarien (z. B. fehlende Migration auf TEST) nie als bestanden darstellen. Ausreichend abgeschlossene Arbeit als abgeschlossen benennen, statt Scope zu erweitern (insbesondere TEST-Labor: Erweiterung nur mit konkretem Entwicklungsnutzen).
- **Laufende Funktionen schützen:** Eventabschluss (28.12.2026, 20:00 MEZ), Januar-CWL und der bestehende Planer haben Vorrang vor Architekturumbau; Eingriffe in produktive Planungslogik nur mit Paritätsnachweis, TEST-Abnahme und Rückfallweg.
- **Koordinieren statt konkurrieren:** Bestehende Threads/PRs/Branches nutzen, gemeinsame Integrationsbasis abstimmen, Reviews gebündelt auf Nutzeranstoß. Nach jeder Arbeitseinheit das Dokumentationsgate aus AGENTS.md erfüllen; widersprüchliche Statusangaben (main, Branches, PR-Beschreibung) im Rahmen der bestehenden Dokumente konsolidieren, keine neue Wissensablage.

## 6. Leichtgewichtige Messung

Nicht jede Aufgabe künstlich doppelt ausführen. Vergleichbare kleine, risikoarme Arbeitspakete im realen Backlog mit wechselnden Modellen/Umgebungen bearbeiten. Für aussagekräftige Stichproben im vorhandenen PR oder in #488 notieren: Scope/Komplexität, Umgebung, Modell/Stufe/Speed, grober Verbrauch vorher/nachher im selben Resetfenster sofern vom Nutzer verfügbar, Laufzeit sofern bekannt, CI/Abnahme, notwendige Nacharbeit und Nutzerfeedback. Parallelverbrauch/Reset, unterschiedliche Aufgaben und fehlende Telemetrie kennzeichnen. Keine Kontostände, Secrets oder personenbezogene Daten unnötig veröffentlichen. Erfolg = gleichwertige, abgenommene Änderung mit möglichst geringem Gesamtkontingent einschließlich Nacharbeit, nicht kürzeste Laufzeit oder bloß mehr Commits/Tests. Nach mehreren vergleichbaren Aufgaben Empfehlungen nachziehen. Separate Telemetrie/Personal Analytics nur bei tatsächlich verfügbarer Kontofunktion; kein kostenpflichtiges Monitoring.

Erste Beobachtung #490 (15.12.2026): Nutzer berichtet rund 70 Prozentpunkte Verbrauch für das erste UI-Paket mit Astra 6.3 Medium; 19 Dateien, 10 Commits, 1427/1427 Tests, 176 Screenshots, unabhängiger Review fand Ranked-Live-Datenlücke. Keine isolierte Messung einzelner Schritte, kein fairer Modellvergleich. Fünf Repo-Skills laut Codex nicht automatisch erkannt, manuell gelesen; keine belegte Ersparnis. Nachtrag wurde bereits mit Astra 6.3 Medium und rund 30% Rest gestartet; nicht laufend wechseln, Sol-Test erst bei geeignetem zukünftigen Auftrag. Nachtrag auf 7f8a386 technisch unabhängig abgenommen; neun Workflows, 18 Jobs und 1429/1429 ohne Skips bestätigt; integrierte Release-CI 10/10 Workflows, 19/19 Jobs, Main 1429/1429; v1.73.0 veröffentlicht, praktische Geräte-UAT #213 nach ausdrücklicher Nutzerfreigabe offen. Nutzer meldet danach 6% Rest, also ca. 24 Prozentpunkte für den Nachtrag und insgesamt ca. 94 Prozentpunkte im beobachteten Kontingentfenster; beide Astra 6.3 Medium. Parallelverbrauch/Reset nicht isoliert gemessen. Keine Schlussfolgerung zur Überlegenheit einer anderen Modellstufe. Kein weiterer Modellvergleich/Meta-Auftrag nötig; Messung bei passenden realen Planer-Aufgaben nebenbei fortführen.

Weitere Beobachtung #491 (15.12.2026): Nutzer meldet 29 Prozentpunkte Verbrauch für abgegrenztes Statistik-Polishing (9 Dateien, 4 Commits, 42 gezielte Bilder, 1430/1430, 6 Workflows/10 Jobs). Empfehlung Sol 6.2 Medium/Standard, tatsächliches Modell/Stufe und isolierte Laufzeit nicht bestätigt. Unabhängige technische/visuelle Stichproben ohne neue Blocker, Nutzerfreigabe/UAT noch offen. Keine belastbare prozentuale Modellersparnis oder Vergleichbarkeit mit #490; Nacharbeit ggf. ergänzen. [Review #491](https://github.com/Smolmig/cwl_planer/pull/491#issuecomment-7739035254).

## Quellen (15.–17.12.2026)

- [Claude Code – Projektkontext](https://code.claude.com/docs/en/how-claude-code-works)
- [Claude Code – Skills](https://code.claude.com/docs/en/skills)

- [OpenAI – Skill-Aufbau](https://developers.openai.com/plugins/build/skills)
- [OpenAI – projektlokale Codex-Verzeichnisse](https://developers.openai.com/api/reference/cli)
- [OpenAI – Modellwahl](https://developers.openai.com/api/docs/guides/model-selection)
- [OpenAI – Work und Codex](https://help.openai.com/en/articles/20001275-chatgpt-work-and-codex)
- [OpenAI – gemeinsame Nutzungslimits](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-usage-limits)
- [OpenAI – schlanke Skills/Prompts](https://developers.openai.com/blog/rethinking-skills-and-prompts-for-gpt-6-astra)
- [OpenAI – wiederholbare Codex-Workflows](https://developers.openai.com/blog/skills-agents-sdk)
- [OpenAI – Nutzungsanalyse (kontospezifische Verfügbarkeit)](https://help.openai.com/en/articles/20001478-reviewing-work-and-codex-usage-and-using-personal-analytics-in-chatgpt-desktop)
- [#490 unabhängiger Review](https://github.com/Smolmig/cwl_planer/pull/490#issuecomment-7727244780), [#488](https://github.com/Smolmig/cwl_planer/pull/488)
