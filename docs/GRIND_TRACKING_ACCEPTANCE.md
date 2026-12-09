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
