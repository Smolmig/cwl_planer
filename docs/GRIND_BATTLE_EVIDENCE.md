# Ranked / Multiplayer: persistente Battlelog-Evidenz (#351 / #366)

10.12.2026 – isolierter Referenzkern, kein Release. Live-Probe 48372646001 hat ranked/homevillage (case-folded), Angriff/Verteidigung, Zeit und Sterne bestätigt. Ligagruppen-Logs ohne belegte eindeutige ID oder Zeit dürfen nicht zu Battlelog-Angriffen addiert werden.

- Bounded Batch (max. 200 Einträge als technischer Schutz, nicht API-Limit), Profilidentität und angefragte Route durch vertrauenswürdigen Caller, keine Zukunftszeit, nur explizite Modi und eigene Angriffe. Keine Abfrage in diesem Paket.
- Alle gültigen Varianten über Polls behalten, exakte Wiederholungen deduplizieren. Bei widersprüchlichem Modus/Sternen/Zerstörung/Gegner am selben Spieler-Zeitpunkt die gesamte Identität quarantänisieren, nicht latest-wins. Optional fehlender Gegner ist keine zweite Identität. Vor offizieller Ziehung unklare Fälle auflösen; bereits offizielle Belege unverändert.
- Ranked: Angriffe einschließlich 0 Sterne, Sterne und Dreier; Multiplayer: nur Siege ab einem Stern. Keine Prozentquote, Turnierabschlüsse oder Aufstiege ohne verifizierten Nenner bzw. vollständige Saisoninformationen. Fehlende Daten bleiben offen.
- Battlelog ist accountweit. Der Referenzkern rechnet nur in explizit übergebenen extern belegten Mitgliedschaftsintervallen, nimmt niemals automatisch kontinuierliche Mitgliedschaft zwischen zwei Roster-Polls an. Kurze Leave/Rejoin-Lücken sind mit vorhandenen Beobachtungen möglicherweise nicht beweisbar. Bis zur belastbaren Scope-Regel keine neuen Clan-Gutschriften und keine aktive Metrik. Kein Fremdclanimport.
- Nächste Schritte: private append-only Speicherung/Conflict-Replay und ACL, tatsächlicher Scope-/Rostervertrag, begrenztes Polling nur bei passenden Kampagnen, Lückenanzeige, Backup/Restore, produktive Verfügbarkeitsfreigabe. Öffentliche Seite später.

Keine Datenbankmutation, kein Collector-Deployment, keine Kampagne oder Ziehung. Noch keine Freigabe von Ranked/Multiplayer/Legend oder Clanspielen.

## Isolierte SQL-Speicherung 10.12.
Private append-only Varianten mit Tenant/Clash-Clan/Spieler/Zeit/Modus/Sternen/Zerstörung/Gegner, numerisch kanonische Dedupe-Schlüssel, Service-only private Funktionen und RLS. Reconciliation liefert Konfliktzeilen ohne Leistungswerte, optionaler Gegner wird nur ergänzt. Atomare Batchprüfung, Fremdscope, halboffenes Zeitfenster und ACL im lokalen Supabase CI-Fixture; noch kein CI-Ergebnis. Kein öffentliches RPC, keine Clan-Gutschrift aus den accountweiten Daten. v1.53.0-Stand als Basis übernommen. Vor produktiver Nutzung Scope-/Retention-/Backup- und Collector-Gates.
