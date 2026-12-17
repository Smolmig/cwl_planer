# Dauerhaftes CWL-Staging und ClashPerk-Abnahme

## Hostingwechsel – Vorbereitung 17.12.2026 (nicht veröffentlicht)

Nutzer hat eine separate kostenlose GitHub-Organisation freigegeben. Vorgesehener, noch nicht bestätigter Name: `cwl-planer-test`, Ziel `https://cwl-planer-test.github.io` (eigenständige Origin, nicht zweites Projekt unter smolmig.github.io). Root-Repo `cwl-planer-test.github.io` in dieser Organisation enthält ausschließlich geprüfte statische Test-Artefakte, keine Produktionssecrets oder private Dateien. Bestehende Sites bleibt bis Ablösung aktiv.

- Build-Option `CWL_STAGING_HOST=github` über feste Origin-Allowlist (Sites bleibt Standard); App, Auth, Rollenprobe und Browser-UAT gebunden. GitHub-Variante benötigt den gepinnten öffentlichen Staging-Key als Repository-Variable `CWL_STAGING_PUBLISHABLE_KEY` und benötigt keine laufende Sites-Instanz. Kein privater Key. `.nojekyll` ist Teil des Prüfsummenpakets. GitHub-UAT verlangt den exakten erwarteten App-SHA.
- Einrichtung noch offen: Organisation mit bestehendem Konto erstellen; ausschließlich dort leeres öffentliches Pages-Repository, Pages aktivieren; separate Zielberechtigungen (keine Produktivberechtigung). Manuell freigegebenes geprüftes TAR mit Commit, Schema, Builder und Prüfsummen in Zielrepository veröffentlichen, HTTP-Bytes und stand.json prüfen, Chromium/WebKit, echte Login-/Rollen-/PWA-Tests und Rückfall. Nicht automatisch per Push eines beliebigen PR deployen. Keine Workflow- oder Pages-Änderung im produktiven Repository für die Migration nötig.
- Erst nach bestandener Abnahme die bestehende Site kontrolliert deaktivieren, alte Adresse nicht länger als aktive Testseite dokumentieren. Datenbank bleibt dieselbe isolierte Staging-DB; keine neuen Testkonten oder Passwörter erforderlich, getrennte Anmeldung auf neuer Origin. Claude Code zunächst ohne produktive Secrets und ohne Merge-/Release-Freigabe; CLAUDE.md verweist auf AGENTS.md.

Nachfolgend bisherige Sites-Betriebsdokumentation als weiterhin gültige Rückfallgrundlage bis zur Ablösung.


## Betriebsstand 16.12.2026 · Produktionsfreigabe gesperrt

