# Sichere gemeinsame Mitgliedervorgaben (#389 / #390)

Stand 03.12.2026: v1.45.3 offiziell getaggt, main-Push-CI grün. Merge-Bausteine auf isoliertem Entwicklungsbranch; **keine aktive Cloud-Speicherintegration**.

## Begrenzter erster Anwendungsfall

Nur bereits bestehende Mitglieder und klar definierte Teilnahmeregeln: Teilnahme, FIX, Soll-Einsätze, Rotation, einzelne AUTO/MUSS/RAUS-Tage. Unterschiedliche Spieler oder unterschiedliche Tagesregeln desselben Spielers können kombiniert werden; identische Änderungen benötigen keine zweite Revision. Abweichende Werte desselben Felds oder voneinander abhängige Regeln desselben Spielers bleiben echte Konflikte. Unbekannte oder nicht passende Altprofile, Kader-/Tagwechsel, Notizen, Konfiguration, Archiv, Notfallzustand, Saison-/Live-Snapshot-Änderungen werden nicht automatisch zusammengeführt.

Der erste Retry ist auf eine frisch bestätigte laufende CWL begrenzt. Unbekannte zukünftige Gegner sind vorläufig; ein vorher bekannter, jetzt fehlender oder veränderter Krieg führt zur sicheren Ablehnung. Tatsächliche Aufstellungen bereits gestarteter Tage sind ausschließlich read-only Locks für die Machbarkeitsprüfung, keine neuen gespeicherten Locks. Vorbereitung innerhalb von 30 Sekunden vor Kampfbeginn nicht automatisch bearbeiten. Datenfrische maximal 15 Sekunden zwischen Beobachtung und Retry (konservative Pilotgrenze; später messen). Keine Leistungsgewichte ändern.

## Bausteine

- cloud-member-rule-merge.mjs: reiner Drei-Wege-Vergleich; lokale Intent-Deltas aus normalisierter Basis auf exakte Raw-Serverbasis projizieren, keine stillen Normalisierungsänderungen speichern.
- cloud-member-rule-retry.mjs: begrenzter Ablauf readLatest → scope/Revision prüfen → Merge → readObservation → aktuelle Phase und tatsächliche Kader prüfen → Gesamt-Solver → commitChecked. Nur ein checked Retry; kein Loop.
- isCurrent muss Benutzer, Account-Epoch, Clan, Rolle, Revision, Zyklus, Planfreigabe und unveränderten lokalen Entwurf prüfen. Alte Antworten niemals in einen anderen Kontext übernehmen. Neue lokale Änderungen während des Commits bleiben erhalten (mayHydrate=false); erst neue Basis laden und neuen Entwurf separat abgleichen. Verlorene Bestätigung = commit_outcome_unknown, mustReadLatest=true, kein blindes Wiederholen. Auch eine idempotente Änderung muss die exakt aktuelle Revision bestätigen, ohne sie zu erhöhen.

## Notwendiger atomarer Serververtrag vor Aktivierung

Read-only Produktionsinspektion: cwl_cloud_profiles hat RLS mit private.cwl_plan_can_write; Trigger private.cwl_plan_write_guard hält Review-Zeile FOR SHARE und prüft Schreibrecht. Vorhandene checked RPCs betreffen Freigabe und Vorschläge, **kein allgemeiner CAS mit erwarteter Revision UND Zyklus/Saison/Sperre**. Eine vorausgehende Clientabfrage allein garantiert nicht, dass die Freigabe zum Commitzeitpunkt identisch ist.

Benötigt: atomare, rollenbeschränkte Operation mit exakt erwartetem Clan, Actor, Rolle, Zyklus, Saison, Sperrstatus, Revision und Raw-Profil. Frische Phase und Merge/Plan-Machbarkeit serverseitig anhand autoritativer Daten prüfen bzw. in autorisiertem Edge-Pfad verifizieren; keine vom Browser behauptete Beobachtung als alleinige Autorität. Schreibpfad darf nur geprüfte Mitgliedervorgaben ändern und bestehende Schutzmechanismen nicht umgehen. Kein pauschales UPDATE für beliebige Profile via neue privilegierte RPC. Auch bei requiresWrite=false muss die Operation scope/revision/profile bestätigen und ohne UPDATE zurückkehren. Bei echter Änderung genau eine Revision und normale Audit-/Snapshot-Trigger. Bei konkurrierendem Write oder Sperr-/Zykluswechsel ablehnen; Lock-Reihenfolge und mögliche Deadlocks mit Freigabe-/Rollover-Pfaden gezielt testen. Rechteentzug zwischen Read und Commit muss geprüft werden; keine neue Rolle oder Schreibrechte für Viewer. Kein Service-Role-Key im Browser. Kein Ausweichen auf ungesichertes direktes UPDATE bei fehlender RPC.

