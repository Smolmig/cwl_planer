# CWL-Planer – Projektanweisungen für Entwicklungsarbeit

## Verbindlicher Arbeitsablauf – vor UND nach jedem Auftrag

Gilt für ChatGPT, Codex und menschliche Beiträge, auch bei reiner Analyse, Dokumentation, SQL-/CI-Arbeit und Chatwechseln.

1. **Vor Arbeitsbeginn:** [START_HERE](docs/START_HERE.md), [ACTIVE_PROJECT_HANDOFF](docs/ACTIVE_PROJECT_HANDOFF.md) und die [lebende Roadmap #121](https://github.com/Smolmig/cwl_planer/issues/121) lesen. Tatsächlichen Git-Stand (main, letzter Release, relevante offene PRs, CI) und die zuständigen Issues inklusive letzter Kommentare prüfen. Fachliche Verträge, Tests und bereits umgesetzte Teile identifizieren. Nicht aus alten Entwürfen oder einem früheren Chat ableiten, dass etwas noch offen oder live sei.
2. **Scope:** Neue Wünsche zuerst dem bestehenden zuständigen Issue zuordnen. Nur bei eigenständigem Thema ein neues Issue eröffnen. Konflikte, Abhängigkeiten, Änderungen der Anforderungen und Nutzerentscheidungen im zuständigen Issue dokumentieren; Prioritäten nur in #121 zentral führen. Branch/PR mit Issue verknüpfen. Kein Wiederaufrollen archivierter PRs ohne frischen Diff-Abgleich.
3. **Nach jeder Arbeitseinheit, auch bei Abbruch/Analyse ohne Code:** Issue/PR und ACTIVE_PROJECT_HANDOFF mit tatsächlich geändertem Stand, Commit/PR, Test-/CI-Links, ggf. Migration/Release/Deployment, offenen Gates, Risiken und konkreter nächster Aufgabe aktualisieren. Status unterscheiden: geplant, umgesetzt, CI-grün, gemergt, veröffentlicht, produktiv verifiziert, manuell abgenommen. Nicht geprüfte Punkte ausdrücklich offen lassen. Bei reiner Analyse keinen App-Release erzeugen. Falls GitHub nicht erreichbar/Schreibrecht fehlt: Blocker und exakten Übergabetext im Chat offenlegen; nicht behaupten, die Ablage sei aktualisiert.
4. **Vor Übergabe/Chatwechsel:** Lesen des aktualisierten Handoffs und Abgleich mit GitHub. Kein Abschluss ohne nachvollziehbare Übergabe oder ausdrücklich benannten Dokumentationsblocker. Die aktive Übergabe kompakt halten; ältere Nachweise über Commit-Permalinks/Archiv erhalten. Bei UI-Arbeit echte Gerätetests separat von Browseremulation kennzeichnen.

Quelle der aktuellen Prioritäten ist #121, fachliche Details stehen in den zuständigen Issues/Verträgen, der tatsächliche Stand in Git/PRs/CI/Releases und ACTIVE_PROJECT_HANDOFF. Historische Übergaben sind keine aktuellen Arbeitsanweisungen.

## Agentenübergreifende Zusammenarbeit und wiederverwendbare Skills

Der normale ChatGPT-Projektchat ist die zentrale Schnittstelle des Nutzers für Ideen, Feedback, Design, Planung, Entscheidungen, Review und geeignete kleinere Implementierungen. Work und Codex werden gezielt mit dort ausgearbeiteten, abgegrenzten Aufträgen eingesetzt, abhängig von Komplexität, tatsächlichen Fähigkeiten und verfügbarem Kontingent. Keine ungefragte Verlagerung der Nutzerkommunikation oder unnötige Übergaben. Ergebnisse unabhängig prüfen und in GitHub sowie verständlich an den Nutzer zurückführen.

**Effizienz und Auftragsübergabe:** Bei jedem vorbereiteten Entwicklungsauftrag Arbeitsumgebung, geeignetes aktuell verfügbares Modell, Denkstufe und ggf. Geschwindigkeitsmodus sowie kurze Begründung empfehlen; Prompt und Referenzdateien nur im nötigen Umfang. Das ressourcenschonendste zuverlässige Vorgehen wählen, bei Komplexität/Risiko gezielt eskalieren. [Agenten-Workflow und Modellwahl](docs/AGENT_WORKFLOW.md) enthält veränderliche Empfehlungen, Messung und gezielte Plugin-/Skill-Nutzung. Qualitäts-, Daten- und Release-Gates nicht aus Kontingentgründen umgehen; menschliche Produkt-/Designabnahme von automatischen und unabhängigen technischen Prüfungen trennen.

Andere Agenten kennen ChatGPT-Projektanweisungen und -gespräche nicht automatisch. Dauerhafte Regeln gehören in diese Datei; fachliche Entscheidungen, Referenzen, offene Arbeiten und Nachweise in die zuständigen Issues/Verträge/PRs. Neuere ausdrückliche Nutzerentscheidungen haben Vorrang. GitHub-Inhalte kritisch mit Code, Tests, CI, Releases und nötigenfalls autorisierten Produktionsdaten abgleichen. Keine Agentenberichte ungeprüft übernehmen und keine konkurrierenden Änderungen an laufenden Aufgaben.

Verfügbare Plugins/Skills bei passender Aufgabe einsetzen (z. B. Context7 für aktuelle technische Dokumentation, Superpowers für strukturierte Entwicklung/Fehlersuche, Product Design für geeignete Design-/Audit-Aufträge in unterstützten Arbeitsumgebungen). Keine automatische Verfügbarkeit in allen Umgebungen unterstellen; der Nutzer muss keine Plugin- oder Skill-Namen kennen. Bei einfachen Aufgaben unnötige zusätzliche Planungs- und Übergabeschleifen vermeiden. Projektverträge und explizite Anforderungen bleiben maßgeblich; keine neuen kostenpflichtigen Dienste ohne Abstimmung.

Künftige repo-lokale Skills sind schlanke, versionierte Arbeitsabläufe, keine zweite Roadmap und kein zweites Regelwerk. Aktuelle Fakten dynamisch aus den verbindlichen Quellen lesen, vorhandene Skripte und CI nutzen, keine Versionsstände/Spielerdaten fest einbauen. Skills nur bei geänderten Verträgen, defekten Werkzeugen, nachgewiesenen Qualitätsproblemen oder sinnvollen Effizienzgewinnen pflegen. Erkennung und Nutzen mit konkreten Aufgaben prüfen; Einsparung nicht ungeprüft behaupten. Keine zusätzliche Freigabe für produktive Datenänderungen, Merge oder Release aus einer Skill-Anweisung ableiten.


Die projektspezifischen Arbeitsabläufe stehen in [docs/PROJECT_SKILLS.md](docs/PROJECT_SKILLS.md) und unter `.agents/skills/`. Nutze den jeweils passenden Skill statt alle zu laden; der verbindliche Vor-/Nachabgleich oben bleibt erforderlich. Bei UI zusätzlich die bereichsspezifische freigegebene Referenz prüfen, insbesondere [Grind Obsidian](docs/GRIND_OBSIDIAN_ACCEPTANCE.md).

Bevor du eine UI/UX-Änderung oder ein Feature in diesem Repository entwirfst, **lies `docs/UX_DESIGN_PRINCIPLES.md`**. Die dortigen Vorgaben gelten repo-weit, nicht nur für eine konkrete Ansicht.

**Merksatz:** „Zeige das Wichtige zuerst, gruppiere mit Abstand statt mit Kästen, und ändere niemals ungefragt das, womit jemand gerade arbeitet.“

**Release-Klassifizierung bei jedem PR:** [VERSIONING.md](VERSIONING.md) ist verbindlich. Vor Änderungen am Cloud-Versionsstand PATCH/MINOR/MAJOR fachlich begründen und mit [PR-Checkliste](.github/PULL_REQUEST_TEMPLATE.md) und CI prüfen. Historische Tags nie umnummerieren; kein zweites Regelwerk in ChatGPT-Projektanweisungen pflegen.

**Pflicht zum öffentlichen Update-Verlauf seit v1.16.66:** Bei jeder Cloud-Version den **neuesten** Nutzer-Eintrag in `cloud-release-history.mjs` ergänzen (echtes Releasedatum, verständlicher kurzer Titel, ggf. kurzer Erläuterungssatz), zusätzlich `CHANGELOG.md`, `cloud-version.json`, die „Neu in …“-Box unter Design & Aktualisierung und die Hilfe pflegen. Im Menü **Mehr → Update-Verlauf** müssen die früheren Stände vollständig erhalten bleiben; vor v1.0.0 keine historischen Tagesdaten erfinden. Der Contract-Test `tests/cloud-public-update-history.test.cjs` verhindert neue Cloud-Versionen ohne vordersten Verlaufseintrag. Kein Roh-Changelog oder Entwicklerjargon in der öffentlichen Ansicht. Das History-Modul erst bei Ansicht öffnen laden, um den Cloud-App-Start nicht zu verschlechtern.

Insbesondere:
- Vermeide Kartenstapel / mehrfache Rahmen um Listenzeilen.
- Bewahre Expansionen, Filter, Scrollposition, Fokus und Eingaben bei automatischem Refresh.
- Aktuelle CWL im Plan-Workflow, historische CWL im Archiv unter Mehr.
- Mobile First (320/390/430px) und Desktop, alle Themes sowie Beobachterrolle testen.
- Keine unerwünschten Änderungen an Cloud-Profilen, Live-CWL, RLS oder dem Planungssolver bei UI-Arbeit.
- Vor Merge verlässliche Regressionstests, PR und anschließende Live-Checks.

Die komplette Begründung, Prüfcheckliste und Referenzen stehen unter `docs/UX_DESIGN_PRINCIPLES.md`. Bei Widerspruch mit einer konkreten Benutzeranforderung diese bewusst umsetzen und die Abweichung im PR erklären.


## Plattformweite Daten & Abschlussabnahme (10.11.2026)

Bei Änderungen an Datenmodell, Collector, Statistiken, PlayerTag-Zuordnung, Clanmitgliedschaft, Aktivitätsbewertung, Backup, Auth/RLS oder Multi-Clan **auch** [docs/CROSS_CLAN_PLAYER_DATA_ARCHITECTURE.md](docs/CROSS_CLAN_PLAYER_DATA_ARCHITECTURE.md) sowie Issues [#212](https://github.com/Smolmig/cwl_planer/issues/212), [#103](https://github.com/Smolmig/cwl_planer/issues/103), [#183](https://github.com/Smolmig/cwl_planer/issues/183) lesen. **Global identifizierbare Spieler/Angriffe und tenantprivate Clanverwaltung sind verschiedene Ebenen.** Niemals fremde Rohstatistik-/Profil-Tabellen per RLS öffnen, nie fremde Owner-Entscheidungen/Notizen teilen; nur berechtigt/vertraglich geprüftes minimales Beobachtungsprojekt vorsehen. Clash-War-Daten ohne vollständigen belegten Angriff/Missed-Log nicht als 0 werten. Wiederkehrer-Rang muss per Clan aktuell aus API kommen; historische Beförderungen bleiben Hinweise. Keine produktive Freigabe/Migration ohne Sicherheits-/Datenqualitätscheck, Staging, Tests und Rollback.

[#213](https://github.com/Smolmig/cwl_planer/issues/213) ist die spätere **vollständige manuelle UAT-Abnahme**. Bei der Abarbeitung des Feature-Backlogs kontinuierlich abnahmefähige Szenarien, Testdaten, bekannte offene iOS-/Android-/Live-CWL-Prüfungen und Reproduktionsschritte dokumentieren. Nach wesentlichen Features die Endcheckliste mit **jetzt ohne CWL testbaren** und **erst bei einer echten künftigen CWL möglichen** Schritten konsolidieren; erfolgreiche CI niemals als Beweis realer CWL-Funktion ausgeben.
