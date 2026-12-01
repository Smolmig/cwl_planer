# CWL Planer – Backup- und Optimierungskonzept
Historisches Grundkonzept ab 31.10.2026 · **letzter verifizierter isolierter Restore: 22.11.2026** · Cloud **v1.27.0**

## 22.11.2026 – #178: vollständige Besitzer-Dateioberfläche in Mehr (v1.28.0 / PR #339)

Der Cloud-Modus erhält die eigenständige Nutzerfunktion mit **zwei Hauptaktionen** unter „Mehr → Backup & Import“: (1) Originalbelegten Komplett-Export aus den 17 portablen Datengruppen pro ausgewähltem Clan (aktueller oder bis zu zehn eigene Clans), inklusive Kriegshistorie, CWL-Archive, Clanentscheidungen und Planung, als JSON-Datei auf dem Endgerät. (2) Vollständigen Restore mit zunächst lokaler Format-/Hashprüfung, lesbarer Datenübersicht, manueller Auswahl **neuer und unbenutzter Owner-Ersatzclans gleicher Clash-Tags**, schreibgeschützter serverseitiger 17-Bereiche-Vorschau und eindeutiger Warnung plus Bestätigungswort. Der SQL-Worker wendet das Original nur bei lückenloser Owner-/Originalbeleg-/CAS-/Zielfingerprint-Prüfung in einer Transaktion an; bei mehreren Clans alles-oder-nichts. Im Browser erscheinen weder Service-Role-Schlüssel noch Auth-Dumps. Keine automatische Übernahme aktiver Clan-UUIDs, kein erfundener Collector-Beleg, keine Anmeldedaten-Rekonstruktion. Die bisherige einfache Plan-Sicherung (fünf automatische Snapshots unter Clan & Konto) bleibt getrennt.

Die UI steht auf einer ruhigen Ebene, zeigt auf kleinen Bildschirmen mindestens 44px große Hauptaktionen, folgt Gold/Dark/Light und bietet im Backup-Flow Deutsch und Englisch einschließlich Hilfe. Die übrige App ist damit **nicht** als insgesamt vollständig übersetzt abgenommen. Für echten Gerätebetrieb sind tatsächliche Owner-Durchläufe auf Desktop/Android/iPhone, Dateispeicherung in Safari/PWA und Clone-Replays auf ausschließlich neue Test-Ersatzclans als zusätzliche UAT #213 nötig. Die inzwischen separat getestete Betreiber-GPG-Disaster-Provenienz sichert nur Belege, die zum Zeitpunkt des verschlüsselten Offsite-Backups schon existierten.

## 22.11.2026 – #178: verschlüsselter externer Herkunftsbeleg bei Supabase-Totalverlust (PR #337)

