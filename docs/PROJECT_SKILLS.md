# Projektspezifische Skills

AGENTS.md ist die gemeinsame verbindliche Regelbasis. Diese fünf Skills beschreiben wiederholbare Abläufe, keine zweite Roadmap. Aktuelle Versionen, Anforderungen, Daten und Testbefehle immer aus den verlinkten Projektquellen ermitteln. Kein neues Hosting, keine Abhängigkeiten und kein Zugangsschlüssel erforderlich.

| Skill | Einsatz |
| --- | --- |
| [cwl-project-review](../.agents/skills/cwl-project-review/SKILL.md) | Check the current CWL Planer project state before planning or implementation, reconcile issues and active work, and prepare a concise verified handoff. |
| [cwl-independent-review](../.agents/skills/cwl-independent-review/SKILL.md) | Independently review CWL Planer agent results, PRs, changes, tests and claims against requirements, including Codex or Work handoffs. |
| [cwl-visual-qa](../.agents/skills/cwl-visual-qa/SKILL.md) | Verify CWL Planer UI and UX changes with real browser screenshots, responsive layouts, interactions, accessibility and approved design references. |
| [cwl-database-safety](../.agents/skills/cwl-database-safety/SKILL.md) | Safely review CWL Planer Supabase data quality, migrations, permissions, backup and isolated restore or staging tests. |
| [cwl-release](../.agents/skills/cwl-release/SKILL.md) | Prepare and verify a CWL Planer Cloud release including SemVer, cache, help, changelog, integrated CI, migration gates and live verification. |

## Verwendung

Codex unterstützt repo-lokale Skills im Projektverzeichnis `.agents/skills/`. In einer neuen Sitzung kann z. B. `$cwl-independent-review` gezielt angefordert werden; passende Skills können auch automatisch erkannt werden. Die ChatGPT-Projektschnittstelle bleibt unverändert. Normale Chats können dieselben Dateien via GitHub lesen; automatische Erkennung und Zugang zu GitHub-Issues/CI/Supabase nicht in jeder Umgebung voraussetzen. Work/Codex erhalten weiterhin hier vorbereitete, klar begrenzte Aufträge.

Die aufgabengerechte Wahl von Umgebung, Modell, Denkstufe und Plugins sowie das schlanke Prüf-/Messverfahren stehen in [AGENT_WORKFLOW.md](AGENT_WORKFLOW.md). Keine zusätzliche Pflicht zum Laden aller Skills.

## Pflege und Validierung

- Nur betroffenen Skill lesen, keine doppelte Vollrecherche; bestehende Tests, CI und Fachverträge nutzen.
- Bei geändertem Prozess, kaputtem Verweis oder tatsächlich beobachtetem Qualitäts-/Effizienzproblem nachführen. Keine aktuellen Spielerdaten, Versionsstände oder Ergebnisse im Skill speichern.
- Vor erstmaliger produktiver Nutzung: Manifest/Verweise prüfen, Erkennung in neuer Codex-Sitzung feststellen, einen realen kleinen Auftrag mit und ohne Skill vergleichen (Ergebnisqualität, fehlende Schritte, Wiederholungen). Automatische Erkennung und Kontingentgewinn sind erst nach tatsächlichem Nachweis bestätigt.
- Skills erlauben keine produktiven Änderungen außerhalb des jeweiligen Auftrags. Kein App-Release für Skill-/Dokumentationspflege.

Referenzen: [OpenAI – Skill-Aufbau](https://developers.openai.com/plugins/build/skills), [OpenAI – projektlokale Codex-Verzeichnisse](https://developers.openai.com/api/reference/cli). Fachlicher Status in #121, Designreferenzen in #46.
