# Grind: Tracking-Abnahme (#351 / #366)

## Live-Bestandsaufnahme 09.12.2026
Read-only geprüft: United Fighters 1702 positive Spendenereignisse, 5 normale CW und 5 CWL finalisiert, letzte vollständige Rosterbeobachtung 14:35 UTC. UF 2 und UF2 je 152 Ereignisse, 0 normale CW und 5 CWL; getrennte App-Clan-IDs, nicht addieren. Keine offene Grind-Kampagne.

| Kriterium | Aktueller Status |
| --- | --- |
| Normale CW-Sterne, Angriffe, Dreier | Serverseitig unterstützt, nur finalisierte API-Kriege, Zuordnung nach Kriegsstart |
| CWL-Sterne, Angriffe, Dreier | Separat unterstützt, gleiche Zeitraumregel |
| Spenden | Gespeicherte positive Deltas; Reset löscht alte Deltas nicht. Zeitgrenzen und erste Rückkehrbeobachtung noch nicht verlässlich vollständig. |
| Discord, Abstimmung | Manuell, keine Discord-API-Verifikation |
| Raid, Ranked, Clanspiele, Home/Legend | Nicht als produktiv belegte automatische Kriterien freigegeben; #355 Diagnose noch live auszuführen |

## Separater Grind-Nachweis
Der Collector prüft derzeit zwei PRESENT-Snapshots innerhalb 3h und archiviert nur positive Deltas mit Endzeit. Ein unbekannter Zählerabfall, Rückkehr mit bereits positivem Zähler und Datenlücke sind keine belegten Null-Resets. Das neue Referenzmodell speichert Intervalle mit Scope (App-Clan, Clash-Clan, Player), Start, Ende und Delta; Summierung nur vollständig im Kampagnenfenster, doppelte identische Ereignisse einmal, widersprüchliche Ereignisse ablehnen. Wiener inklusive Endtage in UTC-Instants umrechnen, keine starre 24h-Annahme. Historische validierte Deltas ohne Startzeit nur mit konservativer 3h-Untergrenze für den frühestmöglichen Intervallbeginn verwenden. Keine Retro-Änderung gespeicherter offizieller Ziehungen.

Wichtig: Ein beobachteter Nullwert nach Reset ist eine Baseline, nicht eine neue Gutschrift. Erste positive Rückkehrbeobachtung nur dann zusätzlich gutschreiben, wenn tatsächliche Reset-Semantik und vollständiges Zeit-/Clanintervall verifiziert werden können. Bis dahin konservativ weiterzählen, keine Schätzung.

## Release-Gates
- Referenztests, dann SQL-Parität mit echten vorhandenen Service-RPCs, Reihenfolge/Dedupe und parallelen Polls prüfen.
- Vor persistentem Intervallstart: Backup-Contract erweitern. Der aktuelle portable Export und Client-Schema führen bei cwl_clan_donation_observations eine explizite Spaltenliste ohne Intervallstart; kein stilles Weglassen neuer Daten im Restore.
- Bereits beobachtete Loyalitätsdeltas, Profil-/Mitgliedsdaten, Rechte und alte offizielle Pools nicht ändern.
- Reale API-Probe #355: autorisierter manueller Workflow, Connector hat keinen Dispatch. Keine Abschwächung der OIDC-Prüfung.
- Neue Daten erst nach vollständiger Migration/Backup-/SQL-Abnahme, echte Kampagnen nur durch Nutzer. Bis dahin keine volle automatische Spendenabdeckung versprechen.

## Ergänzung Nutzerfeedback 09.12.
Spätere Beitritte nach Kampagnenstart grundsätzlich zulassen; der Live-SQL-Check bestätigt dynamischen Roster-Union mit Angriffs-/Spendenevidenz. Nicht bloß den Plan-Mitgliederbestand verwenden. Aufnahme nach beobachtetem Beitritt in den verknüpften Clash-Clan, belegte Leistungen innerhalb des relevanten Fensters, alte Evidenz bei Leave/Rejoin behalten; keine fremden Clanleistungen importieren. Nach Ende keine neu eintretenden Spieler ohne relevante Vorevidenz aufnehmen. Identische Mindestziele als Vorschlag, keine automatische Pro-rata-Regel. Abnahme mit Neuzugang, verspäteter Planaufnahme bereits beobachteter Mitglieder, Rückkehr und Endgrenze; reine Profilanlage ist kein Clanbeitrittsbeweis.

