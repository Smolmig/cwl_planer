# Agenten-Workflow, Modellwahl und Kontingenteffizienz

Stand 15.12.2026. Nutzerentscheidung: Jede vorbereitete Entwicklungsübergabe enthält neben Prompt und ggf. ZIP eine passende Empfehlung für Umgebung, Modell und Denkstufe. AGENTS.md bleibt verbindlich. Diese Seite enthält veränderliche Empfehlungen, keine zweite Roadmap und keine neuen Freigaberechte.

## 1. Umgebung nach Aufgabe

| Umgebung | Bevorzugte Aufgaben | Grenze |
| --- | --- | --- |
| Chat im Projekt | Planung, Feedback, Produktentscheidungen, kleine umsetzbare Korrekturen, unabhängige PR-/CI-/Datenprüfung, Organisation | Tatsächliche Tool-/Browser-/Testfähigkeit prüfen, keine fehlende Laufzeit vortäuschen |
| Codex | Repository-zentrierte Entwicklung, terminalbasierte Tests, Fehlersuche, Refactorings, Branch/Diff/PR, wiederholbare Entwicklungsumgebung | Cloud-/Local-Verfügbarkeit und Rechte prüfen; Projektchat-Kontext nicht voraussetzen |
| Work im Projekt | Umfangreiche Recherche/Analyse, Design- und Browserabnahme, datei-/appübergreifende Arbeit, geeignete Codepakete mit nachweisbarer Repo-/Testumgebung | Kein automatischer Qualitätsvorteil gegenüber Codex, kein Ersatz für fehlende Testwerkzeuge |

Keine starre Aufteilung nach Größe. Wenn derselbe Auftrag in Work mit vorhandenen Werkzeugen besser durchführbar ist, Work wählen; bei einem laufenden Codex-Auftrag im bestehenden Branch und Chat bleiben, solange Kontext/Ergebnis dies rechtfertigen. Neue Sitzung bei unübersichtlichem oder veraltetem Kontext mit aktuellem Git-Handoff statt Wiederholung der gesamten Historie. Kein gleichzeitiges Editieren derselben Dateien durch mehrere Agenten. Work und Codex folgen laut OpenAI derselben Nutzungsstruktur; gemeinsame ChatGPT-/Codex-Allowance wird ab Dezember ausgerollt. Tatsächliche Kontostände und Resetfenster prüfen, kein Kontingent-Umgehungsversprechen. Instant und etwaige separate Limits gemäß aktueller Produktdokumentation behandeln.

## 2. Vorläufige Modellwahl (keine gemessene Projekt-Rangliste)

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

## 3. Aufwand reduzieren, ohne Qualität zu reduzieren

- Ein zusammenhängendes, überschaubares Paket, klare Nicht-Ziele, betroffene Issues und Abnahmeszenarien; kleine Änderungen direkt, wenn die Umgebung eine angemessene Prüfung ermöglicht.
- Zuerst gezielte Tests und Repro, dann für den freizugebenden Stand die vorgeschriebenen vollständigen Regressionen, Sicherheits- und Release-Checks. Keine identischen Volltests bei jeder kleinen Zwischenänderung ohne Anlass. CI am exakten Head verwenden, nicht alte grüne Läufe umetikettieren.
- Visual QA: gemeinsame realistische Fixtures, automatisierte Geometrie-/Overflow-/Interaktionsprüfung auf den relevanten Breiten/Engines; visuell wenige repräsentative Bilder pro geändertem Zustand tatsächlich prüfen, bei Fehlern gezielt vertiefen. Vollständige notwendige Browserabdeckung erhalten, keine pauschale Pflicht zu 176 Bildern oder wiederholter Vollgalerie. Bei Delta-Review nur veränderte Szenarien erneut bildlich belegen, solange unveränderte Nachweise weiter gültig sind. Echte Geräte separat.
- Wiederholte stabile Shell-/Test-/Release-Rezepte in vorhandene Skripte und CI verlagern statt immer neu analysieren. Vorhandene Setup-/Dependency-Caches nutzen, sofern korrekt versioniert und reproduzierbar; keine neuen bezahlten Dienste. Erst bei beobachteter Wiederholung oder Engpass neue Skripte schaffen.
- GitHub als Faktenquelle; nur relevante Diffs, Ausschnitte, Fehlerlogs, Artefakte laden. Pflicht-Projektabgleich kurz, nicht dieselben vollständigen Dateien mehrfach lesen. Bei Kontingentende kleine sichere Commits, Teststatus und nächster Schritt dokumentieren. Keine automatische Zukäufe/Resets.

## 4. Plugins und Skills

