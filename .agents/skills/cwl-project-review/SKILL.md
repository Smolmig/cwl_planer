---
name: cwl-project-review
description: Check the current CWL Planer project state before planning or implementation, reconcile issues and active work, and prepare a concise verified handoff.
---

# Projektabgleich

AGENTS.md bleibt verbindlich. Arbeitsverzeichnis ist die Repository-Wurzel. Bei vorhandenem GitHub-Zugriff zuerst tatsächlichen Branch, main, letzten Release, relevante offene PRs und CI feststellen; im Chat dieselben Dateien über GitHub abrufen. Keine Annahme über verfügbare Connectoren oder Secrets.

1. Lies AGENTS.md, docs/START_HERE.md, docs/ACTIVE_PROJECT_HANDOFF.md und Roadmap #121 samt jüngsten relevanten Kommentaren. Historische Übergaben sind Nachweise, nicht automatisch offene Aufgaben.
2. Ermittle das zuständige Issue, die neuesten Nutzerentscheidungen, laufende Agentenaufträge und den konkreten Scope. Prüfe zugehörige PR-Diffs, Quellcode, Tests und Fachverträge auf bereits umgesetzte Anforderungen. Bei widersprüchlichen Aussagen den tatsächlich beobachteten Stand bevorzugen.
3. Entscheide proportional zur Aufgabe: kleiner Fix direkt, komplexes Paket sauber abgrenzen. Keine erneute Vollinventur unbetroffener Module. Reversible technische Details selbst wählen; fachliche/visuelle Grundsatzänderungen abstimmen.
4. Bei Bedarf gezielt weitere Skills laden: unabhängige Abnahme, Visual QA, Datenbank oder Release. Wiederverwendbare Workflows sind keine Freigabe für produktive Aktionen.
5. Nach der Arbeit das Dokumentations-/Übergabegate in AGENTS.md ausführen: führendes Issue/PR und aktiven Handoff aktualisieren, überholten Status ersetzen, Roadmap nur bei relevanter Prioritäts-/Statusänderung. Bei parallel geänderten Übergaben konfliktfrei koordinieren, nicht überschreiben. Fehlender GitHub-Zugriff: konkrete verifizierte Fakten, Blocker und übertragbaren Übergabetext liefern.

## Ergebnis

Kurz: geprüfter Branch/Commit/Release, relevante Issues, aktueller Umfang, laufende Arbeiten, Entscheidungen, Tests/Nachweise und offene Gates. Keine veralteten Versionswerte in diesem Skill festhalten. Kein zusätzlicher Bericht, wenn bestehende PR-/Issue-Dokumentation genügt.

Bei Agentenwechsel beide Repo-Rollen und den aktiven PR-Head prüfen; keine veralteten Chat-Anweisungen oder Testhost-Links reaktivieren.
