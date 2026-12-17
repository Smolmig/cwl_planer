---
name: cwl-independent-review
description: Independently review CWL Planer agent results, PRs, changes, tests and claims against requirements, including Claude Code, ChatGPT or Codex handoffs.
---

# Unabhängige Abnahme

Nutze cwl-project-review für den Projektabgleich. Ein Agentenbericht ist eine Hypothese, kein Testnachweis.

1. Fixiere den tatsächlich geprüften Head, Base und relevante Anforderungen. Bei Nacharbeiten zunächst das Delta zur letzten belegten Abnahme prüfen; nicht alle unveränderten Dateien erneut untersuchen.
2. Vergleiche Anforderungen mit tatsächlichen Diffs, Fachlogik, Datenherkunft und vorhandenen Tests. Negative Fälle, unbekannt statt null, Clan-/Rollengrenzen, konkurrierende Datenänderungen, Erhalt von UI-Zuständen und tatsächliche Spielregeln beachten.
3. Prüfe CI auf genau diesem Head, bei wesentlichen Aussagen Original-Joblogs, Testanzahl, skips, Fehler und benötigte Artefakte. Unterscheide lokale Ausführung, CI, synthetische Fixtures, reale Geräte und Live-Daten. Keine alten grünen Ergebnisse als aktuellen Head ausgeben.
4. Führe angemessene gezielte Tests aus, soweit die Umgebung es ermöglicht. Bei fehlender Laufzeit oder Artefakten Einschränkung benennen; keine erfundene Ausführung. Wenn nur Infrastruktur/Doku geändert wurde, tatsächliches Delta bestimmen und unnötige Wiederholungen vermeiden, aber keine verbindlichen Freigabegates überspringen.
5. Priorisiere Befunde nach tatsächlicher Auswirkung. Keine speculative Refactorings in fremden laufenden Branches. Korrektur nur im beauftragten Scope; sonst Nacharbeit klar dokumentieren.

## Ergebnis

Je wesentlichem Befund: Schwere, Datei/Funktion oder PR-Bezug, erwartetes vs. tatsächliches Verhalten, Beleg, konkrete Korrektur bzw. fehlende Prüfung. Zusammenfassend: freigabefähig, mit offenen Gates oder blockiert. Merge, Release und praktische Abnahme bleiben getrennte Status. Dokumentations-/Übergabegate gemäß AGENTS.md ausführen: Urteil und offene Befunde im führenden PR/Issue, aktuellen Ist-Stand im Handoff fortschreiben; älteren aktiven Reviewstatus ersetzen.

Claude-, GPT- und Codex-Ergebnisse gleich prüfen. Vor Freigabe tatsächliches Delta, unabhängige Evidenz und exakte CI des geprüften Heads belegen; offene Gates unterscheidbar halten.