Product Design: neue/grundlegend geänderte Nutzerflüsse, Prototypen und UX-Audits; vor teurer Implementierung konkrete Richtung mit Nutzer klären. Keine Pflicht bei jedem CSS-Fix.
Context7: versionierte externe Bibliotheken/APIs, wenn aktuelle Dokumentation fehlt oder Unsicherheit besteht; vorhandene Projektverträge und Tests bleiben maßgeblich. Kein pauschales Laden von Dokumentation bei einfachen JS-/CSS-Änderungen.
Superpowers: gezielt strukturierte Fehlersuche, Test-first, Planung oder schwieriges Review; keine doppelte Plan-/Review-Schleife neben unseren Repo-Skills ohne Nutzen. Verbindliche Vorgaben der tatsächlich verwendeten Skills respektieren.
Repo-Skills: siehe [PROJECT_SKILLS.md](PROJECT_SKILLS.md). Nur den passenden Workflow laden, Referenzen bedarfsweise. Bei fehlender Auto-Erkennung aus Repository lesen, Erkennung/Umgebung/Branch/Startpfad später in neuer geeigneter Sitzung überprüfen. Keine zusätzlichen Skills allein für mehr Anleitung, keine nachgewiesene Ersparnis behaupten. Plugins sind in ChatGPT installiert, Verfügbarkeit in anderen Oberflächen/Sessions muss separat geprüft werden.

## 5. Abnahme und Nutzerfeedback

Bei wesentlicher sichtbarer UX-/Produktänderung möglichst früh Design/Prototyp oder repräsentative Browseransicht abstimmen. Technische Umsetzung im Draft-PR mit vereinbarten Tests; unabhängige Abnahme des Diffs, fachlicher Ergebnisse und relevanter Screenshots im Projektchat oder geeigneter separater Umgebung. Blockierende Befunde vor Release im gleichen PR beheben. Bei wichtigen Produkt-/Designentscheidungen Nutzerfreigabe der Richtung/Ergebnisse einholen, bei kleinen reversiblen Korrekturen keine unnötigen Freigabeschleifen. Nach Veröffentlichung kurze konkrete manuelle Checkliste mit betroffener Ansicht, Aktion, Soll-Ergebnis, Gerät/Rolle und offenen Live-Szenarien; Nutzerfeedback wieder dem passenden Issue zuordnen. Kein CI-/Agentenbericht als Ersatz für echte Geräte, praktische CWL oder Nutzerurteil. Review-Gates aus konkretem Auftrag (z. B. Draft-only) bleiben verbindlich.

## 6. Leichtgewichtige Messung

Nicht jede Aufgabe künstlich doppelt ausführen. Vergleichbare kleine, risikoarme Arbeitspakete im realen Backlog mit wechselnden Modellen/Umgebungen bearbeiten. Für aussagekräftige Stichproben im vorhandenen PR oder in #488 notieren: Scope/Komplexität, Umgebung, Modell/Stufe/Speed, grober Verbrauch vorher/nachher im selben Resetfenster sofern vom Nutzer verfügbar, Laufzeit sofern bekannt, CI/Abnahme, notwendige Nacharbeit und Nutzerfeedback. Parallelverbrauch/Reset, unterschiedliche Aufgaben und fehlende Telemetrie kennzeichnen. Keine Kontostände, Secrets oder personenbezogene Daten unnötig veröffentlichen. Erfolg = brauchbare, abgenommene Änderung inklusive Nacharbeit pro Kontingent, nicht bloß mehr Commits oder Tests. Nach mehreren vergleichbaren Aufgaben Empfehlungen nachziehen. Separate Telemetrie/Personal Analytics nur bei tatsächlich verfügbarer Kontofunktion; kein kostenpflichtiges Monitoring.

Erste Beobachtung #490 (15.12.2026): Nutzer berichtet rund 70 Prozentpunkte Verbrauch für das erste UI-Paket mit Astra 6.3 Medium; 19 Dateien, 10 Commits, 1427/1427 Tests, 176 Screenshots, unabhängiger Review fand Ranked-Live-Datenlücke. Keine isolierte Messung einzelner Schritte, kein fairer Modellvergleich. Fünf Repo-Skills laut Codex nicht automatisch erkannt, manuell gelesen; keine belegte Ersparnis. Nachtrag wurde bereits mit Astra 6.3 Medium und rund 30% Rest gestartet; nicht laufend wechseln, Sol-Test erst bei geeignetem zukünftigen Auftrag. Ergebnis des Nachtrags noch nicht abgenommen.

## Quellen (15.12.2026)

- [OpenAI – Modellwahl](https://developers.openai.com/api/docs/guides/model-selection)
- [OpenAI – Work und Codex](https://help.openai.com/en/articles/20001275-chatgpt-work-and-codex)
- [OpenAI – gemeinsame Nutzungslimits](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-usage-limits)
- [OpenAI – schlanke Skills/Prompts](https://developers.openai.com/blog/rethinking-skills-and-prompts-for-gpt-6-astra)
- [OpenAI – wiederholbare Codex-Workflows](https://developers.openai.com/blog/skills-agents-sdk)
- [OpenAI – Nutzungsanalyse (kontospezifische Verfügbarkeit)](https://help.openai.com/en/articles/20001478-reviewing-work-and-codex-usage-and-using-personal-analytics-in-chatgpt-desktop)
- [#490 unabhängiger Review](https://github.com/Smolmig/cwl_planer/pull/490#issuecomment-7727244780), [#488](https://github.com/Smolmig/cwl_planer/pull/488)