[Externe HTTPS-Testseite](https://cwl-planer-staging.aurallilac1.chatgpt.site/cloud-app.html) · [Teststand](https://cwl-planer-staging.aurallilac1.chatgpt.site/stand.json) · [#493](https://github.com/Smolmig/cwl_planer/pull/493). Oberfläche und künstliche Dateien öffentlich, Clan-Inhalte nur mit Anmeldung. [#492](https://github.com/Smolmig/cwl_planer/pull/492) `227fb78fdee202693110126c32bfe2614220676a`, Build-Werkzeuge `b2aeb20`, Site-Commit `98dd3b55d455b524853cdaf6d77da9d0ebf14c2a`, TAR-SHA256 `7b25cf1fe26704c17b6434fc3d1fca4e7ed7c6d87ba5e2d4fe7373277527b66b` zweimal identisch. [Externer Chromium-/WebKit-Gaststart](https://github.com/Smolmig/cwl_planer/actions/runs/49810157835) und [Regression](https://github.com/Smolmig/cwl_planer/actions/runs/49810157554) bestanden. Die Codex-Cloud sperrt direkte HTTP-Aufrufe, der externe Test läuft auf GitHub. Kein echter Gerätetest.

### Zugang, Reset und Prüfung

1. Im Supabase-Dashboard ausschließlich **cwl-planer-staging** (Paris, Free, Ref `pstthfgrkoklqstyftnx`) öffnen. Im privaten SQL-Editor als Administrator bei der ersten Nutzung die Funktion `rotate_logins()` im Schema `cwl_staging_pstthfgrkoklqstyftnx` per SELECT aufrufen. Das Ergebnis enthält vier neue Passwortpaare. Nur im Passwortmanager sichern. Jede Wiederholung rotiert alle vier und löscht Refresh-Sitzungen. Bereits ausgestellte JWTs können bis zum Ablauf gültig bleiben. Keine Ergebnisse in Logs, Tickets oder Screenshots.
2. Owner, Vize (editor) und Beobachter (viewer) gehören zu TEST Aurora. Owner B gehört ausschließlich zu TEST Borealis. Im externen Testkontext getrennte Browserprofile nutzen. Keine Produktivkonten, Einladungen oder realen Exporte. Der App-Build sperrt Registrierung, Kontowechsel per Link, Passwortmails und Edge-Aufrufe. Eine serverseitige Sperre blockiert neue Auth-Nutzer sowie geänderte E-Mail und Telefon. Sie ersetzt keine Provider-Konfiguration. OAuth, Weiterleitungen, E-Mail-Versand und Registrierung im Dashboard vor breiter Nutzung separat prüfen.
3. Vor dem Reset Testarbeit beenden und alle Clients schließen. Im selben Staging-SQL-Editor [reset.sql](../scripts/staging/reset.sql) vollständig ausführen. Eine Transaktion ersetzt die beiden festen Testclans einschließlich abhängiger Daten. Fremde IDs und Konten bleiben bestehen. Bei geändertem Owner/Namen oder fehlendem privaten Marker bricht die Operation ab. Kein allgemeines DB-Reset. Danach [check.sql](../scripts/staging/check.sql) ausführen, Clients abmelden und bei Bedarf ausschließlich die Daten der Test-Origin löschen. [accounts.sql](../scripts/staging/accounts.sql) ist nur für eine leere Auth-Instanz mit vorhandenem Marker.
4. Je Clan 18 Spieler, 1 CW, 1 abgeschlossene Statistik-CWL, 3 Angriffe, 1 belegte Missed-Zeile bei unvollständiger Abdeckung, 2 Ranked-Fakten, Grind und Goldpass ohne Ziehung. Aurora hat eine offene Planung, Borealis ist gesperrt. Die laufende CWL ist eine Momentaufnahme im v9-Profil. active_day in reset.sql zwischen 1 und 7 wählen, frühere Tage sind beendet. Weitere Angriffe oder Ausfälle über die bestehenden Runden und Mitglieder ergänzen. Kein Live-Collector oder eigener Solver. Doppelter Reset, fehlender Marker und vier SQL-Rollen geprüft.

### Schema und Abweichungen

Quelle ist der main-Commit `c4767fb`. Staging-Historie in Supabase, Nummern entsprechen den **ab 1** lexikografisch sortierten SQL-Dateien unter supabase/migrations an genau diesem Commit. Gruppen 1, 2–10, 11–42, 46–68, 69–80, 81, 83–97, 99–110 (ohne 107), danach synthetic_auth. Vor 69 zusätzlich die sechs scripts/cwl-*-release.sql in Reihenfolge atomic-rollover, goldpass-official, goldpass-fair-rules, activity-campaign, activity-member-marks, activity-person-pool. Äußere BEGIN/COMMIT bei Gruppierung entfernt. Kein pauschales db push oder automatisches Nachziehen der Produktionshistorie.

- Ausgelassen sind Collector-HMAC, Cron, pg_net-Registrierung und Scheduler. Bei 103 nur Zeilen 4–8, bei 106 Zeilen 27–35 entfernt (reale Kampagne und Spieler). Keine Edge Functions, kein Collector, keine externen Notifier. NOLOGIN beibehalten.
- Staging-spezifische CHECKs staging_no_draw erzwingen official IS NULL in cwl_goldpass_raffles und cwl_activity_campaigns sowie leere replacement_draws bei Kampagnen. Privates Schema für die Kontenfunktion ohne Clientrechte. Vor Änderungen zuerst Ziel, RLS, Rechte, Nebenwirkungen und Drift prüfen.
- Vor Paket B durchgeführte Bestandsprüfung public/private ergab 59 Tabellen, 206 Funktionen, keine öffentliche Tabelle ohne RLS. MD5 über sortierte Funktionsdefinitionen und ACLs `b2d37a253bb5bfc8d70fa962f5667b69`. Rollenlimits authenticated 8 s, anon 3 s. Kein vollständiger Paritätsnachweis mit Produktion. Free-Projekte können bei Inaktivität pausieren. Bei Bedarf im Dashboard kostenlos wiederherstellen und Proben wiederholen. Keine Keep-alive-Jobs.

- [Sperren](../scripts/staging/lockdown.sql) 20261216133259, anschließend 20261216133354 als gemeinsamer Staging-Block beider B-Dateien in Quellreihenfolge nach SQL-Probe mit Rollback. 60 Tabellen und 210 Funktionen in public/private. Anon hat keine App-Tabellenrechte und keine öffentlichen App-RPCs, alle öffentlichen Tabellen mit RLS. Passwortrotation für anon, authenticated und service_role gesperrt. Vier Nutzer, zwei Clans und null verbliebene B-Belege nach Prüfung.

### Wiederverwendbare Bereitstellung

1. Im führenden PR die Abnahme reservieren, laufende Abnahmen beachten, bisherigen Sites-Head und Version, stand.json, Schema, Termin und Rückfall festhalten. Vor dem Überschreiben Zustimmung der laufenden Abnahme einholen. Freigegebenen Diff einschließlich aller geladenen Module auf Daten, fremde Requests und Auth prüfen. Ein Hash ersetzt diese Prüfung nicht. Nur quelloffene Kandidaten ohne private Assets auf diese öffentliche Site stellen.
2. Nach Integration des Workflows auf main unter Actions → CWL staging candidate die Quelle main, PR-Nummer, branch:NAME oder commit und den vollständigen geprüften SHA angeben. Neueste Staging-Migrationsversion in Supabase nach tatsächlicher Schema-/ACL-Prüfung ablesen. Eingabe ist eine Betreiberangabe. Der Migrationsbaum aus Git ist keine Bestätigung der installierten DB. Für neue Migrationen ausschließlich freigegebene Einzeldateien ohne Scheduler, Produktionsziele oder reale Datensätze anwenden.
3. Der Job verwendet nur reguläre Dateien aus dem Root und vertrauenswürdige Build-Skripte von main. Öffentliches Projektkennzeichen aus der Variable CWL_STAGING_PUBLISHABLE_KEY oder der bestehenden Site, mit festem SHA-256 abgeglichen. Keinerlei private Schlüssel. Bei absichtlichem Keywechsel den Pin nach Prüfung im Build-Werkzeug erneuern. Die freigegebene externe Origin ist absichtlich fest gebunden. Wechsel nur per geprüftem Diff einschließlich CSP, PWA und Tests. Niemals eine frei eingebbare URL übernehmen.
4. Vor Integration bzw. zur unabhängigen Kontrolle im sauberen Kontrollcheckout mit öffentlichem Staging-Key in der Prozessumgebung nachbauen. Zielordner neu und außerhalb des Repos.

```bash
export STAGING_SCHEMA=20261216133354
bash scripts/staging/candidate.sh 492 227fb78fdee202693110126c32bfe2614220676a /tmp/uat-492
cd /tmp/uat-492
sha256sum -c staging.sha256
(cd dist && sha256sum -c SHA256SUMS)
```

5. Actions liefert staging.tar und staging.sha256 für drei Tage. SHA mit dem unabhängig erzeugten TAR und der Actions-Zusammenfassung vergleichen, nur identische Pakete verwenden. Im frischen Checkout der bestehenden Sites-Quelle zuerst den reservierten Head gegen Remote und aktive Version prüfen. Bei Drift stoppen. Nur dist durch den validierten Inhalt ersetzen, .openai/hosting.json erhalten. Mit kurzlebigem Sites-Zugang normal ohne Force pushen. Vor Veröffentlichung Head erneut abgleichen. Genau diesen Sites-Commit samt Build-Archiv veröffentlichen, bestehende öffentliche Freigabe erhalten. Keine GitHub-Pages-Veröffentlichung. Actions serialisiert Builds. Die manuelle Promotion erfordert Reservierung und den Git-Abgleich. Anschließend stand.json, HTTPS-Gastprüfung, Login und Rollen verifizieren. Ergebnis und Ende der Reservierung im PR dokumentieren.
6. Rückfall durch erneuten normalen Commit mit dist der zuletzt funktionierenden Version und erneute Sites-Veröffentlichung. Vor B war dies `44921aae5a6e949eb1fa834d896446042e321aa2` mit privater Freigabe und älteren Schutzregeln. Bevorzugt den Basisstand mit aktuellen Schutzregeln neu bauen. Keine unkontrollierte DB-Rückmigration. Bei Sicherheitsproblemen zuerst Site auf privaten Zugriff zurückstellen und Testzugänge rotieren. Die DB-Erweiterung ist additiv, bei Bedarf Baseline-Frontend mit bestehendem Schema testen. Tatsächlicher Wechsel zurück und wieder vor ist offen.

### Testmatrix für Paket B

Die private Inventur mit 19 Dateien und 40 Blättern bleibt separat. [Aurora.zip](https://cwl-planer-staging.aurallilac1.chatgpt.site/Aurora.zip) enthält ausschließlich synthetische XLSX. Nachbau aus dem geprüften Git-Objekt mit Python und openpyxl über `python3 scripts/staging/fixtures.py /tmp/aurora-neu`. Für andere Funktionen bleiben die Importdateien optional.

| Exporttyp | Datei | Erwartete Belege im gemeinsamen Test |
|---|---|---|
| Attack Log | 01 und 02 | 1 CW, 7 CWL, 8 eigene und 7 gegnerische Treffer |
| Missed | 03 | 2 Spielerzeilen mit insgesamt 3 verpassten Angriffen |
| War Stats | 04 | 1 Zeitraumaggregat, keine zusätzlichen Kriege |
| CWL Stats | 05 | 7 Runden, 7 Verteidigungen, 8 Rankingzeilen, 1 Spieleraggregat, Bonus getrennt |
| Season Stats | 06 | 1 Saison, gespendet 0, empfangen unbekannt |
| Members | 07 | 3 Blätter zum selben Spieler, 1 Beleg, keine Rollenänderung |
| Clan Capital Stats | 08 | 1 abgeschlossenes Wochenende |
| Capital Raids | 09 und 10 | 1 passendes Wochenende und 1 gesonderter 52er-Stand, nicht addieren |
| Last Played Wars | 11 | 1 Zeitraumbeleg, keine erfundenen Einzelangriffe |

Gemeinsamer Parserlauf und SQL-Vorschau/Bestätigung mit 45 Belegen bestanden. SQL-Wiederholung erkannte alle 45 als identisch. [Roundtrip](../scripts/staging/roundtrip.sql) prüft den erzeugten Payload, signierten Wiederherstellungsbeleg und Gleichheit der Quellen im leeren Ziel. Zusätzlich separat mit ungültigem Sternwert abgebrochen, keine Teilübernahme. Restore ohne Erweiterung bestanden. [B-Proben](../scripts/staging/probe-import.py) als SQL generieren, nur direkt nach Reset in Staging ausführen. Sie prüfen u. a. Batchtausch, veraltete Vorschau, Gegenangriffe, Clan- und Rollenwechsel auf SQL-Ebene. [Lastprobe](../scripts/staging/volume.sql) mit 100 Kriegen und 2500 Treffern in 5,87 s bei 8 s SQL-Limit. Alle drei Prüfungen rollen zurück. Das ist keine Messung des HTTP-Gesamtlaufs oder der vollständigen Originaldatenmenge.

### Geräte- und Freigabecheck #213

- ZIP in Dateien entpacken. Mit Owner in TEST Aurora anmelden. [Rollenprüfung](https://cwl-planer-staging.aurallilac1.chatgpt.site/check.html) im selben Browserkontext ausführen. Sie verwendet die aktuelle Sitzung. Nach Logout erneut prüfen. Vize darf für Aurora prüfen, Beobachter für keinen Clan, Owner B nur für Borealis.
- Statistik → Excel-Dateien. Alle elf markieren. Bei 04 und 11 `2024-01-01/2024-02-01/alle` eingeben, bei 07 und 10 `2024-01-15`. Vorschau zuerst abbrechen, unveränderte Historie prüfen. Erneut wählen und bestätigen. Matrix prüfen und wiederholen. Keine doppelte Historie. 09 allein muss ohne eindeutiges Wochenende scheitern, 05 benötigt 02. Beim Wechsel des Kontos darf die alte Vorschau nicht mehr schreiben.
- Safari direkt und vom Home-Bildschirm als „CWL TEST“, Android Chrome, Tablet quer/hoch, Desktop und Ultrawide. Lange Dateiliste, Tastatur, Zurück, Reload, schlechter Empfang, Fokus und Theme prüfen. Keine echten Dateien, Aktionen oder Gewinnziehungen. Nach Test zurücksetzen.
- Vor Produktionsfreigabe fehlen reale angemeldete HTTP-Prüfung, Geräteabnahme, unabhängiger Review, aktueller lesender Produktionsvergleich und Freigabe. [Backup](https://github.com/Smolmig/cwl_planer/actions/runs/49808056799) und [automatischer isolierter Restore](https://github.com/Smolmig/cwl_planer/actions/runs/49808709567) am 16.12. erfolgreich. Vor dem echten Eingriff Frische und Artefaktbindung erneut prüfen. Dann nach gesonderter Freigabe Migration 20261215220000 vor 20261215220100, ACL und Timeouts prüfen, erst danach kompatibles Frontend mit MINOR-Prüfung, Hilfe, Versionsmanifest, Cache, Changelog und Update-Verlauf. Bei Problemen Import stoppen, kompatibles Frontend zurückstellen, keine Belege löschen. Historische Nachbefüllung separat genehmigen.

[Historischer Prüfplan #280 und frühere Staging-Vorbereitung](https://github.com/Smolmig/cwl_planer/blob/7f5a1db/docs/CLASHPERK_STAGING_RELEASE_UAT_20261113.md)
