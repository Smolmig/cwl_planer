# Konzept: „Problem melden“ im Planer (Konzept, Stand 20.12.2026)

**Status:** nur Konzept, geplant. Nichts implementiert, nichts deployt, keine Edge-Function, keine Secrets, keine Supabase-Schreibaktion. Zuständig: [#448](https://github.com/Smolmig/cwl_planer/issues/448) (Anforderungen), Vorgänger-Audit [#46](https://github.com/Smolmig/cwl_planer/issues/46) (Kommentar 15.12.), Grind-Inbox [#466](https://github.com/Smolmig/cwl_planer/issues/466). Die Shell-Anbindung (#496) folgt später; dieses Dokument ändert keine Shell-Dateien.

## 1. Ausgangslage (im Code geprüft)

| Thema | Ist |
|---|---|
| Planer heute | `buildBugUrl()` in `cloud-app.html` öffnet ein vorausgefülltes GitHub-Issue (Nutzer braucht GitHub-Konto, keine Zustellbestätigung). Die URL enthält den vollständigen User-Agent, Profil-/Teilnehmerzahl, Kriegsgröße und Tage (Befund U8). |
| Grind heute | Anonyme Eingabe → RPC `cwl_grind_report_submit` (SECURITY DEFINER) → private Tabelle `private.cwl_grind_problem_reports` (kein Lesezugriff für anon/authenticated). Idempotenz über `request_id`, 15-Min-Duplikaterkennung, Limits (20/h, 100/Tag je Event, 250/Tag global), Receipt, Bereichsliste fest. Nur der Owner liest über `cwl_grind_report_manage`. |
| Benachrichtigung | Opt-in-Workflow ([GRIND_REPORT_NOTIFY.md](GRIND_REPORT_NOTIFY.md)): ein generisches GitHub-Issue ohne Inhalt, nur „es gibt offene Meldungen“. Eigene DB-Rolle liefert ein Boolean. |
| Aufbewahrung | Vorschlag in [GRIND_REPORT_RETENTION.md](GRIND_REPORT_RETENTION.md). Dort steht bereits: kein Rohtext automatisch in das öffentliche Repo, Schreibtoken nie im Client, serverseitige Issue-Erstellung nur mit freigegebener, bereinigter Nutzlast. |

Der Grind-Baukasten passt zu fast allem. Nicht passend ist die Bindung an Event/Spieler (`campaign_id`, `player_ref`) und das Prinzip „nie etwas automatisch öffentlich“. Letzteres wird gezielt für eine eng begrenzte technische Kategorie gelockert.

## 2. Empfehlung in einem Satz

**Gleiches Muster wie Grind, eigene Tabelle:** privat speichern ist immer der erste Schritt; nur ein bereinigter, aus festen Feldern gebauter technischer Bericht wird serverseitig als GitHub-Issue angelegt; alles Persönliche bleibt privat. Keine Meldeverwaltung im Planer, Bearbeitung weiter über Issues bzw. die bestehende private Inbox-Benachrichtigung.

## 3. Nutzersicht (wie Grind)

Ein Knopf „Problem melden“ öffnet einen kleinen Dialog: Bereich wählen, kurze Beschreibung (5–1200 Zeichen), Kasten „Das wird mitgesendet“ (ausklappbar, einzelne Angaben abwählbar), Senden. Erfolg erst nach bestätigter Speicherung (Receipt), dann „Danke, Meldung angekommen“ mit Kurznummer. Fehler/Limit/Offline mit klarem Text und Wiederholung (gleiche `request_id`, kein Doppelversand). Kein Konto, kein GitHub nötig. Gast darf melden (strengere Limits).

Bereiche, bewusst grob wie in Grind:

| Bereich | Behandlung |
|---|---|
| Technischer Fehler / App verhält sich falsch | **GitHub-Issue möglich** (Abschnitt 5) |
| Anzeige / Bedienung / Idee | GitHub-Issue möglich, gleiche Regeln |
| Falsche oder fehlende Spielerdaten, Statistik, Clanmitglieder | **nur privat** |
| Konto, Zugriff, Clan-Interna, Missbrauch, „etwas anderes“ | **nur privat** |

Die Einordnung wählt der Nutzer, serverseitig gilt zusätzlich der Filter aus Abschnitt 5. Im Zweifel privat.

## 4. Datenfluss

```
Dialog (Client) ──HTTPS──► Edge-Function report-intake  (öffentlich aufrufbar, kein Token im Client)
                              │ 1 Validieren (Bereich, Länge, erlaubte Kontextfelder)
                              │ 2 Rate-Limit + Spam-Prüfung
                              │ 3 Duplikat-Fingerabdruck
                              │ 4 INSERT private.app_problem_reports  (immer, zuerst)
                              │ 5 Receipt an Client  ◄── erst jetzt „Erfolg“
                              └ 6 falls öffentlich zulässig: Outbox-Eintrag
                                     │ (Wiederholung bei Fehler, max. n Versuche)
                                     ▼
                              GitHub-API „Issue anlegen“ (Secret nur in der Function,
                              Rechte: nur Issues schreiben, nur dieses Repo)
                                     ▼
                              Issue-Nr. in private Zeile zurückschreiben
Privat bearbeiten: bestehende generische Benachrichtigung (Boolean), Auswertung per Owner/SQL
```

Der Client ruft nur diese eine Function. Eine reine RPC wie bei Grind reicht nicht, weil GitHub nicht aus der Datenbank erreichbar sein soll und der Token dort nichts verloren hat. Die Datenbank-Logik (Limits, Idempotenz, Receipt) wird 1:1 nach dem Grind-Muster als SECURITY-DEFINER-Funktion gebaut, die Function ruft sie auf.

## 5. Datenkategorien: öffentlich oder privat

**Öffentlich im GitHub-Issue (feste Feldliste, nichts anderes):** generierter Titel (Bereich + Ansicht + Version), App-Version, Datenformat, Ansicht/Bereich in der App, Geräteklasse (Handy/Tablet/Desktop), Browserfamilie + Hauptversion, installierte PWA ja/nein, Theme, Rollenklasse (Gast/Mitglied/Editor/Owner, nicht die Person), Online-Status, bereinigter Fehlercode/Fehlerklasse mit Datei:Zeile (ohne Stack-Argumente), Receipt-Kurznummer, Label `user-report`, Umgebung (LIVE). Duplikat-Zähler.

**Optional öffentlich nur mit ausdrücklichem Haken und Vorschau:** der Freitext. Er wird nur übernommen, wenn der Server-Filter nichts findet: Spieler-Tags (`#ABC123`), E-Mail, Telefonnummer, URLs, Token-/Schlüssel-Muster, Supabase-/Clan-IDs, Discord-/Namensmuster aus der eigenen Mitgliederliste ist nicht prüfbar, deshalb der ausdrückliche Haken und der Hinweis „öffentlich und dauerhaft“. Bei Treffer: Text bleibt privat, Nutzer sieht den Grund.

**Immer privat (nur `private.app_problem_reports`, kein Lesezugriff für anon/authenticated/service_role):** Freitext (Standard), gehashte Konto-ID (nur Limit/Missbrauchsabwehr, nie öffentlich), Clan-/Profil-ID, Spielername/-Tag, Clan-Tag, Profil-/Mitgliederzahlen, Kriegsgröße/Tage, vollständiger User-Agent, IP (nicht gespeichert; für Limits nur täglich rotierender gesalzener Hash), Zeitstempel auf Minute genau, alle Meldungen der Bereiche „nur privat“.

Begründung: das Repo ist öffentlich, Issues werden indexiert und sind auch nach Löschen oft noch in Caches. Deshalb kein Rohtext als Standard.

## 6. Kontext automatisch erfassen

Ein kleines flaches Modul sammelt beim Öffnen des Dialogs nur Felder der Allowlist (Abschnitt 5), einen Ringpuffer der letzten 3 bereinigten Fehlerklassen (`window.onerror`/`unhandledrejection`, nur Klasse + Datei:Zeile, keine Nachrichtentexte mit Nutzerdaten) und den letzten Sync-Status als Zustandscode. Alles ist im Dialog sichtbar und abwählbar; was abgewählt ist, wird nicht gesendet. Der Server verwirft jedes Feld, das nicht auf der Allowlist steht.

## 7. Duplikaterkennung

Fingerabdruck = Hash aus Bereich, Ansicht, App-Version und Fehlerklasse (bei fehlendem Fehlercode nur die ersten Wörter des Titels, nur privat genutzt). Er steht in einer Zuordnungstabelle Fingerabdruck → Issue-Nummer, nicht in einer GitHub-Suche. Gleicher Fingerabdruck und Issue offen: kein neues Issue, privater Zähler +1, ein einziger Kommentar „weitere Meldungen: n“ bei 3, 10 und 25. Zusätzlich Idempotenz per `request_id` und 15-Min-Dopplung desselben Textes wie bei Grind. Geschlossenes Issue und gleiche Version: neues Issue mit Verweis; neuere App-Version: neues Issue.

## 8. Spam-Schutz

Mehrstufig, ohne externen Dienst im ersten Schritt: Allowlist/Validierung, Mindestlänge, Honeypot-Feld, Limit je gehashter Konto-ID und je rotierendem IP-Hash (Gast strenger), je Fingerabdruck, globale Tagesgrenze für Meldungen (Start 250, wie Grind) und eigene, niedrigere für **GitHub-Issues** (Start 20/Tag). Wird sie erreicht, werden Meldungen weiter privat gespeichert, es entstehen keine Issues mehr (Sicherung gegen Issue-Flut und gegen einen Missbrauch des GitHub-Kontingents). Optional später ein Captcha (z. B. Cloudflare Turnstile), nur wenn echter Missbrauch auftritt; wäre ein Drittanbieter und braucht eine Datenschutzentscheidung.

## 9. Datenschutz

- Sparsamkeit: nur Allowlist, kein vollständiger User-Agent, keine Profilwerte (schließt Befund U8).
- Transparenz: Dialog zeigt vor dem Senden genau, was privat und was öffentlich wird; kurzer Datenschutzhinweis, Link in die Hilfe.
- Einwilligung für öffentliche Texte aktiv (Haken, nicht vorangekreuzt).
- Speicherfrist: Vorschlag wie [GRIND_REPORT_RETENTION.md](GRIND_REPORT_RETENTION.md) (erledigt 14 Tage, offen 30 Tage nach Eingang, Vorschau vor Löschen, kein Auto-Löschen ohne Freigabe). GitHub-Issues enthalten keine personenbezogenen Daten, daher keine Löschpflicht außer bei versehentlicher Preisgabe (dann Issue löschen/redigieren, Hinweis im Runbook).
- Kein Kontaktkanal, keine Rückfrage an Nutzer; Rückmeldung nur indirekt über das Issue.
- LIVE und TEST strikt getrennt: TEST nutzt eine eigene Tabelle/Function im Test-Supabase und legt **keine Issues im Quellrepo** an (Trockenlauf, später Sandbox im Testrepo).

## 10. Wiederverwendung

| Wiederverwendet | Neu |
|---|---|
| Muster der RPC (Validierung, `request_id`, Receipt, Limits, 15-Min-Duplikat) aus `20261211071149_grind_private_problem_reports.sql` | Tabelle `private.app_problem_reports` + Outbox + Fingerabdruck-Tabelle (ohne `campaign_id`/`player_ref`) |
| Dialog-Aufbau und Texte aus `grind-public-app.mjs`/`grind-public-view.mjs` (Bereich, Beschreibung, Erfolg/Fehler) | Kontextkasten mit Abwahl, Vorschau öffentlich/privat |
| Generische Benachrichtigung (Boolean-Rolle, Workflow `GRIND_REPORT_NOTIFY_*`), erweitert um die neue Tabelle | Edge-Function `report-intake` (GitHub-Anbindung) |
| Aufbewahrungskonzept #452 | Flaches Client-Modul `report-dialog.mjs` mit Schnittstelle `CWLReport.open({view})` |
| Owner-Verwaltung bleibt wie Grind (#466), im Planer **keine** Verwaltung | |

Grind selbst bleibt unverändert (eigene Meldung, ohne GitHub-Automatik).

## 11. Anbindung an die App-Shell (später)

Die Shell ruft nur `CWLReport.open({view, role})`. Bis dahin bleibt der Knopf in der Shell ausgeblendet; in der Alt-Oberfläche bleibt die bisherige Meldung, als Zwischenstufe C6 (APP_CLEANUP_CONCEPT) optional mit datensparsamer Vorschau der GitHub-URL ohne User-Agent/Profilwerte (1–2 Tage). Neue Modulnamen flach (`report-*.mjs`), Eintrag in die Service-Worker-Regex nicht vergessen.

## 12. Phasen und Gates

1. **Konzept (dieses Dokument)** und Entscheidungen unten.
2. Migration + SQL-Tests (Limits, Idempotenz, Duplikat, keine Leserechte) in isolierter Umgebung, kein Produktivlauf.
3. Edge-Function mit Trockenlauf-Schalter (speichert, ruft GitHub nicht), Tests mit Fixtures, Allowlist-/Filter-Tests inklusive Missbrauchsfälle (Tags, E-Mails, Tokens).
4. Client-Dialog, Mobile 320/390/430 und Desktop, alle Themes, Beobachter/Gast.
5. TEST-Deployment (separate Freigabe), Trockenlauf, dann Sandbox-Issues im Testrepo.
6. **Produktivgate (separate Freigabe von Oliver):** Secret durch Owner außerhalb des Chats setzen (GitHub-App oder fein granuliertes Token, nur „Issues: write“ auf `Smolmig/cwl_planer`), Migration/Function LIVE, Limits bestätigt, Runbook (Kill-Switch: Secret entfernen → nur privat), erster markierter Live-Test.

Aufwandsschätzung: Phasen 2–4 grob 6–9 Tage Entwicklung; Zwischenstufe C6 1–2 Tage.

## 13. Offene Produktentscheidungen (Empfehlung jeweils zuerst)

1. **Freitext öffentlich?** Empfehlung: Standard privat, öffentlich nur mit aktivem Haken + Vorschau + Filter. Alternative: nie öffentlich (Issues nur strukturierte Daten, weniger nützlich), oder Standard öffentlich nach Filter (nicht empfohlen).
2. **Gäste dürfen melden?** Empfehlung: ja, strengere Limits.
3. **Captcha/Drittanbieter?** Empfehlung: zunächst nein, nur bei echtem Missbrauch.
4. **Zwischenstufe C6** (datensparsame GitHub-URL ohne User-Agent) schon vor dem Backend? Empfehlung: ja, klein und löst U8 sofort.
5. **GitHub-Zugang:** Empfehlung GitHub-App (nur Issues, nur dieses Repo) statt persönlichem Token; Einrichtung durch den Owner.
6. **Ablageort der Issues:** Empfehlung Quellrepo mit Label `user-report`, nicht das Testrepo.

## 14. Nicht-Ziele

Keine Meldeverwaltung/Inbox im Planer, kein Chat/Rückfragekanal, keine Änderung an Grind-Meldung, Qualifikation, Ziehung, Planungssolver, RLS bestehender Tabellen, keine Veröffentlichung von Spielernamen/-tags, keine automatische TEST→LIVE-Übernahme.