**Echte Abnahme am 22.11.2026:** [PR #337](https://github.com/Smolmig/cwl_planer/pull/337) gemergt; 897/897 PR-App-Regressionen, elf Manipulations-/Archivtests und realer PostgreSQL-17-Originalbeleg-Roundtrip grün. Der automatisch durch den Merge gestartete **echte Live-DB-Backup-Lauf [#44973057179](https://github.com/Smolmig/cwl_planer/actions/runs/44973057179)** hat das verschlüsselte Artefakt `cwl-encrypted-db-44973057179` erzeugt (414.776 Bytes, GitHub-Artifact-ID 14735015244, bis **22.12.2026** abrufbar). Der dadurch automatisch gestartete **[isolierte GPG→DB-Restore #44973194367](https://github.com/Smolmig/cwl_planer/actions/runs/44973194367)** ist vollständig grün: echte Auth-/CWL-Daten erfolgreich rekonstruiert, sechs frühere doppelte private COPY-Abschnitte ausgelassen, späteren expliziten privaten Dump verwendet, **jede private Tabelle in identischem Inhalt** wiederhergestellt und ursprüngliche RLS-/Schreibrechte validiert. Zu diesem Zeitpunkt hatte die Live-Datenbank **0 ausgestellte Server-Origin-Receipts**. Der Test beweist somit die Wiederherstellung des tatsächlichen privaten Schemas und leerer Belegtabellen, während ein separater isolierter PostgreSQL-17-Test einen **belegten** Original-Receipt samt Manipulationsprüfung erfolgreich zurückspielt. Es wurde **kein produktiver Clan restauriert**; Sicherheitsberater-Hinweise unverändert.



**Betreiber-Katastrophenpfad, kein Endnutzer-Restore:** Der tägliche [Encrypted Supabase backup-Workflow](../.github/workflows/encrypted-backup.yml) bewahrt mit GPG/AES-256 **auch die privaten Original-Herkunftsbelege und Recovery-Checkpoints** auf. Neben den bisherigen Rollen-, Schema-, Daten- und separat gesicherten Auth-Dumps erzeugt er ausdrücklich `private-schema.sql` und `private-data.sql` mittels `supabase db dump --schema private`. Ein vor dem Verschlüsseln berechnetes, zeilen- und tabellengenaues Offsite-Inventar `portable-origin-offsite-manifest.json` bleibt **ausschließlich im verschlüsselten Archiv**. Dateien oder Datenbank-Identitäten werden nicht in öffentliche Workflow-Logs oder Git eingecheckt.

Der [isolierte Restore-Drill](../.github/workflows/test-encrypted-restore.yml) kontrolliert das zuvor versiegelte Inventar und stellt die darin enthaltenen Privattabellen **in derselben SQL-Transaktion** wie die Cloud- und Auth-Daten wieder her. Enthält das Standard-Dump die privaten Tabellen bereits, werden diese **nicht erneut eingefügt**. Nach dem Restore werden sämtliche privaten Tabellen über PostgreSQL-`COPY TO STDOUT` auf exakte Zeilenzahl und sortierreihenfolgeunabhängigen Inhalt geprüft; für die fünf Herkunfts-/Recovery-Tabellen wird zudem aktive **RLS** verlangt. Fehlende Tabellen, inkonsistente Datenkopien, manipulierte oder abgeschnittene SQL-COPY-Blöcke und verlorene Belegzeilen führen zu einem **abgebrochenen** Test, niemals zu einer angeblich erfolgreichen Wiederherstellung. Originale private Zeilen werden im Log nicht gezeigt. Eine unabhängige PostgreSQL-17-Testdatenbank prüft auch echte serialisierte JSONB-/Zeitstempel- und UUID-Receipts mit nachträglicher Manipulation.

**Wichtige Voraussetzungen:** Nur ein **erfolgreich erstelltes, offsite gespeichertes und entschlüsselbares** GPG-Artefakt kann einen bereits *zum Zeitpunkt dieses Dumps existierenden* Herkunftsbeleg retten. Die Artefakte sind **30 Tage** verfügbar; Passphrase und GitHub-Zugriff müssen unabhängig vom verlorenen Supabase-Projekt vorhanden sein. Ein Beleg, der erst **nach dem letzten erfolgreichen Tagesbackup** ausgegeben wurde, ist damit noch nicht extern gesichert: Für besonders wichtige Besitzer-Exporte ist **sofort ein zusätzlicher erfolgreicher manueller Lauf** des verschlüsselten Backup-Workflows erforderlich. Der vorhandene Portabilitäts-Restore setzt weiterhin auf **identische, legitim wiederhergestellte Auth-Nutzer** und getrennt verifizierte Ownerrechte. Die Export-JSON-Datei **allein** ist kein unabhängig signiertes Datenherkunftszertifikat.

**Altbestände:** GPG-Artefakte ohne das neue Inventar können weiter wie bisher lokal auf Datenbank-/Auth-Wiederherstellung geprüft werden, aber dürfen **keinen** Haken „portabler Herkunftsbeleg nach DB-Totalverlust verifiziert“ erhalten. Nach einer Datenbank-Katastrophe sind der isolierte Komplett-DB-Restore aus dem Offsite-GPG-Archiv, Prüfung der ursprünglichen Auth-Identitäten und der privaten Belege sowie der legitime Eigentümer-Abgleich erforderlich, bevor die ursprünglichen CWL-/API-Fakten freigegeben werden. Ein vollständiger Neuprojekt-Hosted-Restore inkl. Rollen, Secrets, Storage und Auth-Anmeldung bleibt als gesonderte Betreiberprobe **offen**.

**Release-Status:** #178 bleibt offen, öffentliche App **v1.27.0** unverändert. Nächster produktseitiger Schritt: benutzerfreundlicher kompletter Datei-Export/Import mit exakt zwei Cloud-Aktionen, sauberer Vorschau/Bestätigung, verständlicher DE/EN-Hilfe und Desktop-/iPhone-/Android-Abnahme #213. Für den Betreiber-Nachweis sind erfolgreiche PR-/Main-CI und **mindestens ein tatsächlich nach Änderung erstelltes und im isolierten Workflow erfolgreich zurückgespieltes GPG-Artifact** erforderlich.

---

## 19.11.2026 – #178 Phase 3c erfolgreich LIVE: atomarer Planungsfeld-Apply nur für unbenutzte Owner-Zielclans

[PR #327](https://github.com/Smolmig/cwl_planer/pull/327) nach **863/863 PR-Regressionen** und [realer PostgreSQL-17-Trigger-Rollback-UAT](https://github.com/Smolmig/cwl_planer/actions/runs/44570833065) als `0ffed9b33397293ffa95c50b92b7333e8a7c88be` auf `main` gemergt. Am 19.11.2026 produktiv installiert: **`20261119165505`** (neue private Owner-RLS-Checkpoint-Tabelle) und **`20261119165516`** (streng überprüfter `SECURITY INVOKER`-Plan-Restore-RPC). Diese Deployments haben **keine Clanprofile oder Archiv-/Statistikzeilen geändert**. Für die neue Tabelle wurden produktiv **0 Checkpoints** gezählt, und die Cloud besitzt weiterhin **3 Profile**.

Die Live-Katalogprüfung bestätigt: `VOLATILE SECURITY INVOKER`, leerer `search_path`, kein `anon EXECUTE`; neuer Checkpoint unter `private.cwl_portable_plan_apply_checkpoints` mit RLS und zwei Owner-Policies, keine UPDATE-/DELETE-Rechte und keine frei setzbare Actor-ID/Checkpoint-ID/Zeitstempel. Die archivgesicherten Tabellen bleiben nur lesbar für normale App-Benutzer; die bekannten drei Security-Advisor-Hinweise wurden nicht vermehrt. Nach dem Code-Merge [Plan-UAT](https://github.com/Smolmig/cwl_planer/actions/runs/44571379349), [Archiv-UAT](https://github.com/Smolmig/cwl_planer/actions/runs/44571379582), [Export-UAT](https://github.com/Smolmig/cwl_planer/actions/runs/44571379283), [CWL-SQL-UAT](https://github.com/Smolmig/cwl_planer/actions/runs/44571379632) und [Pages](https://github.com/Smolmig/cwl_planer/actions/runs/44571377818) **grün**; Main-Gesamtregression [#44571379345](https://github.com/Smolmig/cwl_planer/actions/runs/44571379345) **grün**, offizieller Cloud-Release-Workflow [#44571764390](https://github.com/Smolmig/cwl_planer/actions/runs/44571764390) ebenfalls **grün** ohne sichtbare App-Änderung.

**Wichtigste Betriebsgrenze:** Wirklich übernommen werden **nur** `members`, `dayGoals` und `config` in ein **bisher unbenutztes** Owner-Profil, nach echtem Owner-/RLS-/Clash-Tag-/CAS-Check und ausdrücklicher Bestätigung. Bereits vorhandene CW/CWL-Daten, gespielte Tage und Archive werden nicht überschrieben; aktive Clans sind bewusst nicht zulässig. In einer Transaktion wird der vorherige und neue Profilstand als private, unveränderliche Recovery-Evidenz gespeichert; ein fehlschlagender Trigger rollt alles zurück. Eine vollständige Clan-Wiederherstellung oder ein Undo-Knopf existiert noch **nicht**. Die öffentliche App bleibt **v1.27.0**, die neue Funktion ist weder in der Cloud-Hilfe noch im UI sichtbar. Die DE/EN-Hilfetexte für den späteren Release stehen vorbereitet im [Datenvertrag](CLOUD_PORTABLE_BACKUP_CONTRACT.md).

---

## 19.11.2026 – #178 Phase 3c: erster streng begrenzter Plan-Apply nur bei leerem Clan (PR #327)

[PR #327](https://github.com/Smolmig/cwl_planer/pull/327) implementiert erstmals einen **wirklich schreibenden, aber bewusst eng begrenzten** Cloud-Plan-Recovery-Pfad. `cwl_apply_portable_pristine_plan` darf ausschließlich im **komplett unbenutzten Owner-Zielclan** die drei Planungsfelder `members`, `dayGoals` und `config` aus einem bereits separat geprüften Phase-3b-Kandidaten einspielen. Der Server prüft `auth.uid()`, echten Clan-Owner und Mitgliedschaft, Clash-Tag, aktuelle Revision, exakten Staging-Vorher-Stand, sieben leere Tages-Slots und fehlende bereits gespielte oder archivierte Kriege/Clanmitglieder/Vorschläge. Identitäten, freigegebene/gesperrte Tagesstände, Clanarchiv, API-Rohdaten und Benutzerrechte werden niemals aus der Datei übernommen.

Ein RLS-geschützter, append-only **Vorher-/Nachher-Checkpoint** wird **in derselben Transaktion unmittelbar vor dem einzigen Profil-UPDATE** unter `private.cwl_portable_plan_apply_checkpoints` abgelegt. Er ist außerhalb des öffentlich exponierten Datenschemas und nicht Teil des portablen 17-Tabellen-Exports. Der Profil-Revisions-Trigger muss exakt +1 ergeben; Trigger-/Konfliktfehler rollen sowohl UPDATE als auch Checkpoint zurück. Der importierte Kader muss eindeutige Mitglieds-IDs und Clash-Tags aufweisen. Synthetische PG17-UAT testet Clean-Apply, Played-Day-Sperre, Replay, absichtlich fehlschlagenden Trigger und andere Owner. Die Browseradapter bleiben absichtlich ohne Cloud-UI; **kein** vollständiger App-Restore und **kein** neuer offizieller Cloud-Release.

**Weitere Gates:** vollständig transaktionale Konfliktbehandlung für bereits aktive Clans einschließlich Planfreigabe-/Collector-Locks, verified CWL-Archive, Rules/Observed/Audit-Import, Backup-Roundtrip/rollenübergreifende Wiederherstellung, Benutzersitzung/Devices und Help DE/EN. Details: [CLOUD_PORTABLE_BACKUP_CONTRACT.md](CLOUD_PORTABLE_BACKUP_CONTRACT.md).

---

## 19.11.2026 – #178 Phase 3b LIVE: unveränderliche private CWL-Plan-/Archiv-Wiederherstellungsvorlage

[PR #325](https://github.com/Smolmig/cwl_planer/pull/325) als Squash `ccc7b7e0b7a77341a5c4ce66898f13ea49dd4ee1` gemergt. **857/857 PR-Regressionstests** und die echten isolierten PG17-Owner-/RLS-/gespielte-Tage-/Archiv-Konflikttests waren grün. Die zwei ausschließlich additiven Backend-Migrationen wurden auf dem verbundenen Supabase-Projekt installiert: `20261119162116 / cwl_portable_plan_recovery_candidates_20261119` und `20261119162141 / cwl_portable_plan_recovery_staging_rpc_20261119`. Es wurden **keine produktiven CWL-Tage, Planprofile, Archivzeilen, Statistiken oder Konten geändert**.

Die Live-Berechtigungsanalyse bestätigt `VOLATILE SECURITY INVOKER`, leeren Suchpfad und gesperrte anonyme EXECUTE-Berechtigung für den neuen RPC. Die Kandidatentabelle hat RLS, genau zwei ownergebundene Policies, keinen anonymen Lese-/Schreibzugriff und keinerlei allgemeine Update-/Delete-Berechtigung. Besitzer können nur genau begrenzte Staging-Spalten befüllen; Actor-ID, ID und Zeitstempel bleiben serverseitig. Die **vom Collector verifizierten** CWL-Gruppen-/Tages-Aufstellungsarchive behalten ihre ursprünglichen SELECT-only-Rechte für App-Benutzer. Security Advisors unverändert: drei alte Kategorien, keine neue Funktionswarnung.

**Wichtige Grenze:** Die neue Vorlage ist **kein aktiver Restore**. Sie prüft sieben CWL-Planungstage, vorhandene Sperren/gespielte Tage, Planfreigaben, Gruppenarchive und eigene Lineups und zählt neue/identische/widersprüchliche Archivdaten. Ein Besitzer kann den geprüften Quellplan mit dem bei Ablage gelesenen Ziel-Vorher-Stand **privat und unveränderlich ablegen**, mehr nicht. Dieser Ziel-Vorher-Stand ist mangels Collector-Schreib-/Sperrberechtigungen **keine atomar gesicherte Wiederherstellung eines kompletten laufenden Clans**. Ein echter Apply muss die aktuelle Collector-Historie unter eigener Transaktions-/CAS- und Besitzprüfung revalidieren und darf niemals gespielte/gesperrte Tage oder bessere API-Daten überschreiben.

Main-Checks nach Merge: [Plan/Archiv-SQL #44565104547](https://github.com/Smolmig/cwl_planer/actions/runs/44565104547), [Owner-Export-SQL #44565104459](https://github.com/Smolmig/cwl_planer/actions/runs/44565104459), [historische CWL-SQL #44565104549](https://github.com/Smolmig/cwl_planer/actions/runs/44565104549), [Pages #44565102991](https://github.com/Smolmig/cwl_planer/actions/runs/44565102991) **erfolgreich**, [Main-Gesamtregression #44565104588](https://github.com/Smolmig/cwl_planer/actions/runs/44565104588) **grün**, [offizieller Cloud-Release-Workflow #44565505112](https://github.com/Smolmig/cwl_planer/actions/runs/44565505112) ebenfalls **grün** (Cloud v1.27.0 bleibt bestehen). Öffentliche App weiterhin v1.27.0; keine neue Nutzerfunktion, deshalb noch keine Versions-/Changelog-/sichtbare Hilfeänderung. DE/EN-Hilfetexte stehen vorbereitend im [Datenvertrag](CLOUD_PORTABLE_BACKUP_CONTRACT.md).

---

## 19.11.2026 – #178 Phase 3b: CWL-Plan-/Archiv-Restore nur als geschützte Vorschau und Kandidat (PR #325)

Nach dem bereits gemergten Rohfakten-Restore #323 ist [PR #325](https://github.com/Smolmig/cwl_planer/pull/325) die erste abgesicherte Schicht für **Plan- und Archivwiederherstellung**. Die neue Owner-only-SQL-Funktion erlaubt eine **read-only-Vorschau** von Quell-/Ziel-Planprofilen (Version 9), **sieben** Tages-Slots, tatsächlichen Live-Planfreigaben, Gruppenarchiven und verifizierten eigenen Aufstellungen. Sie zeigt neue/identische/abweichende Archive und aktuell geschützte Tage. Ein gesperrter oder bereits gespielter Plan darf keinesfalls durch eine ältere Datei automatisch zurückgesetzt werden.

Mit einer zweiten, **ausdrücklich bestätigten** Aktion kann derselbe Owner nur einen **unveränderlichen, privaten Wiederherstellungskandidaten** ablegen. Darin liegen Quellplan-/Archiv-Inhalte und der bei der Ablage abgelesene Ziel-Vorher-Stand; die technische Tabelle `cwl_portable_plan_recovery_candidates` besitzt Owner-RLS und keine allgemeinen Update-/Delete-Rechte. Erneutes Staging identischer Revisionen ist idempotent, widersprüchliche Inhalte werden abgewiesen. Es gibt jedoch **noch keinen Apply-/Undo-Pfad**: der vorher gelesene Archivstand ist *kein transaktional garantierter Komplett-Snapshot*, weil Collector-Archive bewusst unverändert über Collector-only-Schreibrechte verwaltet werden und sich beim Lesen weiterentwickeln können. Vor einem künftigen tatsächlichen Import ist deshalb ein erneuter, atomarer Datenabgleich zwingend.

**Berechtigungsprüfung:** Live-Schema bestätigt `authenticated` nur SELECT auf `cwl_group_archives` und `cwl_own_lineup_archives`; Besitzer dürfen diese echten Clash-Archivdaten nicht über den normalen Client überschreiben. Der neue RPC bleibt `SECURITY INVOKER` und ändert diese Schutzschicht **nicht**. Projektbestand nach Migration: 25 öffentliche App-Tabellen (17 portable Datentabellen, 7 bewusst ausgeschlossene Sicherheits-/Betriebs-/Recovery-Tabellen und eine `cwl_clans`-Metadatenquelle). Backend-SQL-Migration und neuer PostgreSQL-17-UAT-Workflow werden **erst nach grünem PR-CI** als produktiv freigegeben; keine echte Nutzerdatenmigration oder Cloud-App-Version in diesem Schritt behaupten.

**Nächste Gates:** Owner-only volltransaktionales Plan-Apply bei unverändertem Zielstand, geschützte gespielte Tage und Archive, Qualität/Authentizität verifizierter Collector-Daten, Wiederaufbau nach Datenbankverlust und sichere Autor-/Mitgliedschafts-Zuordnung, gemeinsame Restore-Rollbacks, danach genau zwei Cloud-Aktionen und DE/EN-Hilfe. [Details](CLOUD_PORTABLE_BACKUP_CONTRACT.md).

---

## 19.11.2026 – #178 Phase 3a nach Merge: Live-RPC für additives Wiederherstellen von Kriegsfakten

[PR #323](https://github.com/Smolmig/cwl_planer/pull/323) ist gemergt (Commit `03c6322baa5278e6058a8e8b488fabae68561293`), nach **851/851** Regressionstests und realen isolierten PostgreSQL-17-Tests für Vorschau, Owner/RLS, wiederholten Import, verifizierte API-Abgrenzung und SQL-Transaktionsrollback. Auf Live-Supabase wurden am 19.11.2026 **zwei additive Migrationen erfolgreich installiert:** Checkpoints `20261119154654 / cwl_portable_restore_checkpoints_v1_20261119`, lesender/vorbereitet schreibender Fakten-RPC `20261119154703 / cwl_portable_war_facts_restore_v1_20261119`. Keine vorhandene Nutzer-Datenzeile wurde im Rahmen der Migration oder Tests verändert.

**Sicherheitsabnahme Live-Katalog:** `VOLATILE SECURITY INVOKER`, leerer `search_path`, `anon` darf RPC nicht ausführen. Checkpoint-Tabelle RLS aktiv, zwei Besitzer-Policies, keine UPDATE/DELETE-Rechte, INSERT ausschließlich selektierte Spalten; Checkpoint-Actor, ID und Zeit sind nicht forgebar. Supabase Security Advisors unverändert: nur bisherige drei Kategorien, keine neue Restore-RPC-Warnung. Nach Merge [Restore-SQL #44558623763](https://github.com/Smolmig/cwl_planer/actions/runs/44558623763), [Export-SQL #44558623757](https://github.com/Smolmig/cwl_planer/actions/runs/44558623757), [historische CWL-SQL #44558623642](https://github.com/Smolmig/cwl_planer/actions/runs/44558623642) sowie [Pages #44558622124](https://github.com/Smolmig/cwl_planer/actions/runs/44558622124) erfolgreich; Main-Gesamtregression [#44558623660](https://github.com/Smolmig/cwl_planer/actions/runs/44558623660) **grün**, offizieller Cloud-Release-Workflow [#44559087726](https://github.com/Smolmig/cwl_planer/actions/runs/44559087726) ebenfalls **grün**, weiterhin ohne Cloud-Versionserhöhung.

**Das ist keine vollständige App-Rettung:** Nur neue, nicht widersprüchliche CW-/CWL-Rohfakten werden importiert, fehlende API-Provenienz bleibt ausdrücklich **unbestätigt**. Jeder tatsächliche Import muss Owner-ID+Owner-Mitgliedschaft, Clan-Tag, Planrevision und literal bestätigten Faktenrestore bestehen und erzeugt in derselben Transaktion einen dauerhaften Vorher-Sicherungsstand. Weder die Planungsdaten noch die Archiv-/Clanverwaltungs-/Audit-Stände werden zurückgespielt. **Kein neuer Backup-Button und keine öffentliche neue App-Version**; Cloud v1.27.0, Offline-Profile und technische externe DB-Backups unverändert. [Technische Details und künftige Hilfe DE/EN](CLOUD_PORTABLE_BACKUP_CONTRACT.md).

---

## 19.11.2026 – #178 Phase 3a: war-facts-only Restore-Vorschau, atomare Inserts und ownerbeschränkte Checkpoints

[PR #323](https://github.com/Smolmig/cwl_planer/pull/323) führt einen **absichtlich begrenzten** Importweg für Rohfakten aus `cwl_stat_wars`, `cwl_stat_attacks` und `cwl_stat_missed` ein: echter Clan-Owner und Owner-Mitgliedschaft, passender Clash-Tag, CAS auf Planrevision, genaue Prüfung der 17 Dateitabellen und unveränderter Backups, Vorschau ohne Mutation, expliziter Bestätigungstext. Es gibt keine Änderungen an bestehenden Kriegen, Plänen, gespielten Tagen, Archiven, Beförderungs-/Missed-Entscheidungen oder Rechtegruppen. Bereits vorhandene API-Kriege dürfen keinen zusätzlichen unbestätigten Angriff/Miss aus der Datei erhalten; neu importierte API-Kriege werden **auf Import-Herkunft herabgestuft** (kein erfundener verifizierter Angriffsfehlstand).

**Ein dauerhafter Vorher-Sicherungsstand** wird bei tatsächlichen neuen Fakten *in derselben Transaktion vor dem ersten INSERT* in der neuen Tabelle `cwl_portable_restore_checkpoints` gespeichert. Nur der aktuelle Owner darf lesen und anlegen, niemals ändern oder löschen. Darin liegen genau die alten Kriegs-/Angriffs-/Missed-Zeilen der betroffenen War-Keys. Fehlschlag rollt sowohl Inserts als auch den noch nicht committeten Checkpoint zurück; eine zweite identische Datei erzeugt keine zusätzlichen Fakten/Checkpoints. Die neue Tabelle ist **operativ und ausdrücklich nicht im 17-Tabellen-Dateiformat**. Das ist kein fertiger Undo-Knopf; ein zukünftiges Revert muss erneut Konflikte, neue Collector-Daten und Besitzerrechte prüfen.

**Testnachweis:** PostgreSQL 17 mit synthetischen App-Tenants, Eigentümer, Rollen und RLS: [Restore-SQL-UAT #44557318974](https://github.com/Smolmig/cwl_planer/actions/runs/44557318974) **grün**, [Export-SQL #44557319073](https://github.com/Smolmig/cwl_planer/actions/runs/44557319073) **grün**, [historische CWL-SQL #44557319055](https://github.com/Smolmig/cwl_planer/actions/runs/44557319055) **grün**; [gesamte Regression #44557319015](https://github.com/Smolmig/cwl_planer/actions/runs/44557319015) nach Abschluss auswerten. Kein echter Benutzer-/Clandatensatz wurde in diesen Tests verändert. Die beiden Live-Migrationen werden nur nach abgeschlossenem CI und Merge als installiert bezeichnet.

**Nicht fertig:** voller Clanplan-/Archiv-/Audit-/Beobachtungs-/Regel-Restore und sichere Wiederherstellung nach völligem DB-Verlust, UI mit genau zwei Cloud-Aktionen, vollständige DE+EN-Hilfe und reale Owner-/Geräte-Abnahme. Aktuelle Cloud v1.27.0 unverändert. Siehe [CLOUD_PORTABLE_BACKUP_CONTRACT.md](CLOUD_PORTABLE_BACKUP_CONTRACT.md).

---

## 19.11.2026 – #178 Phase 2 nach Merge: atomarer, authentifizierter Owner-Export als LIVE SQL-Funktion

[PR #321](https://github.com/Smolmig/cwl_planer/pull/321) wurde nach **845/845** PR-Regressionstests und echten isolierten PostgreSQL-17-RLS-/Fremdclan-/JSON-Tests gemergt (Squash `480f45766a4a607f23429e71845800eef84893d5`). Die einzig hinzugefügte produktive Migration `20261119150542 / cwl_owned_portable_snapshot_20261119` erzeugt `public.cwl_export_owned_backup(uuid[])`; alle bestehenden Tabellen, RLS-Policies und produktiven Zeilen blieben unangetastet. Produktiver Katalognachweis: `STABLE`, `SECURITY INVOKER`, `search_path=''`, `jsonb`, ausschließlich `authenticated` mit EXECUTE, **anon ohne EXECUTE**. Die alten Security-Advisory-Kategorien sind vorhanden, für diese neue Funktion wurde **keine** zusätzliche Warnung gemeldet. Main-GitHub-[PostgreSQL-UAT](https://github.com/Smolmig/cwl_planer/actions/runs/44550855435), [historische SQL-Regression](https://github.com/Smolmig/cwl_planer/actions/runs/44550855533), [Pages](https://github.com/Smolmig/cwl_planer/actions/runs/44550854663) erfolgreich; Main-Gesamtregression [#44550855432](https://github.com/Smolmig/cwl_planer/actions/runs/44550855432) **grün**, offizieller Cloud-Release-Workflow [#44551205667](https://github.com/Smolmig/cwl_planer/actions/runs/44551205667) **grün** (App weiter v1.27.0).

**Nicht mit dem Featureabschluss verwechseln:** Es gibt noch **keine** neue Cloud-UI und **keine** serverseitige Restore-Mutation. Für den echten vollständigen App-Roundtrip müssen noch Import, frischer Sicherungspunkt, User-/Clan-Rechte, Schutz gesperrter/gespielter CWL-Tage, Quellenqualität und Idempotenz transaktional umgesetzt und auf echten Geräten getestet werden. Die Cloud-App bleibt v1.27.0, das Offline-Backup und der unabhängig verifizierte verschlüsselte technische SQL-Restore bleiben erhalten.

---

## 19.11.2026 – #178 Phase 2: MVCC-konsistenter, ownerberechtigter Cloud-Datensnapshot (PR #321)

Die neue SQL-Migration `20261119144800_cwl_owned_portable_snapshot.sql` ergänzt **ausschließlich einen lesenden SQL-RPC**, ohne Änderung an bestehenden Tabellen, Policies, Rollen, CWL-Plänen, Archiven, Angriffen oder Auth-Daten. `STABLE SECURITY INVOKER` hält alle 17 Projektionen unter demselben PostgreSQL-Statement-Snapshot und unter bestehenden RLS-/SELECT-Regeln. **Explizite** Clan-Owner-ID **plus** aktuelle Owner-Mitgliedschaft müssen für jeden ausgewählten Clan stimmen; ein einzelner fremder/ungültiger Clan stoppt den kompletten Export. Die Datenmenge ist auf 100.000 Zeilen je Tabelle, 64 MiB je Clan **und 64 MiB insgesamt** begrenzt, jeweils Fail-Closed. `exportOwnerCloudSnapshot()` erzeugt die formatgeprüfte SHA-256-Datei; `previewOwnerCloudRestore()` prüft Ziel-Daten über denselben berechtigten Server-Snapshot, berechnet Konflikte und schreibt **niemals** in die DB.

**Evidenz:** Echte isolierte PostgreSQL-17-Tests mit synthetischen Besitzern, zwei eigenen Clans, fremdem Clan, fehlender Mitgliedschaft und anonymer Rolle sowie JSON-Roundtrip durch die reale JS-Formatprüfung: [Run #44550085608](https://github.com/Smolmig/cwl_planer/actions/runs/44550085608) grün. Einzelne frühere CI-Abbrüche betrafen einen Katalogtest auf die gequotete Darstellung von `search_path=''`, nicht die SQL-Owner-Funktion, und wurden korrigiert. Die vollständige PR-Regression läuft separat.

**Grenzen:** Der Export ist *nicht* als Nutzerbutton freigeschaltet und der transaktionale Restore fehlt weiterhin; `server-stable-statement` garantiert einen gemeinsamen DB-Zeitpunkt, **nicht** vollständige Clash-API-Erfassungsabdeckung oder hinter RLS unsichtbare, alte verlinkte Clan-Historien. Die Cloud-App bleibt v1.27.0. Produktive Migration, Merge, Owner-Sitzungstest und reale iPhone-/Android-UAT sind gesondert zu bestätigen. Technischer verschlüsselter DB-Restore [#44523450723](https://github.com/Smolmig/cwl_planer/actions/runs/44523450723) bleibt ein unabhängiger Notfallweg. Detaillierte Rechtetransparenz: [CLOUD_PORTABLE_BACKUP_CONTRACT.md](CLOUD_PORTABLE_BACKUP_CONTRACT.md).

---

## 19.11.2026 – Cloud-App-Portabilität #178, erste sichere Daten-/Vorschau-Schicht (PR #319)

Die Live-Datenstruktur umfasst **23 RLS-geschützte öffentliche App-Tabellen**. Das mit [PR #319](https://github.com/Smolmig/cwl_planer/pull/319) (838/838 PR-Tests; Main-Regression/Pages erfolgreich, Squash `5bab1517a8b28828c24caed37a95aaacef5a2a9f`) gemergte, noch **nicht UI-aktivierte** JavaScript-Modul deckt 17 explizit freigegebene Datentabellen ab und führt Clanstammdaten als Metadaten. Auth-, Einladungs-, Mitgliedschafts-, Sperr-, Presence- und Collector-Verwaltungsdaten werden bewusst nicht stillschweigend in eine appweite Benutzerdatei übertragen. Die exakten Tabellen/Spalten und die Rechte-/Clash-Tag-Grenzen stehen in [CLOUD_PORTABLE_BACKUP_CONTRACT.md](CLOUD_PORTABLE_BACKUP_CONTRACT.md).

Vorbereitete Funktionen: SHA-256-Inhaltsprüfung des versionierten Dateiformats, konsequente Quell-Clan-/War-/Primärschlüsselprüfung, Owner-gebundener RLS-Read-only-Sammler über paginierte Abfragen und eine ebenfalls rein lesende Zielvergleichsvorschau (`new`/`identical`/`conflict`/`reviewOnly`). Ein gefährdeter oder unvollständiger Export bricht ab; der Client-Read ist **nicht atomar** und wird ausdrücklich so gekennzeichnet. **Kein produktiver Cloud-Restore, keine Daten- oder RLS-Änderung und keine vollständige Datensicherungszusage.** Die bisherige verifizierte technische DB-Disaster-Recovery aus #44523450723 bleibt unabhängig davon erhalten. Nächster Schritt: serverseitige konsistente, berechtigte Export-Snapshot-Strategie und transaktionaler idempotenter Restore mit Konflikt-/CAS-/RLS-Gates und realer UAT vor UI-Freigabe.

---

## 19.11.2026 – Echter verschlüsselter Datenbank-Restore erfolgreich (eng definierter Nachweis)

Nach [PR #315](https://github.com/Smolmig/cwl_planer/pull/315) (lokales Supabase-Auth-Bootstrap), [PR #316](https://github.com/Smolmig/cwl_planer/pull/316) (keine laufzeitigen APT-Paketdownloads in drei CI-Pfaden) und dem gezielten Replay-Trigger [PR #317](https://github.com/Smolmig/cwl_planer/pull/317) bestand der **echte isolierte Restore-Run #44523450723** am 19.11.2026 erstmals vollständig: <https://github.com/Smolmig/cwl_planer/actions/runs/44523450723>. Quelle ist die bestehende erfolgreiche verschlüsselte Sicherung **#44283214780**, kein synthetisches oder neu erfundenes Backup. Der Workflow hat SHA-256 und GPG geprüft, überlappende Auth-COPY-Abschnitte verlustfrei abgeglichen, das temporäre lokale PostgreSQL von Supabase CLI 3.2.0 gestartet und die SQL-Dateien `schema.sql`, `auth-data.sql`, `data-local.sql` in **einer einzigen psql-Transaktion** erfolgreich eingespielt. Danach waren Tabellenanzahlen, RLS und exakter Inhalt der vier Statistiktabellen korrekt, temporäre DB und Klartextdaten gelöscht.

| Geprüfte Tabelle | Wiederhergestellte Zeilen | Nachweis |
| --- | ---: | --- |
| `auth.users` | 4 | Anzahl |
| `public.cwl_clans` | 3 | Anzahl + RLS |
| `public.cwl_clan_memberships` | 7 | Anzahl + RLS |
| `public.cwl_cloud_profiles` | 3 | Anzahl + RLS |
| `public.cwl_change_events` | 644 | Anzahl + RLS |
| `public.cwl_profile_snapshots` | 12 | Anzahl + RLS |
| `public.cwl_stat_wars` | 338 | Anzahl, exakter COPY-Inhalt + RLS |
| `public.cwl_stat_attacks` | 6100 | Anzahl, exakter COPY-Inhalt + RLS |
| `public.cwl_stat_missed` | 333 | Anzahl, exakter COPY-Inhalt + RLS |
| `public.cwl_clan_cw_missed_decisions` | **0** | Tabelle/RLS/Leerinhalt, **kein nichtleerer Entscheidungs-Roundtrip** |

**Grenzen klar:** Die Wiederherstellung testet den technischen Daten-Dump in einem **isolierten lokalen Supabase-DB-Bootstrap**. Sie stellt weder den vollständigen gehosteten Supabase-Betrieb noch die Plattform-Rollen aus `roles.sql`, API-/Edge-Secrets, Storage-Objekte, Anmeldesitzungen oder alle App-Beziehungen end-to-end wieder her. Die separate nutzerseitige **einheitliche Cloud-Backupdatei inkl. sicherem, berechtigtem, idempotentem App-Import (Issue #178)** ist nicht implementiert. Kein produktiver Datenbankzugriff, keine App-Versionsänderung. Nächster Feature-Schritt: #178 Dateninventur, Berechtigungsmatrix und sichere Export-/Import-Contracts, erst dann UI/Produkt-Restore.

---

## 19.11.2026 – GitHub-Runner ohne APT-Abhängigkeit für echte Restore-Drills

[PR #315](https://github.com/Smolmig/cwl_planer/pull/315) hat das lokale Auth-Schema auf Supabase CLI v3.2.0 ausgerichtet; Main-App-Regression, isolierter Auth-Canary, GitHub Pages und Release-Workflow sind grün. Der gezielte [echte Restore-Lauf #44520794276](https://github.com/Smolmig/cwl_planer/actions/runs/44520794276) hat Backup-Download, SHA/GPG und lokale DB-Initialisierung erreicht, **ist aber noch vor jedem SQL-Import** mit GitHub-Runner-Exit 100 abgebrochen, weil `security.ubuntu.com` das `postgresql-client`-Paket nicht lieferte. Das widerlegt das GPG-Artefakt nicht, belegt aber noch keinen SQL-Restore.

In einem separaten CI-only-Fix wird `psql` aus dem GitHub-Hosted-Ubuntu-24.04-Runner geprüft und direkt verwendet; die unnötige Netzwerkinstallation entfällt im eigentlichen verschlüsselten Restore, im Auth-Canary und im separaten Statistik-Restore-CI-Test. Fehlendes `psql` führt zu einem expliziten Fail-Closed-Fehler, nicht zu einem halbfertigen SQL-Import. Die gleiche Backup-ID und das lokale Loopback-/Transaktions-/RLS-/Vollständigkeits-Gate bleiben unverändert. Ein erfolgreicher echter Restore einschließlich `cwl_clan_cw_missed_decisions` ist **noch ausständig**. Keine App-Daten, Supabase-Rollen, Secrets oder produktive Auth-Tabellen wurden verändert.

---

## 18.11.2026 – Korrektur nach echtem Restore: keine ALTER-Rechte auf Auth, neues lokales Bootstrap

Der erste Reparaturversuch [PR #314](https://github.com/Smolmig/cwl_planer/pull/314) installierte erfolgreich das SQL-/COPY-Regressionspaket und ergänzte den exakten Vergleich der clanprivaten CW-Entscheidungen. Der automatische echte [Restore #44325645661](https://github.com/Smolmig/cwl_planer/actions/runs/44325645661) scheiterte dann jedoch **bei der Auth-Spalten-Ergänzung selbst (SQLSTATE 42501)**. Der lokale `postgres` ist nicht Tabellenbesitzer von `auth.one_time_tokens`; diese Tabelle gehört Supabase Auth. Wir umgehen diese Schranke **nicht durch neue Owner-Grants oder unsichere Umkonfigurationen**.

Stattdessen wurde die lokale Supabase-CLI-**v3.2.0** getestet: [Canary #44326509324](https://github.com/Smolmig/cwl_planer/actions/runs/44326509324) **erfolgreich** mit beiden bereits vorhandenen nullable `expires_at timestamptz` und `link_token_hash text`. Der neue Restore-Pfad pinnt diesen aktuellen lokalen Bootstrap und verwendet `scripts/restore_local_auth_compat.sql` **nur noch lesend** als Metadaten-Schema-Check innerhalb der SQL-Transaktion. Kein DDL/ALTER von Auth-Tabellen, keine stillschweigend übersprungenen Auth-Zeilen, keine Produktionsdatenbank-Verbindung. Bei künftig inkompatiblen Spalten stoppt der Restore erneut sichtbar. Das bestehende Backup #44283214780 wird erneut über den bewährten isolierten Workflow überprüft; **vor dessen erfolgreichem Ende bleibt der aktuelle Wiederherstellungsnachweis offen**.

---

## 18.11.2026 – Restore-Drill: neue Supabase-Auth-Spalten und CW-Entscheidungen

**Aktueller Fehlernachweis:** Das erfolgreich verschlüsselte produktive Backup [#44283214780](https://github.com/Smolmig/cwl_planer/actions/runs/44283214780) wurde im isolierten Restore [#44283531496](https://github.com/Smolmig/cwl_planer/actions/runs/44283531496) erfolgreich heruntergeladen, SHA-256-geprüft und entschlüsselt. Die Schemainstallation/Einspielung scheiterte dann in `auth-data.sql` beim COPY von `auth.one_time_tokens`, **SQLSTATE 42703** (undefinierte Spalte). **Der Restore-Test war ROT**, das verschlüsselte Backup selbst wurde dabei nicht widerlegt. Eine frühere grüne Abnahme vom 13.11. gilt nur für das damalige Datenbank-/Auth-Schema.

**Bestätigte Ursache:** Die gehostete Supabase-Auth-Tabelle besitzt zusätzliche nullable Spalten `expires_at` (timestamptz) und `link_token_hash` (text), die in der fest gepinnten lokalen Supabase-Testumgebung noch fehlen können. Für die Wiederherstellungsprobe gibt es jetzt die eng begrenzte, idempotente lokale Kompatibilitätsdatei `scripts/restore_local_auth_compat.sql`. Sie ergänzt **ausschließlich diese beiden Spalten** auf der ephemeren lokalen Datenbank, prüft die Typen und fehlende NOT-NULL-Einschränkungen, und wird im **gleichen SQL-Transaktionskontext vor `auth-data.sql`** angewandt. Keine Auth-Zeile wird übersprungen oder verändert; bei anderer Abweichung bricht der Test weiterhin ab. Kein produktives Supabase-Schema und kein Userkonto wird angetastet. Dies ist **keine allgemeine Migration oder vollständige Auth-Disaster-Recovery**.

**Zusätzliche Backup-Absicherung nach Cloud v1.27.0:** Der Test verlangt nun explizit `public.cwl_clan_cw_missed_decisions` (clanprivate Quittier-/Entschuldigungs-Historie) sowie die bisherigen CW/CWL-Kriegs-, Angriffs- und Missed-Tabellen und vergleicht **jeweils Zeilenanzahl, vollständigen COPY-Inhalt und aktiviertes RLS** in der lokalen Restore-Datenbank. Dadurch kann ein unverändert vorhandenes Backend-Backup nicht fälschlich als vollständig gelten, wenn die neue Owner-Entscheidungstabelle fehlt oder abweicht.

**Erneuter echter, isolierter Drill:** Die Helper-Action ist nun für den *gleichen* erfolgreichen Backup-Lauf `44283214780` konfiguriert. Ihre Änderung auf `main` startet erneut automatisch den isolierten Restore, ohne eine Verbindung zur produktiven Datenbank. **Ergebnis erst nach grüner GitHub-Actions-Abnahme dokumentieren; bis dahin kein bestandener Wiederherstellungstest für 18.11.** Siehe Issue #178. Das manuelle vollständige App-Backup mit genau einer Cloud-Datei und kontrolliertem Restore ist weiterhin eine eigenständige offene Funktion.

---

## Bestätigt 13.11.2026 – reales verschlüsseltes Backup vollständig isoliert geprüft

**Erfolgreicher echter Lauf:** [GitHub Actions #43515446413](https://github.com/Smolmig/cwl_planer/actions/runs/43515446413) hat das am 13.11.2026 erzeugte AES-256-verschlüsselte [Produktivbackup #43402344939](https://github.com/Smolmig/cwl_planer/actions/runs/43402344939) mit dem **nach PR #281 hinzugefügten exakten COPY-Inhaltsprüfer** wiederhergestellt. Dieser Nachweis ist erstmals **nach** der Inhaltsprüfungsänderung geführt worden und lässt sich direkt in den Actions-Schritten prüfen.

| Nachgewiesener Teil | Inhalt der isolierten Wiederherstellung |
| --- | --- |
| GPG / Backup-Integrität | Verschlüsseltes Artifact heruntergeladen, SHA-256 bestätigt, auf ephemerem Runner entschlüsselt |
| SQL-Import | Datenbank-Schema, Auth-Daten und Anwendungsdaten in lokales PostgreSQL **vollständig ohne SQL-Fehler** eingespielt |
| Auth-/App-Rowcounts und RLS | Erwartete COPY-Zeilenanzahlen sowie RLS der vorhandenen App-Tabellen erfolgreich geprüft |
| `public.cwl_stat_wars` | **73 Kriege**, exakter zeilenreihenfolgeunabhängiger Inhalts-Fingerprint mit Original-Dump identisch; RLS aktiv |
| `public.cwl_stat_attacks` | **1.502 Angriffe**, exakter Inhalts-Fingerprint identisch; RLS aktiv |
| `public.cwl_stat_missed` | **48 Fehlangriffsnachweise**, exakter Inhalts-Fingerprint identisch; RLS aktiv |
| Cleanup | Temporäre Datenbank und entschlüsselte Daten nach Test **erfolgreich gelöscht** |

**Damit ist der zuvor offene Nachweis „echten verschlüsselten Datenbankexport isoliert wiederherstellen und historische CW-/CWL-Statistik bis auf den Inhalt verifizieren“ erledigt.** Das gilt exakt für das Backup vom 13.11.2026. Regelmäßige spätere Backups bleiben weiterhin automatisch mit dem vorhandenen `workflow_run`-Restore zu prüfen; alte Nachweise können neue Änderungen nicht abdecken.

**Begrenzung:** Das ist **keine vollständige Plattform-Disaster-Recovery**. `roles.sql` wird auf dem lokalen Supabase-Runner nicht erneut eingespielt; Supabase-Projekt-/Auth-Provider-Einstellungen, GitHub-Secrets, Edge-Function-Veröffentlichung, E-Mail-Zustellung und ggf. externe Storage-Dateien sind damit **nicht** end-to-end wiederhergestellt. Die öffentliche Cloud-App bleibt auf **v1.18.1**. Der [ClashPerk-Draft #280](https://github.com/Smolmig/cwl_planer/pull/280) ist trotz bestandenem Backup-Gate weiter **NO-GO**, bis getrenntes gehostetes Staging, privater XLSX-Browser-Import, physisches iPhone/PWA, Migration/Help/Changelog/Version und finale Owner-Freigabe erfolgt sind.

---

## Ergänzung 13.11.2026 – echtes Backup mit dem neuen Inhaltsprüfer erneut testen

**Ziel:** Den bereits vorhandenen, am 13.11.2026 erfolgreich verschlüsselten Backup-Lauf [43402344939](https://github.com/Smolmig/cwl_planer/actions/runs/43402344939) mit dem **neueren** exakten Statistik-Content-Prüfer nochmals in einer unabhängigen lokalen Datenbank wiederherstellen. Das Artefakt `cwl-encrypted-db-43402344939` wurde heute als vorhanden und **nicht abgelaufen** bestätigt (30 Tage Aufbewahrung). Der [ältere Restore-Lauf 43402524839](https://github.com/Smolmig/cwl_planer/actions/runs/43402524839) war grün, liegt jedoch **vor** Einführung des exakten COPY-Inhaltsvergleichs und ist daher **kein** Beleg für diese neue Prüfung.

**Technischer Testpfad:** Der bereits bestehende `.github/workflows/test-encrypted-restore.yml` kann nun zusätzlich als **wiederverwendbarer GitHub-Actions-Workflow** mit einer explizit übergebenen `backup_run_id` genutzt werden. Der neue, auf `main` begrenzte Helper `.github/workflows/verify-encrypted-backup-drill.yml` löst beim **erstmaligen Merge seiner eigenen Workflowdatei** einmalig den sicheren Restore des genannten Bestandsartefakts aus. Später ist derselbe Helper per `workflow_dispatch` mit einer neuen Backup-Run-ID manuell nutzbar. Der nächtliche Auslöser `workflow_run` nach jedem erfolgreichen neuen Backup bleibt weiterhin aktiv.

**Datengrenzen:** Der Helper erhält **ausschließlich** den GitHub-Lesetoken, eine öffentliche Backup-Run-ID und das in den GitHub-Actions-Secrets hinterlegte GPG-Passwort. Er erhält **keine `SUPABASE_DB_URL`**, keinen DB-Admin-Zugang und kein Service-Role-Token. Die Wiederherstellung läuft ausschließlich gegen eine temporäre lokale PostgreSQL-Instanz unter `127.0.0.1` **mit einem auf dem Runner erst ausgewählten freien TCP-Port**. Der Port wird einmalig in der erzeugten lokalen Supabase-Konfiguration gesetzt und über `GITHUB_ENV` allen Wiederherstellungs- und Vergleichsschritten identisch übergeben; ein fest belegter Standardport ist nicht erforderlich. GPG-Entschlüsselung erfolgt nur innerhalb des Action-Runners. Das Artefakt wird auf SHA-256 geprüft. In den Logs erscheinen **keine** Spieler-/Clan-Datensätze, SQL-Dumps, Geheimnisse oder Vergleichshashes. Nach dem Test werden die temporäre lokale Datenbank und die entschlüsselten Dateien gelöscht. Das bestehende automatische Restore-Gate bleibt unverändert im Verhalten.

**Echter erster Re-Drill:** [GitHub-Run #43513814369](https://github.com/Smolmig/cwl_planer/actions/runs/43513814369) erreichte erfolgreich Download, GPG-Entschlüsselung, SHA-256 und Auth-Dump-Konsistenz. Die lokale Datenbank **startete nicht**, weil der GitHub-Runner Port `54322` bereits belegt hatte. SQL-Restore, Zeilenvergleich und exakter Statistik-Inhaltsvergleich wurden daher **übersprungen** und gelten **nicht als erfolgreich**. Der daraufhin getrennt vorbereitete Fix wählt einen freien Port, prüft den Konfigurationswechsel synthetisch und startet den bestehenden Helper durch einen gezielten Workflowdatei-Push erneut. **Nur ein nachweislich vollständiger grüner Wiederholungsrun darf das Gate schließen.**

**Zweiter echter Re-Drill / Umgebungsvariablen-Scope:** [Run #43514747116](https://github.com/Smolmig/cwl_planer/actions/runs/43514747116) hat das reale Artefakt erneut erfolgreich geprüft und **diesmal die lokale Supabase-Instanz mit einem freien Port gestartet**. Der letzte Health-Probe-`psql`-Befehl derselben GitHub-Actions-Step scheiterte jedoch wegen Bash `set -u`: Der in `GITHUB_ENV` geschriebene Wert `CWL_RESTORE_DB_PORT` wird von GitHub erst in **nachfolgenden** Steps eingelesen, nicht rückwirkend im laufenden Shell-Prozess. Der sichere Fix exportiert die Variable deshalb **zusätzlich im aktuellen Prozess vor der ersten psql-Probe**; die bisherige `GITHUB_ENV`-Weitergabe an die nachfolgenden Schritte bleibt erhalten. Auch dieser Lauf hat noch keinen SQL-Restore/Content-Vergleich ausgeführt und ist **kein** grünes Gate.

**Abnahme – erledigt für den konkreten Stand:** Der dritte echte [Wiederholungslauf #43515446413](https://github.com/Smolmig/cwl_planer/actions/runs/43515446413) ist nach den beiden dokumentierten Testumgebungsfehlern **vollständig erfolgreich**. Alle drei exakten Datenabgleiche und das Cleanup sind grün. Die gesamte Plattform-Wiederherstellung und die übrigen ClashPerk-Release-Gates bleiben separat offen (siehe oben).

---

## Ergänzung 13.11.2026 – verschlüsselte Statistik-Wiederherstellung absichern

Die täglichen verschlüsselten Datenbank-Backups und der nachfolgende isolierte Restore wurden am **13.11.2026** auf `main` erfolgreich ausgeführt ([Backup-Lauf](https://github.com/Smolmig/cwl_planer/actions/runs/43402344939), [Restore-Lauf](https://github.com/Smolmig/cwl_planer/actions/runs/43402524839)). Der damalige Produktiv-Workflow verglich zwar Zeilenzahlen und RLS der wichtigen Tabellen, **nicht aber den exakten Inhalt** aller historischen CW/CWL-Angriffe und Missed-Nachweise.

Eine unabhängige Backup-Prüfungsänderung ergänzt deshalb im bestehenden automatischen Restore-Workflow:
- `public.cwl_stat_wars`, `public.cwl_stat_attacks` und `public.cwl_stat_missed` als verpflichtende COPY-Tabellen mit Anzahlprüfung;
- den exakten, zeilenreihenfolgeunabhängigen COPY-Inhaltsabgleich jeder dieser Tabellen nach Wiederherstellung in der **isolierten lokalen Datenbank**, einschließlich RLS;
- synthetische Negativtests für gleichen Rowcount bei geändertem Sternwert, fehlenden Tabellenblock und ausgeschaltete RLS. Bei Abweichung ist der Restore-Check **rot**, nicht fälschlich grün.

Der Abgleich verwendet nur den **bereits entschlüsselten lokalen Backup-Dump** und die **lokale Restore-Datenbank auf 127.0.0.1 mit dynamischem TCP-Port**; keine Verbindung oder Schreiboperation zur produktiven Supabase-DB. Inhaltliche Zeilen/Hashes werden nicht in GitHub-Logs veröffentlicht. Diese Änderung ist ein **technisches Backup-Gate**, **kein** neues Cloud-App-Backup-/Import-Menü und kein Ersatz für die vollständige Infrastruktur-/Auth-/Storage-Disaster-Recovery (#178). `main` bleibt auf App-Version **v1.18.1**. Der echte Inhaltsabgleich ist inzwischen mit dem erfolgreich abgeschlossenen [Restore-Run #43515446413](https://github.com/Smolmig/cwl_planer/actions/runs/43515446413) nachgewiesen. Die umfangreiche ClashPerk-Release-PR #280 bleibt getrennt und weiterhin ohne Produktiv-Migration.

---

## Neue Produktentscheidung 09.11.2026 – vereinfachter Backup-/Import-Pfad (noch nicht live)

**Verbindliche Anforderung aus Nutzerfeedback:** [Issue #178](https://github.com/Smolmig/cwl_planer/issues/178). Die folgenden Punkte sind das **zukünftige Zielbild** und dürfen nicht mit bereits implementierter Funktionalität verwechselt werden.

| Variante | Sichtbarer Nutzerweg | Inhalt / Zweck |
| --- | --- | --- |
| **Cloud – interne technische Sicherung** | Automatisch, keine zusätzliche App-Backup-Variante für Nutzer | Vorhandene Cloud-Profil-Snapshots und externe verschlüsselte DB-Dumps samt geprüftem Restore-Prozess für Betrieb und Notfall erhalten. Snapshot in derselben Supabase-DB ist **kein** unabhängiges Offsite-Backup. |
| **Cloud – eine externe App-Datensicherung** | **Backup herunterladen** | **Eine** versionierte Datei für die wichtigen berechtigten Anwendungsdaten aus der **gesamten App**, inklusive Clanprofil(e), Mitgliedern/Notizen, Regeln/Planungen, CWL-Archiv, Statistiken und Angriffs-/Kriegs-/Quellhistorie sowie relevanten Einstellungen. Datenumfang erst nach Inventar aller Tabellen/Relationen festlegen. |
| **Cloud – wieder einspielen** | **Backup wiederherstellen** | Dieselbe Datei kontrolliert und idempotent einspielen; nach Totalausfall **erst Backend/Anmeldung/Autorisierung wiederherstellen**, dann App-Daten importieren. Keine doppelten Daten durch Überlappung oder Wiederholung, keine stillen Überschreibungen. |
| **Separate Offline-PWA** | **Einzelprofil** oder **alle Profile** sichern/importieren | Bisheriges lokales Einzel-/Sammelprofil-Backup erhalten, inklusive Rückwärtskompatibilität und ohne Cloud-Datenvermischung. |

- **Nur ein Cloud-Backup-/Restore-Weg**, keine zusätzlichen funktionalen Cloud-Teilbackups oder separater Statistik-Restore. Frühere Cloud-Plan-JSON-Downloadmöglichkeiten bei Einführung schonend zusammenführen, ohne alte exportierte Dateien oder interne technische Sicherungen unbrauchbar zu machen. Die folgenden Abschnitte dokumentieren teils historische tatsächlich vorhandene Mechanismen.
- **Statistik-Berichtexporte** bleiben als lesbare/teilbare Auswertung, nicht als Backupdatei. **ClashPerk-Originalimporte** bleiben als spezialisierter Erst-/Fremddatenimport erhalten ([#176](https://github.com/Smolmig/cwl_planer/issues/176)); nicht als zweites generisches Backup-Menü ausgestalten.
- **Sicherheit:** Rollen und Clanzugehörigkeit für jeden exportierten oder importierten Datensatz serverseitig prüfen (Multi-Tenant/RLS); ein Cloud-App-Backup umfasst nur autorisiert gesicherte Clans, keine fremden Beobachterdaten. Keine Passwörter, Tokens oder Service-Secrets in die exportierte Nutzerdatei. Importdateien prüfen, Sicherungspunkt/Bestätigung und atomare/rollbackfähige Wiederherstellung verlangen.
- **Wiederherstellung testen:** kompletter Roundtrip mit Kriegen/Angriffen/Quellen/Abdeckung, Duplikatimport, Cloud-Merge-Konflikt, verlorener DB nach Infrastruktur-Restore, unberechtigtem Clan-Zugriff und Offline-Einzel-/Sammelprofilen. Kein bloßer JSON-Export eines Planprofils als „vollständig“ bezeichnen.

---

## 1. Drei Ebenen, unterschiedliche Ausfälle

| Ebene | Was ist enthalten? | Wo gespeichert? | Wie wird wiederhergestellt? |
| --- | --- | --- | --- |
| Lokaler Recovery-Snapshot | Voriger lokaler Stand pro Browsergerät | localStorage (gleicher Browser!) | Bestehende Recovery-Funktion / JSON-Export |
| Automatische Cloud-Sicherungspunkte | Gemeinsamer CWL-Plan samt Mitgliedern, Regeln, gespielten Tagen und Archiven | `public.cwl_profile_snapshots` (selbe Supabase-Datenbank) | Besitzer über **Clan & Konto → Sicherungspunkte** |
| Verschlüsselter täglicher Datenbankexport | DB-Rollen, Schema, App-Daten und separate Auth-Daten | **GitHub Actions Artifact**, AES-256 mit GPG, 30 Tage | Herunterladen, lokal entschlüsseln und in eine frische Test-Datenbank importieren |

**Wichtig:** Cloud-Sicherungspunkte sind keine unabhängigen Backups: Wenn die Supabase-Datenbank verloren geht oder der Clan vollständig gelöscht wird, sind auch diese Snapshots weg. Deshalb gibt es zusätzlich den externen Workflow. GitHub Actions Artifacts sind keine dauerhafte Archivierung und laufen nach 30 Tagen ab.

## 2. Was bereits automatisch funktioniert

Die Datenbank legt vor einer Änderung des Cloud-Profils einen Snapshot an, wenn bisher noch keiner existiert, der jüngste mindestens 30 Minuten alt ist oder mindestens 20 weitere Revisionen entstanden sind. Pro Clan werden beim nächsten neuen Snapshot die ältesten Einträge auf maximal 24 reduziert. Snapshotdaten sind RLS-geschützt; nur bereits berechtigte Clanmitglieder können sie lesen.

Der **Besitzer** kann einen älteren Stand nach doppelter Bestätigung zurückholen. Die Wiederherstellung prüft die erwartete Cloud-Revision atomar und sichert den unmittelbar vorherigen aktuellen Stand separat. Vize und Beobachter können Sicherungspunkte als JSON herunterladen, nicht aber den gemeinsamen Stand zurücksetzen. Anschließend werden verbundene Clients durch die normale Realtime-/Revisionslogik aktualisiert.

Die App ist kein vollständiges Datenbank-Backup: Der JSON-Export enthält nur den gewählten Clanplan, nicht die Supabase-Accounts, Einladungen, Berechtigungen anderer Clans oder die Serverkonfiguration.

## 3. Externe tägliche Datenbank-Backups – AKTIV

**Stand 31.10.2026:** Der verschlüsselte Backup-Workflow wurde manuell erfolgreich ausgeführt (Lauf #2). Das Artifact wurde heruntergeladen und der isolierte Wiederherstellungstest #10 hat Schema, Auth- und CWL-Anwendungsdaten eingespielt sowie Datensatzzahlen und RLS geprüft. Nachfolgend bleibt die Einrichtung als Anleitung für spätere Neuinstallationen dokumentiert.

1. In GitHub `Smolmig/cwl_planer` → **Settings → Secrets and variables → Actions → New repository secret**.
2. `SUPABASE_DB_URL`: Supabase Dashboard → Projekt → **Connect** → **Session pooler** (Transaktions-Pooler vermeiden, weil `pg_dump` eine längere Session benötigt). Die vollständige URL inklusive DB-Passwort dort kopieren. Sonderzeichen im Passwort korrekt URL-encodieren. **Niemals in einen Chat, in HTML, Commit, Screenshot oder in ein Issue kopieren.**
3. `CWL_BACKUP_PASSPHRASE`: eigenes zufälliges starkes Passwort mit mindestens 24 Zeichen. Außerhalb von GitHub im Passwortmanager sicher hinterlegen; **ohne dieses Passwort sind die Backups nicht wiederherstellbar**.
4. GitHub → **Actions → Encrypted Supabase backup → Run workflow**. Erst wenn der Lauf grün ist und ein nichtleeres `cwl-encrypted-db-<run-id>`-Artifact vorhanden ist, gilt der externe Backup-Job als erfolgreich eingerichtet. Danach folgt der tägliche Zeitplan 02:17 UTC. Ein fehlendes Secret führt bewusst zu einem fehlschlagenden Lauf mit klarer Fehlermeldung.
5. Monatlich mindestens ein verschlüsseltes Artifact **zusätzlich außerhalb GitHub** in einem geschützten Speicher sichern, beispielsweise verschlüsselter Tresor/Cloud oder externe Festplatte. Ein wiederholt fehlgeschlagener Actions-Lauf muss aktiv untersucht werden.

Der Backup-Workflow erhält nur `contents: read`; der Restore-Test zusätzlich `actions: read`, um das verschlüsselte Artifact herunterladen zu können. Es werden **keine** SQL-Dumps ins öffentliche Git-Repository committed. Artefakte verlassen den Runner ausschließlich **nach** GPG-Verschlüsselung. Der Workflow testet nach der Verschlüsselung die Entschlüsselbarkeit des TAR-Archivs und speichert eine SHA-256-Prüfsumme.

**Automatischer Restore-Test:** `.github/workflows/test-encrypted-restore.yml` startet nach jedem erfolgreichen Lauf von `Encrypted Supabase backup` auf `main` automatisch (GitHub-Event `workflow_run`). Er übernimmt die Run-ID des gerade erstellten Backups, entschlüsselt das Artifact nur auf dem temporären GitHub-Runner, spielt die Anwendungsdaten in eine isolierte lokale Supabase-Datenbank ein und prüft Zeilenzahlen und RLS. Bei fehlgeschlagenem Backup wird der Restore-Job übersprungen. Der bisherige manuelle Test über `workflow_dispatch` bleibt erhalten. **Diese neue automatische Verkettung wurde noch nicht mit einem nachfolgenden Backup-Lauf praktisch getestet.**

**Achtung:** Der kostenlose Supabase-Plan enthält keine täglich abrufbaren Plattform-Backups. Ein grüner Backup-Workflow ersetzt keine echte Wiederherstellungsprobe.

## 4. Wiederherstellungsprobe / Disaster Recovery

Für einen einfachen versehentlichen Spieler-/CWL-Fehler: In der Cloud das passende Profil/Sicherungspunkt wählen und nur als Besitzer nach vollständiger Bestätigung wiederherstellen; idealerweise zuvor ein JSON exportieren.

Für einen Supabase-Totalausfall:
1. Letztes verschlüsseltes Artifact aus Actions herunterladen und die SHA-256-Prüfsumme des verschlüsselten Files prüfen.
2. Auf einem **eigenen sicheren Rechner** GPG mit dem hinterlegten Passwort ausführen, um `cwl-backup.tar.gz.gpg` zu entschlüsseln (Passwort nicht in die Shell-History als Klartext übernehmen), TAR entpacken. Enthalten: `roles.sql`, `schema.sql`, `data.sql`, `auth-data.sql` und eine Zeitstempel-README.
3. Neue **Test-Supabase-Instanz** einrichten. Rollen, Schema und App-Daten nach der offiziellen Supabase-Anleitung importieren. Auth-Daten sind bewusst separat und erfordern eine gezielte Migration in das neue Auth-Schema; nicht blind in ein aktives Produktionsprojekt einspielen.
4. Prüfen: Auth-Benutzer vorhanden; `public.cwl_clans`, `public.cwl_clan_memberships`, `public.cwl_cloud_profiles`, `public.cwl_change_events` und `public.cwl_profile_snapshots` korrekt; Zugriffsrechte/RLS aktiv. Supabase Edge-Functions und ihre **Secrets** sowie die öffentliche Frontend-Projektkonfiguration müssen separat wiederhergestellt werden. Fehlende Auth-/Storage-Anpassungen und Migrationshistorie separat beachten.
5. Erst nach erfolgreicher Probe und vollständiger Validierung eine Produktions-Umschaltung durchführen.

**Nachgewiesen:** Am 31.10.2026 hat der manuelle isolierte Restore-Test #10 das verschlüsselte Artifact aus Backup-Lauf #2 entschlüsselt und das Schema, Auth- und CWL-Daten erfolgreich in eine lokale Testdatenbank importiert. Für die fünf zentralen CWL-Tabellen sowie `auth.users` stimmen die Zeilenzahlen mit dem Backup überein; RLS ist bei den geprüften CWL-Tabellen aktiv. Überschneidende Auth-COPY-Blöcke werden nur bei identischem Inhalt dedupliziert; leere plattformverwaltete Storage-Vector-Tabellen werden beim lokalen Test übersprungen.

**Weiterhin offen:** `roles.sql` wird im lokalen Test nicht importiert, weil die lokale Supabase-Instanz ihre Systemrollen bereits selbst provisioniert. Ein vollständiger Disaster-Recovery-Test in einem frischen gehosteten Supabase-Projekt (einschließlich Rollen, Secrets, Edge Functions, externen Storage-Objekten und End-to-End-Anmeldung) wurde noch nicht durchgeführt. Ein grüner lokaler Restore-Test darf daher nicht als vollständig bewiesene Produktionswiederherstellung missverstanden werden.

## 5. Speicher- und Performance-Optimierungen

- Beim lokalen Speichern prüfen beide App-Versionen zuerst, ob sich das serialisierte Profil überhaupt verändert hat. UI-only-Renders verursachen dann keinen erneuten kompletten Schreibvorgang.
- Die Backup-Kopie unter `RECOVERY_KEY` wird nicht mehr nach jedem lokalen Speichern neu geschrieben, sondern maximal ungefähr alle 15 Minuten, sofern ein gültiger vorheriger Stand existiert. Der **aktuelle** geänderte Stand wird weiterhin sofort gespeichert.
- Die Tagessortierung nutzt einmal pro Berechnung ein `Map` der Mitgliederreihenfolge statt mehrfaches lineares `indexOf` innerhalb des Sortiervergleichs. Die Auswahlkriterien, Regeln und die Tie-Break-Formel bleiben unverändert.
- Die Cloud-Wiederherstellungs-UI wurde in `cloud-backups.mjs` ausgelagert. Nur Metadaten der letzten 24 Snapshots werden zunächst übertragen; die volle JSON-Nutzlast wird nur beim Download/Wiederherstellen geladen.
- Profil-Datenformat bleibt **v9** und der Speicherschlüssel `cwl_planer_mobile_v9`; keine Datenmigration, kein Löschen von Archiven.

## 6. Monitoring und Grenzen

Zum Start der Runde: ca. **12 MB PostgreSQL-Datenbankgröße**, ein Cloud-Profil mit ca. **13,7 KB JSON** und rund **82 Änderungsereignisse**. Das ist eine Momentaufnahme, keine Verbrauchsprognose. Bei mehreren Clans werden Realtime-/Datenverkehr und Angriffshistorien eher zum Problem als die jetzigen Mitgliederlisten.

Regelmäßig kontrollieren: GitHub Actions Backupgrün, Größe/Anzahl der Artifacts, Supabase Quota/DB-Größe, Realtime und Edge-Function-Aufrufe, Fehlerraten, fehlgeschlagene Restore-Versuche. Auf Supabase Free ist die Plattform-Datenbank nach Inaktivität pausierbar.

## 7. Quellen

- Supabase offizielle Anleitung: https://supabase.com/docs/guides/deployment/ci/backups
- Supabase Plattform-Backups: https://supabase.com/docs/guides/platform/backups
- Supabase CLI Dump & Schemafilter: https://supabase.com/docs/reference/cli/global-flags
- GitHub Actions Artifacts: https://github.com/actions/upload-artifact


## Paket 6 – Betreiberbackup-Abnahme (29.11.2026, Kandidat)
- Vorheriger Paket-6-HEAD 8389173: alle 14 Workflows grün. Format 2 bleibt unveröffentlicht.
- Die vorhandene explizite private Sicherung inventarisiert bereits dynamisch alle privaten Tabellen. Neu: unabhängiger read-only Katalogvergleich vor/nach dem Dump (nur Anzahl 0/5), fail-closed bei teilweiser Installation oder Schemawechsel. Wenn Paket 6 installiert ist, müssen die vier neuen privaten Witness-/Checkpoint-/Release-Tabellen und die öffentliche Archivtabelle samt vollständiger COPY-Projektion vorhanden sein; auch leere Tabellen zählen. Beide Release-Singletons müssen genau eine Zeile enthalten. Normaler CW-Bericht aus dem Standarddump wird zusätzlich im verschlüsselten Manifest zeilen-/hashgenau erfasst und nach Replay geprüft. Neue Tabellen müssen RLS und die vorgesehenen direkten Grants behalten; kein Service- oder Browser-Schreibrecht. Alte Manifeste bleiben unverändert prüfbar. Keine neue Klartextausgabe oder Aufbewahrungsänderung.
- Abnahmereihenfolge: isolierte synthetische Tests inklusive PostgreSQL-COPY-Roundtrip, dann geordnete Installation aller fünf Tabellen bei deaktivierten Release-Schaltern, danach echter verschlüsselter Betreiberbackup-Lauf und isolierter Replay genau dieses Artefakts. Erst dann Freigabe. Bei Teilinstallation schlägt die neue Backup-Prüfung absichtlich fehl; bestehende Artefakte bleiben erhalten. Separater vollständiger Hosted-Rehost inkl. Rollen/Secrets/Storage, Auth-Login und kontrolliertes Wiederabschalten von Release-Schaltern vor öffentlichem Traffic bleiben offen. Mehrere einzelne Dump-Kommandos sind kein gemeinsamer MVCC-Snapshot; zeitlich konkurrierende Writes bleiben eine bekannte Grenze. Keine Produktivänderung durch diesen Entwurf.


## 02.12.2026 – Betreiberbackup: Grind-Ledger-Gate ergänzt
- Separater unabhängiger Katalogabgleich vor/nach den SQL-Dumps für die zwei öffentlichen Grind-Datentabellen und die private Release-Tabelle (0 oder 3). Teilinstallation, fehlender COPY-Block auch bei null Zeilen, fehlende/zusätzliche Spalten und fehlender Singleton werden abgewiesen. Das Inventar enthält keine Klartextdaten außerhalb des verschlüsselten Artefakts.
- Exakte Zeilenzahl und sortierter SHA-256-Digest beider Tabellen sowie private Release-Daten nach Wiederherstellung kontrolliert. RLS an, keine direkten Rechte für anon/authenticated/service_role; separate Gate-Familie unabhängig vom 5-Tabellen-Archiv/Backup-Gate. Alte Artefakte ohne Ledger behalten ihr bisheriges Manifest.
- Neue synthetische Unit-Tests und echte PG17-COPY-Roundtrip-Fixture mit NULL/false, mehreren Reset-Epochen, manipulierten Events/Checkpoints und unzulässigen Grants. CI noch ausstehend; keine Migration, keine Produktionsaktivierung, keine neue Spendengutschrift. Kampagnenleser/Cutover und verifizierte Reset-Semantik bleiben für #366 offen.