Zusätzliche Trackingpriorität: Raid-Teilnahme (individuelles attackLimit + bonusAttackLimit, abgeschlossene Wochenenden), Ranked-Angriffe/-Sterne/-Dreier und belastbare Teilnahmequote aus Gruppen-/Battlelog-Daten, Clanspiele als Games-Champion-Deltas mit beobachteter Baseline und offen ausgewiesener Account-/Clan-Zuordnungsgrenze. Danach weitere belegbare Heimatdorf-/Legend-Metriken; keine Erfindung von Onlinezeit. Öffentliche API-Recherche stützt die Machbarkeit, keine Live-Provider-Verifikation: https://developer.clashofclans.com/ ; https://clashofclans.js.org/docs/api/interfaces/APICapitalRaidSeasonMember ; https://github.com/MasiaAntoine/clash-of-clan-api-doc-official/blob/en/API/leagues/leaguegroup.md ; https://docs.clashperk.com/faq ; https://support.supercell.com/clash-of-clans/en/articles/clan-games.html . Die vorhandene #355 Diagnose bleibt das Live-Gate.

Optionales Bonusmodell, nur Vorschlag/Referenz: weiterhin gleichgewichtete Ziehung wählbar. Bei Bonusmodus müssen zunächst alle aktivierten Mindestziele erfüllt sein. 4 Grundlose je qualifiziertem Teilnehmer, je 1 Zusatzlos für ein separat festgelegtes, belegtes Bonusziel pro Aktivitätsbereich, höchstens 2 Zusatzlose insgesamt. Keine doppelte Belohnung derselben Leistung (z.B. CW-Angriffe und CW-Sterne), kein Bonus für unklare Daten, keine unbegrenzte Lossteigerung. Maximal 6:4 bzw. 1,5-fache relative Gewinnchance gegenüber einem qualifizierten Spieler ohne Bonus. Maximal erreichbare Ziele nicht künstlich überschreiten lassen, z.B. Raid-Teilnahme 100%; Bonusziel explizit und erreichbar konfigurieren. Bei Personenmodus keine Account-Summen: höchstens ein qualifizierter Account je Person gemäß bisheriger Hauptaccount-Regel, dessen gedeckelte Lose gelten. Bestehende Kampagnen und offizielle Ergebnisse behalten ihr gespeichertes Modell, neue Regeln vor Start festlegen. Produktive SQL- und UI-Integration erst nach bestätigter Trackingbasis, inklusive Witness, Gewichte, sichtbare Los-/Prozentbegründung, Testziehung, einmalige persistente Ziehung und Rechte. Keine neue verbindliche Clanregel beschlossen.

## SQL-Shadow 09.12.
4525089: 1273/1273 Regression, 4/4 Workflows grün. Neuer experimenteller SQL-Pfad speichert interval_start in derselben vorhandenen append-only Beobachtungszeile, direkt aus OLD.last_donations_at im bestehenden Trigger. Keine Änderung der bisherigen Loyalitäts-/Abwesenheitslogik oder alter Deltas. Shadow-Funktion für sichere Fenstergrenzen, Legacy-3h-Hülle und Anzahl grenzüberschreitender Ereignisse; noch nicht im Kampagnen-RPC. Referenzmodell korrigiert überlappende konservative Legacy-Hüllen (keine echten Doppelereignisse). Realer Collector-RPC-Replay in lokaler Supabase CI: Rejoin/Reset 3000, späte Aufnahme 200 statt 9200, Retry, DST, Rechte. Vor produktiver Spaltenerweiterung müssen der explizite portable Export, Client-Schema und beide witnessed restore-Pfade samt Rückwärtskompatibilität und Encrypted Restore geprüft/angepasst werden. Noch keine produktive Mutation, keine Migration versioniert.
