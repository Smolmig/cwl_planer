# Dauerhaftes CWL-Staging und ClashPerk-Abnahme

## Betriebsstand 16.12.2026 · Produktionsfreigabe gesperrt

[Staging-PR #493](https://github.com/Smolmig/cwl_planer/pull/493) für #213/#269/#468. Private ChatGPT Site „CWL Planer – TEST“, eigener HTTPS-Origin, nur für den Site-Inhaber. Die Adresse steht in der privaten Übergabe. App-Basis `c4767fb4a1e2354cbe874abf4f068c20d5d1d730` (v1.74.0), Build-Werkzeuge `9a2db81`, Site-Commit `44921aae5a6e949eb1fa834d896446042e321aa2`. Hosting meldet Erfolg. Endgerät, HTTPS-Abruf und GoTrue-Login offen. Cloud-Egress blockiert die Zielhosts mit 403. Keine Veröffentlichung von #492, keine Produktionsaktion.

### Zugang, Reset und Prüfung

1. Im Supabase-Dashboard ausschließlich **cwl-planer-staging** (Paris, Free, Ref `pstthfgrkoklqstyftnx`) öffnen. Im privaten SQL-Editor als Administrator bei der ersten Nutzung die Funktion `rotate_logins()` im Schema `cwl_staging_pstthfgrkoklqstyftnx` per SELECT aufrufen. Das Ergebnis enthält vier neue Passwortpaare. Nur im Passwortmanager sichern. Jede Wiederholung rotiert alle vier und löscht Refresh-Sitzungen. Bereits ausgestellte JWTs können bis zum Ablauf gültig bleiben. Keine Ergebnisse in Logs, Tickets oder Screenshots.
2. Owner, Vize (editor) und Beobachter (viewer) gehören zu TEST Aurora. Owner B gehört ausschließlich zu TEST Borealis. Im privaten Site-Kontext getrennte Browserprofile nutzen. Keine Produktivkonten, Einladungen oder realen Exporte. Der App-Build sperrt Registrierung, Kontowechsel per Link, Passwortmails und Edge-Aufrufe. Die serverseitige Auth-Konfiguration für öffentliche Registrierung separat vor jeder Ausweitung des Zugriffs prüfen.
3. Vor dem Reset Testarbeit beenden und alle Clients schließen. Im selben Staging-SQL-Editor [reset.sql](../scripts/staging/reset.sql) vollständig ausführen. Eine Transaktion ersetzt die beiden festen Testclans einschließlich abhängiger Daten. Fremde IDs und Konten bleiben bestehen. Bei geändertem Owner/Namen oder fehlendem privaten Marker bricht die Operation ab. Kein allgemeines DB-Reset. Danach [check.sql](../scripts/staging/check.sql) ausführen, Clients abmelden und bei Bedarf ausschließlich die Daten der Test-Origin löschen. [accounts.sql](../scripts/staging/accounts.sql) ist nur für eine leere Auth-Instanz mit vorhandenem Marker.
4. Erwartet je Clan 18 Spieler, ein importierter CW und ein synthetischer API-CWL mit je einem Angriff, ein Ranked-Fakt und ein Grind ohne Ziehung. Lücken sind keine belegten Fehlangriffe. SQL-Proben prüfen eigene Profile, Statistikzugriff und -schreiben, fremde Clans, Ranked und Owner-Sicht. Zwei Resets, vier Rollen und vier Passwort-Hash-Prüfungen erfolgreich. Keine HTTP-Abnahme daraus ableiten.

### Schema und Abweichungen

Quelle ist der oben genannte main-Commit. Staging-Historie in Supabase, Nummern entsprechen den **ab 1** lexikografisch sortierten SQL-Dateien unter supabase/migrations an genau diesem Commit. Gruppen 1, 2–10, 11–42, 46–68, 69–80, 81, 83–97, 99–110 (ohne 107), danach synthetic_auth. Vor 69 zusätzlich die sechs scripts/cwl-*-release.sql in Reihenfolge atomic-rollover, goldpass-official, goldpass-fair-rules, activity-campaign, activity-member-marks, activity-person-pool. Äußere BEGIN/COMMIT bei Gruppierung entfernt. Kein pauschales db push oder automatisches Nachziehen der Produktionshistorie.

- Ausgelassen sind Collector-HMAC, Cron, pg_net-Registrierung und Scheduler. Bei 103 nur Zeilen 4–8, bei 106 Zeilen 27–35 entfernt (reale Kampagne und Spieler). Keine Edge Functions, kein Collector, keine externen Notifier. NOLOGIN beibehalten.
- Staging-spezifische CHECKs staging_no_draw erzwingen official IS NULL in cwl_goldpass_raffles und cwl_activity_campaigns sowie leere replacement_draws bei Kampagnen. Privates Schema für die Kontenfunktion ohne Clientrechte. Vor Änderungen zuerst Ziel, RLS, Rechte, Nebenwirkungen und Drift prüfen.
- Bestandsprüfung public/private ergab 59 Tabellen, 206 Funktionen, keine öffentliche Tabelle ohne RLS. MD5 über sortierte Funktionsdefinitionen und ACLs `b2d37a253bb5bfc8d70fa962f5667b69`. Rollenlimits authenticated 8 s, anon 3 s. Kein vollständiger Paritätsnachweis mit Produktion. Free-Projekte können bei Inaktivität pausieren. Bei Bedarf im Dashboard kostenlos wiederherstellen und Proben wiederholen. Keine Keep-alive-Jobs.

### Kontrollierte Bereitstellung

Nach Integration von #493 unter Actions → Prepare private CWL staging deployment auf main die Quelle main oder PR-Nummer und den unabhängig geprüften vollständigen Head-SHA angeben. Der Workflow übernimmt nur reguläre Dateien aus dem Root und führt keinen PR-Code aus. Er baut mit künstlichem Schlüssel und protokolliert nur den Digest. Keine Secrets oder App-Artefakte im Workflow. Der zweite Schritt bleibt bewusst manuell, da Sites kurzlebige Schreibrechte benötigt.

1. Diff einschließlich aller geladenen Module auf Ziele, Telemetrie, Daten und Auth prüfen. In einem vertrauenswürdigen Checkout desselben Workflow-Stands den Kontrollbuild wiederholen. Für den Kontrolllauf CWL_STAGING_PUBLISHABLE_KEY auf den synthetischen Testwert aus staging.yml setzen. Mit `bash scripts/staging/candidate.sh 492 227fb78fdee202693110126c32bfe2614220676a /tmp/cwl-check-492` entsteht nur eine lokale Kopie. Digest `476eaee392cbfda8b55b4f5940d410226866b2d4bd145a3297a120de5803ad9d` an 9a2db81. Bei Drift abbrechen.
2. Erst nach Freigabe mit dem öffentlichen Publishable-Key aus genau dem Staging-Projekt in der Prozessumgebung in ein neues absolutes Ziel außerhalb des Repos bauen. Keine privaten Schlüssel. Diff zum Kontrollbuild darf nur den öffentlichen Key betreffen. Nur dist mit bestehender .openai/hosting.json in der privaten Sites-Quelle ersetzen, committen und mit Sites privat bereitstellen. Produktions-Pages und App-Repo bleiben unberührt. Keine Übernahme anderer Site-Origins. Rückfall über vorherige geprüfte private Site-Version, DB separat prüfen und nur synthetische Fixtures zurücksetzen.
3. Netzprotokoll, Manifest, Worker, Testhinweis, Session-Neustart und Rollen am Ziel prüfen. CSP erlaubt lokale Assets, esm.sh für den Client und ausschließlich Staging-REST, Auth und Realtime als Backend. Kein Offline-Cache. Echte Gerätechecks gemäß #213.
4. Für #492 vor einem gesonderten privaten Testlauf die Migrationen 20261215220000 und 20261215220100 am geprüften Head samt ACL/Timeouts prüfen und nur in Staging anwenden. Noch nicht angewendet. Neun Exporttypen nach [Fachvertrag](CLASHPERK_EXPORTS_AND_MISSED_COVERAGE.md), Duplikate, veraltete Vorschau, Konflikte, Mehrclan- und Restore-Fälle mit synthetischen Dateien durchspielen. Vor Produktionsfreigabe bleiben Backup, isolierter Restore des konkreten Artefakts, produktionsbezogene Prüfung und manuelle UAT gesperrte Gates.

---

## Historischer Prüfplan vom 13.11.2026 · #280

Die folgenden Angaben zu Projektbestand, damaligen Freigaben und drei Dateien sind historisch. Für aktuelle Schritte gilt der Betriebsstand oben. Die Geräteprüfungen bleiben als Referenz erhalten.


**Stand: 13.11.2026 · PR #280 · Freigabestatus: NO-GO.**
Das ist eine technische Vorbereitung, **keine** bereits durchgeführte echte Staging-/iPhone-Abnahme. Produktive Cloud-App bleibt v1.18.1.

## 1. Kosten und tatsächlicher Projektbestand

Die verbundenen Supabase-Metadaten wurden am 13.11.2026 **nur lesend** geprüft: eine aktive gehostete Produktionsinstanz, Organisation im **Free-Tarif**; keine zweite Staging-Instanz angelegt. Supabase dokumentiert im Free-Tarif grundsätzlich **zwei aktive kostenlose Projekte**, organisationsübergreifend und abhängig von weiteren Berechtigungen. Quellen: [Billing](https://supabase.com/docs/guides/platform/billing-on-supabase), [Billing FAQ](https://supabase.com/docs/guides/platform/billing-faq). Das ist eine **mögliche kostenlose Lösung**, keine Garantie für den konkreten nächsten Projektpreis. **Vor** einem Projekt/Branch immer die echte Kostenabfrage für die ausgewählte Organisation durchführen, Kosten ausdrücklich nennen und eine explizite Besitzerfreigabe einholen. **Niemals kostenpflichtige Staging-Ressourcen ohne Freigabe anlegen.**

Die [offizielle lokale Entwicklung](https://supabase.com/docs/guides/local-development) ist ebenfalls kostenlos; der bestehende GitHub-Actions-GoTrue/PostgREST/WebKit-Test nutzt genau eine isolierte lokale Instanz und keine produktiven Geheimnisse. Für **physisches iPhone Safari samt installierter PWA auf einer echten HTTPS-Adresse** ist ein separates *gehostetes* Testprojekt mit separater HTTPS-Frontend-Origin jedoch die bessere Abnahme. Die lokale/CI-Simulation ersetzt diese Prüfung nicht.

## 2. Vorbereitung ist bereits automatisierbar – ohne Staging-Projekt anzulegen

Das neue Skript `scripts/build_clashperk_staging_preview.cjs` erzeugt aus dem unveröffentlichten PR #280 einen **separaten, statischen Cloud-Test-Build**, aber **verbindet sich niemals selbst mit einer Datenbank** und **veröffentlicht keine Dateien**.

Beispiel **nach** separat bestätigter und angelegter Testinstanz, ausgeführt im PR-Branch (Platzhalter ersetzen, keine echten Geheimnisse im Repository hinterlegen):

```bash
# Nur die ÖFFENTLICHE publishable Staging-Projektkennung als Umgebungsvariable;
# KEIN service_role, kein DB-Passwort, kein produktiver Public-Key.
export CWL_STAGING_SUPABASE_URL="https://<STAGING-PROJEKT-REF>.supabase.co"
export CWL_STAGING_PUBLISHABLE_KEY="sb_publishable_<TEST-PUBLISHABLE-KEY>"
node scripts/build_clashperk_staging_preview.cjs /tmp/cwl-clashperk-staging-preview
```

Die konkreten Sicherungen:

- **Fail closed:** Die eindeutige Produktions-Supabase-URL und der dortige öffentliche Key werden im Quellmodul erkannt. Gleiches Projekt, gleicher Key, unverschlüsseltes HTTP, gefälschte Subdomain, unerwarteter Pfad/Query oder Secret-Key werden **abgelehnt**.
- **Nur getrennte Kopie:** Ausgabeverzeichnis muss absolut, neu und **außerhalb des Repositories** sein. Es werden keine Quell-Dateien, keine Live-App-Version und keine Supabase-Datenbank verändert.
- **Alle Projektbindungen:** Die Kopie verwendet die Staging-URL, deren *öffentlichen* Publishable-Key und die passende Staging-Auth-Storage-Kennung, auch für den Rückkehrer-Ladebildschirm. Die produktive Kennung darf in keiner generierten Textdatei verbleiben.
- **Mobil deutlich:** Im Test-HTML ein sichtbarer Hinweis **„TESTUMGEBUNG · Keine Echtdaten“**, im Browser-Tab „CWL Planer · TEST“, im PWA-Manifest **und in Apples separatem Home-Screen-Titel** „CWL TEST“. Social-Preview-Metadaten mit produktiver Live-Adresse werden ausschließlich aus der Testkopie entfernt, damit ein geteilter Testlink nicht irreführend zum Live-Planer führt.
- **PWA-Installationsweg tatsächlich aktiv:** Die Produktions-Cloud-Seite registriert auf `cloud-app.html` bewusst keinen Worker. **Nur die generierte Testkopie** registriert den eigenen online-only Worker auf diesem Einstieg. Der Test-Worker leitet gleichoriginige GET-Anfragen ohne Cache an das Netz weiter; weder Offline-Profile noch alte Importskripte werden zwischengespeichert. Das Cloud-Manifest bleibt erhalten.
- **iPhone-PWA-Guard:** Registrierung und tatsächliche Kontrolle des generierten Online-only-Workers nach Reload werden im Browser-Smoke geprüft. Das testet die Web-PWA-Verkabelung, **nicht** das physische Installationsverhalten in iOS-Safari; jene Abnahme bleibt ausdrücklich offen.
- **Zusätzlicher echter Chromium-Smoke-Test (synthetisch, ohne Supabase/Internet):** `tests/clashperk-staging-browser.test.cjs` startet die *erzeugte* Testkopie an einer temporären Loopback-Adresse, ersetzt lediglich das externe `supabase-js`-Modul durch eine künstliche Gastsession, kontrolliert die Staging-Projekt-URL, TEST-Kennzeichnung, mobile Breite, Service-Worker-Registrierung und dessen Kontrolle nach Reload. Fremde Netzwerkanfragen werden abgebrochen und gemeldet. **Kein** Ersatz für iOS-PWA-/Cloud-Echtlogin, aber ein direkter Test des ausgelieferten Preview-Builds.
- **Keine Original-ClashPerk-Dateien, Nutzerdaten, Tokens oder privilegierten Schlüssel** gehören in Git, GitHub-Logs oder in die öffentliche statische Testvorschau.

Die generierten Dateien können später **auf einer eigenen HTTPS-Test-Origin** (nicht im produktiven Live-PWA-Scope!) gehostet werden. Die Veröffentlichung selbst ist nicht automatisiert und benötigt separate Freigabe. Eine öffentliche HTTPS-URL bedeutet nicht „geschützter Test“: Testkonten ausschließlich mit künstlichen Daten; echte Berechtigungen bleiben serverseitig durch RLS erzwungen.

## 3. Gehostetes Test-Supabase – Freigabe und Einrichtung noch offen

1. **Zuerst** Preis, tatsächliche freie Projektkapazität und explizite Zustimmung prüfen; erst dann gegebenenfalls neues Projekt anlegen. Unabhängige Projekt-Ref und Passwörter, möglichst vergleichbare PostgreSQL-Hauptversion/Region. Keine Kopie der Produktions-Accounts, kein Restore privater Live-Daten nach Staging.
2. Schema und die tatsächlich im Release vorgesehenen **versionierten** Migrationen in **diesem** Testprojekt nach Review installieren, einschließlich `20261113153000_cwl_clashperk_atomic_history_import.sql`. Nie `supabase link` oder `supabase db push` mit produktiver Ref/URL. RLS, `SECURITY INVOKER`, PostgREST-Grant und tatsächliche migrationsbasierte Rechte prüfen.
3. Zwei **synthetische Clans** mit voneinander getrennten Accounts und **Owner/Vize/Viewer** anlegen. Kein Collector-Cron, keine echte Supercell-API-Verbindung, keine produktiven Edge-Function-Secrets; ausschließlich ausdrücklich benötigte, separat abgesicherte Funktionen für den Test.
4. Den erstellten Cloud-TEST-Build nur auf einer **separaten HTTPS-Origin** verfügbar machen; vor dem ersten Login im Netzwerkprotokoll nachweisen, dass jede PostgREST-/Auth-/RPC-Anfrage an die **Staging-Projekt-Ref** geht.
5. Nach Abnahme Testkonten/-daten bereinigen oder Testprojekt pausieren; keine geheime Backupdatei oder private Excel-Originale publizieren.

## 4. Abnahme auf einem **echten** iPhone – Safari und installierte PWA

| Prüfung | Erwartung | Nachweis |
| --- | --- | --- |
| Safari direkt, danach „Zum Home-Bildschirm“ und standalone starten | TEST-Hinweis und TEST-App-Name bleiben eindeutig; keine produktive Session/Clan-Verwechslung | Beide Betriebsarten manuell |
| Cloud-Login und Neustart als Owner | Session bleibt im Staging; kein endloser Gast- oder Ladebildschirm, keine mehrfach blinkende Ansicht | Bildschirm und Browser-/Netzwerkdiagnose |
| Drei ClashPerk-Dateien aus iOS „Dateien“ auswählen | 2× `/export attack-log` Regular/CWL und **1×** gemischtes `/export missed`, Vorschau und bewusste Bestätigung | Echter iOS-Dateipicker, nur private/kontrollierte Testdaten |
| 2/10/30/100+ Kriege und wiederholter Upload | Richtige Kriegs-/Angriffszahlen, keine doppelte Historie, keine UI-Überläufe | Vor-/Nach-Zählung in **Staging** |
| Missed unvollständig oder Krieg zu jung | **Unbekannt statt 0**; kein falscher vollständig-Beleg, laufende Kriege nicht als abgeschlossen importiert | Kontrollierte Varianten |
| Owner / Vize / Viewer | Owner/Vize können nach Bestätigung importieren, Viewer weder per UI noch durch erzwungene RPC-Anfrage | Andere Testkonten und HTTP 4xx |
| Erster Clan → zweiter Clan → zurück | Historie, Formular und Rolle wechseln tenantkorrekt, kein alter Claninhalt bei langsamer Antwort | Zwei isolierte Clans |
| Bereits API-verifizierter Krieg und widersprüchliche Datei | API wird nicht überschrieben, Identitätskonflikt bricht **vor** dem Datenbank-Commit ab | Vor-/Nach-Daten in Staging |
| Schwaches Netz, Reload, App im Hintergrund, erneuter Start | Kein unbeabsichtigter Doppelimport, keine falsche Erfolgsmeldung oder veraltete Ladeanzeige | iPhone-Geräteabnahme |
| Hilfe, verständliche Hinweise, Themes und Update-Anzeige | Drei-Datei-Anleitung korrekt, Staging erkennbar; Deutsch Standard; spätere EN-Option separat | Sichtprüfung |

**Wichtig:** Playwright-WebKit auf Linux ist ein guter automatisierter Test, aber **kein Nachweis für den echten iOS-Dateipicker, Safari-Home-Screen-PWA oder iPhone-Sitzungspersistenz**.

## 5. Go/No-Go

- [x] Kostenfreie Alternative als **Option** geprüft; Free-Plan-Metadaten read-only bestätigt. **Keine Kosten-/Projektfreigabe.**
- [x] Separate statische Staging-Vorschau mit hartem Produktions-Target-Guard und klarer iPhone-/PWA-Kennzeichnung implementiert; Testseite registriert eigenen online-only Worker; generierte Dateien werden in Chromium mit synthetischer Gastsession auch nach Reload geprüft.
- [ ] Reale Staging-Projektkosten abgerufen, ausdrücklich bestätigt und separates Projekt eingerichtet.
- [ ] Migrationen und RLS/HTTP-Rollen gegen **dieses gehostete Testprojekt** geprüft.
- [ ] Test-Build auf separater HTTPS-Origin geöffnet; Routing ausschließlich zu Staging bestätigt.
- [ ] Physisches iPhone Safari und installierte PWA mit Dateiimport, Clanwechsel, Rollen und Netzproblemen abgenommen.
- [ ] Frisches verschlüsseltes Produktiv-Backup **nach** dem neuen Inhalts-Gate tatsächlich extern restauriert und geprüft.
- [ ] Finale Release-Version, Hilfe, Changelog und Rückfallplan bestätigt; erst dann #280 erwägen.

**Das Vorbereiten dieser Testmöglichkeit ist noch kein „Staging getestet“, kein Prod-Release und keine Freigabe zum Import echter Clan-Historie.**
