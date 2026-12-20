# Konzept: „Problem melden“ im Planer (Konzept, Stand 20.12.2026)

**Entscheidungen von Oliver (20.12.2026, Abschnitt 13) sind eingearbeitet.** Umsetzung (Migration, Function, Dialog) erst **nach** der App-Integration (#496); bis dahin nur dieses Konzept.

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

## 7. Duplikaterkennung (Grundsatz: im Zweifel getrennt)

Verschiedene Fehler dürfen nie versehentlich zusammenfallen. Deshalb gilt:

- **Zusammengefasst wird nur bei identischer technischer Signatur:** gleiche Fehlerklasse **und** gleiche Fundstelle (Datei:Zeile) **und** gleiche Ansicht **und** gleiche App-Version (Haupt- und Nebenversion, Patch zählt mit). Der Fingerabdruck ist ein Hash genau dieser vier Werte.
- **Meldungen ohne technische Signatur** (nur Freitext, „sieht komisch aus“, Datenfehler, alle privaten Bereiche) werden **nie** automatisch zusammengefasst. Jede bekommt ihren eigenen Eintrag. Einzige Ausnahme ist die Wiederholung derselben Sendung (`request_id`, identischer Text innerhalb 15 Min, wie Grind).
- Freitext, Titel und Wortähnlichkeit fließen **nicht** in den Fingerabdruck ein.
- Zusammenfassung nur in Issues, die dieser Dienst selbst angelegt hat; Zuordnung Fingerabdruck → Issue-Nummer in einer Tabelle, keine GitHub-Suche.
- Bei Treffer: privater Eintrag wird trotzdem **immer** gespeichert (nichts geht verloren, jede Meldung behält ihren Text und Kontext), am Issue steigt nur ein Zähler; Kommentar bei 3, 10 und 25.
- Mögliche Dubletten ohne Signatur werden höchstens als privater Hinweis „ähnlich wie Meldung X“ markiert, nie automatisch verbunden.
- Geschlossenes Issue und gleiche Version: neues Issue mit Verweis; neuere Version: neues Issue.
- Tests: Fixturen mit ähnlichen, aber verschiedenen Fehlern (gleiche Ansicht, andere Zeile; gleiche Zeile, andere Version; zwei Freitexte gleichen Bereichs) müssen getrennt bleiben.

## 7a. Zugang des Betreibers zu privaten Meldungen

Ziel: komfortabel, ohne Verwaltung im Planer, ohne regelmäßige SQL-Abfragen.

**Empfehlung: privates Meldungs-Repository auf GitHub** (z. B. `Smolmig/cwl-reports-private`, privat, ohne Code). Dieselbe GitHub-App (nur Issues) legt dort pro Meldung ein **privates Issue** an: Bereich, Freitext, voller technischer Kontext, Receipt, Verweis auf das öffentliche Issue falls vorhanden. Spielerdaten (Name/Tag) nur, wenn der Nutzer sie im Dialog angegeben hat. Vorteile: Benachrichtigung per GitHub-App/Mail auf dem Handy, Labels, Suche, Schließen = erledigt, keine neue Oberfläche, kein neuer Dienst. Die Datenbank bleibt die führende Quelle (Outbox wiederholt bei Fehlern); die Aufbewahrungsregel wird auf die Kopie übertragen (Issue nach Erledigung schließen, nach der Frist löschen).

Zu beachten: private Repos sind weiterhin ein Drittanbieter (GitHub), die Kopie unterliegt dem gleichen Löschkonzept; neues privates Repo anlegen braucht deine Zustimmung (nicht ohne Freigabe).

Alternativen: (b) nur die vorhandene generische Boolean-Benachrichtigung plus Owner-Auswertung (kostet wieder manuelle Abfragen, nicht empfohlen); (c) Discord-Webhook in einen privaten Kanal (neuer Drittanbieter, Schlüssel, schwerer zu durchsuchen).

**Entschieden (Oliver, 20.12.2026):** separates privates Meldungs-Repository ist der Weg. Das Repo wird **noch nicht angelegt**; Umsetzung nachrangig, Fokus bleibt auf der vollständig integrierten neuen TEST-App.

**Auswertung durch berechtigte Agenten (später):** Berechtigte Agenten (Zugriff nur nach ausdrücklicher Freigabe, nur lesend/kommentierend im privaten Repo) dürfen Meldungen sichten und bestehenden Entwicklungsissues im Quellrepo zuordnen. Regeln dafür:
- Die Zuordnung ist ein Vorschlag mit privatem Verweis; die öffentliche Seite bekommt nur bereinigte, neu formulierte Sachaussagen (technischer Befund, Version, Ansicht), **nie** Freitext, Namen, Tags, Clan-/Konto-IDs, Receipts oder wörtliche Zitate.
- Ein Verweis vom öffentlichen Issue auf das private ist nur die Nummer (bei Fremden ohne Zugriff nicht auflösbar), kein Inhalt.
- Vertrauliche Bereiche (Spielerdaten, Konto, Missbrauch) werden nie einem öffentlichen Issue zugeordnet, nur intern zusammengefasst.
- Zuordnung und Veröffentlichung bleiben Entwickler-/Reviewer-Entscheidung, keine unbeaufsichtigte Automatik; ein Test/Checklistenpunkt prüft vor jedem öffentlichen Kommentar auf Tag-/E-Mail-/Token-Muster.

Grind-Meldungen bleiben wie bisher in ihrer eigenen Inbox (#466).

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

## 11. Anbindung an die App-Shell und Altfunktion

Die Shell ruft später nur `CWLReport.open({view, role})`; bis dahin ist der Knopf dort ausgeblendet. Neue Modulnamen flach (`report-*.mjs`), Eintrag in die Service-Worker-Regex nicht vergessen.

**Prüfung der Altfunktion (20.12.):** `buildBugUrl()` und der Knopf `reportBugBtn` stehen in `cloud-app.html` (und `index.html`), `cloud-sync.mjs` listet `reportBugBtn` in einer Steuerungsliste. Der #496-Branch (`claude/project-thread-mrqzje`) ändert `cloud-app.html` an rund 275 Zeilen und `index.html`/`cloud-sync.mjs`; zusätzlich greift `scripts/ui-practice-review.cjs` auf den Knopf zu. Eine Änderung oder Deaktivierung jetzt würde dieselben Dateien berühren und Konflikte in #496 riskieren.

**Folge:** Jetzt wird nichts umgesetzt und nichts deaktiviert. Die Datensparsamkeit (kein User-Agent, keine Profilwerte, Vorschau mit abwählbaren freiwilligen Angaben) kommt als erste kleine Änderung auf dem integrierten Stand (Änderung nur in `buildBugUrl()`, `index.html` gleichlautend, Test für „kein UA/keine Zahlen in der URL“). Eine Deaktivierung wäre nur nötig, falls die Altfunktion vor der Integration veröffentlicht würde; dann als eigener Mini-PR nach Abstimmung mit dem #496-Thread. In der Shell bleibt der Knopf bis zur neuen Funktion ausgeblendet.

## 12. Phasen und Gates

1. **Konzept (dieses Dokument)** und Entscheidungen unten.
2. Migration + SQL-Tests (Limits, Idempotenz, Duplikat, keine Leserechte) in isolierter Umgebung, kein Produktivlauf.
3. Edge-Function mit Trockenlauf-Schalter (speichert, ruft GitHub nicht), Tests mit Fixtures, Allowlist-/Filter-Tests inklusive Missbrauchsfälle (Tags, E-Mails, Tokens).
4. Client-Dialog, Mobile 320/390/430 und Desktop, alle Themes, Beobachter/Gast.
5. TEST-Deployment (separate Freigabe), Trockenlauf, dann Sandbox-Issues im Testrepo.
6. **Produktivgate (separate Freigabe von Oliver):** Secret durch Owner außerhalb des Chats setzen (GitHub-App oder fein granuliertes Token, nur „Issues: write“ auf `Smolmig/cwl_planer`), Migration/Function LIVE, Limits bestätigt, Runbook (Kill-Switch: Secret entfernen → nur privat), erster markierter Live-Test.

Aufwandsschätzung: Phasen 2–4 grob 6–9 Tage Entwicklung (inkl. privates Repo-Relay), Zwischenstufe C6 1–2 Tage. **Start erst nach der App-Integration.**

## 13. Produktentscheidungen (Oliver, 20.12.2026)

1. **Freitext:** standardmäßig privat; öffentlich nur nach bewusster Zustimmung (aktiver Haken, nicht vorangekreuzt), Vorschau und sicherer Serverprüfung. Bei Filtertreffer bleibt er privat.
2. **Gäste** dürfen mit strengeren Limits melden.
3. **Captcha** erst bei tatsächlichem Missbrauch.
4. **Alte Meldefunktion** datensparsamer gestalten, sofern ohne nennenswerte Verzögerung der App-Integration möglich, sonst vorübergehend deaktivieren. Prüfung: Konflikt mit #496 (Abschnitt 11), daher erst nach der Integration; jetzt keine Änderung.
5. **GitHub-App** (nur Issues, nur die nötigen Repos) und Label `user-report`; öffentliche Issues im Quellrepo.
6. **Privater Betreiberzugang** ohne Verwaltung im Planer und ohne SQL: Vorschlag privates Meldungs-Repo (Abschnitt 7a). **Entschieden:** privates Meldungs-Repo, noch nicht angelegt, Umsetzung nachrangig; Auswertung durch berechtigte Agenten siehe 7a.
7. **Duplikate** dürfen verschiedene Fehler nie zusammenfassen (Abschnitt 7).
8. Entwicklungsfokus bleibt auf der App-Architektur (#496); Umsetzung danach.

## 14. Nicht-Ziele

Keine Meldeverwaltung/Inbox im Planer, kein Chat/Rückfragekanal, keine Änderung an Grind-Meldung, Qualifikation, Ziehung, Planungssolver, RLS bestehender Tabellen, keine Veröffentlichung von Spielernamen/-tags, keine automatische TEST→LIVE-Übernahme.