Vor Einführung: lokale SQL-Migration mit Supabase CLI generieren und im isolierten Auth-/Server-Test ausführen (CLI/psql in der gegenwärtigen Tool-Umgebung nicht vorhanden); bestehende RLS-, Trigger- und Freigabe-Verträge beibehalten, Grants/Advisors prüfen, echte Zwei-Client-Transaktions-Races abdecken. Erst anschließend frontend adapter anbinden: stale CAS oder konkurrierender Remote-Poll mit lokalem Entwurf, kein Save während offener Vorschlagsphase, eine begrenzte Retry-Operation, UI-Ausgabe nur für echte Konflikte. Gemeinsame Änderungshistorie/Benachrichtigung enthält konkrete Felder, keine unnötigen Erfolgspopups.

## Abnahmekriterien

- Zwei getrennte Browser ändern verschiedene Spieler, beide Werte bleiben im Serverprofil, Revisionen stimmen.
- Identische Änderung: kein unnötiger Write.
- Widerspruch, unmachbare Kombination, dritter Writer, neue Saison, neuer Krieg, Rechteentzug, Plansperre, verlorene Bestätigung, neuer lokaler Entwurf: kein Datenverlust und keine ungesicherte Wiederholung.
- Aktuelle/abgeschlossene Aufstellungen, Profile anderer Clans, Archiv und Vorschläge bleiben geschützt.
- Tatsächliche Nutzungszeit vom ersten Save bis zum gültigen intelligenten Serverergebnis separat messen; nicht mit Solverzeit verwechseln.

Keine produktive Migration oder neue Schreibrechte vorgenommen. Der Retry-Controller ist ein getesteter bzw. CI-geprüfter Kandidat mit injizierten Adaptern, nicht bereits produktiv funktionsfähig.

## Phase 2b: serverseitige Prüfgrenze (isoliert)

- `cloud-member-rule-server-guard.mjs`: authentifizierter Actor ausschließlich vom vertrauenswürdigen Serveradapter; aktuelle Berechtigung und Raw-Profil lesen, vollständigen erwarteten Scope/Revision/Profil abgleichen, Kandidaten aus dem tatsächlichen Serverprofil rekonstruieren. Jede Änderung außerhalb erlaubter Mitgliedervorgaben (einschließlich manipuliertem updatedAt) ablehnen. Clash-Beobachtung unabhängig abrufen, Browserzeitstempel ignorieren, echten Solver serverseitig ausführen. Für idempotente Bestätigung keine Revision erhöhen.
- Der Client-Controller und die Server-Prüfgrenze unterscheiden explizite atomare Ablehnung mit garantiertem Nichtschreiben (`ok:false,written:false`) von unbekanntem Ausgang (fehlende, falsche oder verlorene Bestätigung). Letzterer erfordert neuen autorisierten Read; niemals blind wiederholen. Start-/Endzeit muss mit dem bekannten Krieg übereinstimmen, Zeitgrenze wird nach Solver erneut geprüft, ohne nochmals zu lösen.
- `atomicCommit` bleibt ein injizierter Vertrag: atomare DB-Transaktion muss Actor/Rolle/Clan/Zyklus/Saison/Sperre/Revision/Raw-Profil und Ablaufzeit (Datenbankuhr) am tatsächlichen Commit überprüfen; auch bei No-op. Der Prototyp ist keine autorisierte HTTP-Route, keine Migration und kein produktiver Adapter. Keine Browserdaten als Berechtigungsnachweis, kein direktes UPDATE-Fallback.
- Acht zusätzliche Regressionen (2 Client- und 6 Serverfälle): fehlende Bestätigung nach tatsächlichem Write, Wechsel der Kriegszeit und Überschreiten der Phasengrenze, unabhängige Serverbeobachtung, Identitäts-/Rollen-/Scope-/Profilmanipulation, Feld-/Metadateninjektion, No-op, stale Beobachtung, Rechteentzug zwischen Read und CAS, verlorene Bestätigung. In-Memory-Transaktionsadapter simuliert Vertrag; keine echte Postgres-Race-Abnahme.
- Nächster Schritt unverändert: atomare SQL-Implementierung + lokale Auth-/SQL-Race-Tests, anschließend produktiven Edge-/Browseradapter anbinden. CLI/psql fehlten in bisheriger Arbeitsumgebung; keine produktive SQL-Änderung als Ersatz.
