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

## Phase 3a: atomarer SQL-Ticket-Prototyp

- `supabase/experimental/member-rule-commit-ticket.sql`: service-only issuer fixes actor, exact scope/revision/raw profile, candidate and maximum 15-second deadline. Private ticket table with RLS and no end-user grants; only trusted server can issue. Public redemption wrapper invokes a restricted private definer with original caller auth.uid(); no synthetic JWT, no service role in browser. Lock ticket, clan, membership, review and profile with NOWAIT; reject changed role, lock, cycle, season, tag, raw profile, revision or expiry. Normal update invokes existing plan guard, audit, revision and snapshot triggers. No-op confirms without updating. Post-update deadline/revision violation rolls back write and trigger effects. Competing lock may roll back ticket consumption too; adapter must not retry automatically.
- SQL defense in depth also rejects non-member and non-rule metadata changes at issuance. It does NOT calculate strategy; issuance must only be available to the previously implemented server validation boundary, not to an arbitrary profile endpoint. Real GoTrue verification and independent Clash observation are still required.
- `tests/sql/member-rule-commit-ticket-fixture.sql`: role/grant checks, stolen and replayed ticket, exact revision, changed lock/role/cycle, expired ticket, no-op, forbidden configuration, actual audit actor and snapshot. `tests/sql/member-rule-commit-races.sh`: two PostgreSQL sessions; conflicting row locks and two tickets competing for same revision. Tests use synthetic records only. Workflow `member-rule-atomic-sql.yml` generates candidate migration via pinned Supabase CLI on disposable localhost DB, uses selected existing migrations, and exports artifact only on success. No production migration installed; selected schema is not yet a full production-schema equivalence proof.
- Architectural decision: use server-issued one-use ticket instead of impersonating auth.uid() with a service-role write. Server adapter must keep ticket internal, redeem with verified user's token and never expose service secret. Expired tickets cleaned on next issuance for same actor; before production add bounded global expiry cleanup and issuance rate/size limits, verify advisors, complete schema parity and genuine HTTP JWT tests. After SQL CI: inspect logs, repair fixtures or code if needed, test full current guards including rollover/finished season and account/session revocation, then implement edge adapter and browser save adapter. No production release.

## Phase 3b: aktuelle Basis und echte HTTP-Abnahme

- Branch auf v1.46.1 main e541d14 aktualisiert; keine überlappenden fachlichen Dateien. Produktive Profil-Trigger read-only abgeglichen (Audit, Snapshot, Plan-Guard, Revision).
- Issuer mit separatem kurzen Advisory Lock, höchstens acht offene Tickets je Actor/256 insgesamt und global begrenzter Bereinigung von bis zu 128 abgelaufenen Tickets pro Ausgabe. Keine Warteschleife und kein Rechtezuwachs. Bei Auslastung sicher ablehnen.
- Echte GoTrue-Passwortsessions und PostgREST-Test für zwei parallele Benutzer, Race mit exakt einer Revision, anschließend geprüfter kombinierter Kandidat, No-op, fremde/stale Tickets, Sperre und Rollenentzug mit altem JWT, Ticketlimits und globaler Ablaufbereinigung. Kombinierter Kandidat in dieser SQL/HTTP-Fixture wird bewusst als vertrauenswürdiger Testserver ausgestellt; die echte Edge-/Solver-Integration wird separat geprüft.
- Neue CI ausstehend; keine Produktivmigration oder Freischaltung.

## Phase 3c: Edge-Adapter

- Erste SQL-CI 47183270607 fand fehlendes UPDATE-Spaltenrecht für FOR UPDATE SKIP LOCKED bei der ablaufenden Ticketbereinigung. 670e458 vergibt nur UPDATE(valid_until) an service_role, keine Browserrechte.
- Neue getrennte Edge-Funktion coc-member-rule-commit standardmäßig deaktiviert. GoTrue /auth/v1/user verifiziert Identität; Scope und Profile ausschließlich unter Original-JWT lesen, unabhängige frische offizielle Gruppen-/Kriegsabfrage, dann Guard und Solver. Service-only Ticketausgabe, Einlösung ausschließlich unter Original-JWT, Ticket nie an Browser. Größen-/Zeitgrenzen, kein direkter Update-Fallback. Unklare Bestätigung führt zu read-first. Fünf-Tages-Format mit expliziten leeren Padding-Tagen unterstützt.
- Ergänzte Edge-Adapter-Tests (mock fetch, tatsächlicher Solver), nicht mit echter HTTP-Abnahme verwechseln. Echte GoTrue/PostgREST SQL-UAT läuft separat. Browserintegration und produktive Aktivierung noch offen.

## Phase 4a: echter Cloud-Speicheradapter

- HEAD 8755365: 1202/1202 Regression, historische SQL, atomare SQL/echte JWT-HTTP-UAT grün. CLI-Migrationskandidat aus erfolgreichem Lauf 47183849439: 20261203192030_cwl_member_rule_commit_ticket.sql. Noch keine Prod-Migration.
- Stale gewöhnlicher Save und Remote-Poll mit lokalem Entwurf nutzen denselben einmaligen checked Retry. Kein direkter UPDATE des Merge-Kandidaten. Bekannter Remote-Stand überspringt nutzlosen stale CAS. Rohprofil und normalisierte Basis getrennt; aktuelle Benutzer-/Clan-/Rollen-/Zyklus-/Sperr-/Draft-Prüfung vor und nach jedem Await. Edge prüft frische Clash-Daten unabhängig; Browser behauptet keine frische Beobachtung aus Statuscache.
- Erfolgreicher Merge/No-op ohne Popup, bestehender Same-Clan-Renderpfad; konkreter Spieler/Tag/Wert bei Konflikt. Offener Dialog verzögert Abgleich; neuer Draft vor Commit separat retrybar, nach erfolgtem/unklarem Commit derzeit bewusst geschützt statt überschrieben. Keine automatische Neu-Speicherung eines unklaren Ergebnisses. Weiteres Paket: sichere automatische Weiterführung neuer Drafts nach bestätigtem Commit sowie echte Browser-Zwei-Client-Abnahme. VM-Tests führen realen Save-Adapter + tatsächlichen Guard/Solver mit simuliertem Transport aus; keine Behauptung echter Browser-UAT. Feature weiterhin serverseitig deaktiviert.

## Phase 4b: neuere Entwürfe und Browser-Abnahme

- 31c435f: 1207/1210 Regression; acht neue Save-Adapter-Tests bestanden. Drei ältere Testumgebungen scheiterten an geänderter Signatur bzw. fehlendem Clan-Kontext. 0d6e2a8 ergänzt Kontext; 1214/1214 Regression, historische SQL, atomare SQL/JWT-HTTP-UAT grün.
- Nach bestätigtem Merge darf genau ein weiterer, unabhängiger Mitgliedsregel-Entwurf mit neuer Servervalidierung und CAS auf die bestätigte Basis folgen. Revert während laufendem Save ist neue Absicht. Keine gewöhnliche UPDATE-Ausweichroute. Weitere Eingabe während der zweiten Anfrage, echte Konflikte, unbekannter Ausgang oder Scopewechsel bleiben geschützt. Keine Endlosschleife.
- Neue Chromium/WebKit Zwei-Browser-Prüfung mit echter App-Shell, tatsächlichen Tagesregel-Buttons, extrahiertem Cloud-Speicheradapter, lokalem synthetischen HTTP-Backend und echtem Guard/Solver; nicht mit kompletter produktiver Edge-/Auth-Integration gleichsetzen. Echte JWT/PostgREST-Races separat bestanden. Neue CI ausstehend; keine Produktivänderung.
