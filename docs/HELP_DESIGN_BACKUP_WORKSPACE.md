# Paket 6 – Hilfe, Designs, Backup, Archiv

## Hilfe: erste Etappe
Basis v1.41.0 (10ecdb7): Main, Pages, Safari, offizieller Release am 28.11.2026 22:24 UTC grün. Alle 28 bisherigen Hilfeeinträge und 12 Cloud-Detailartikel bleiben erhalten, nach sechs Nutzeraufgaben plus fünf Cloud-Themen gruppiert; Schnellstart vor den Nachschlagebereichen, Installationsbutton erhalten. Korrigierte veraltete Mitgliederabgleich-/Zugangs-/Strategie-/Form-/Saisonstarttexte, Grind-Hilfe mit tatsächlichen verfügbaren Kriterien und Grenzen ergänzt. Backup-Arten klarer unterschieden. Keine Plan-/Datenänderung. Keine globalen Sprach- oder Theme-Änderungen. Verbleibend: Detailprüfung aller fachlichen Zahlen/Regeln gegen Module, Screenshot-Sichtprüfung, echte Geräte, vollständiges Backup-Schemaaudit, Archiv. CSS-Viewport 683 als Reflow-Annäherung, kein tatsächlicher Browserzoom.

Release-Einstufung zunächst PATCH-Kandidat (Hilfeorganisation/Copy), kein Versionsbump bis Paketumfang feststeht; eine neue eigenständige Funktion erfordert MINOR.

## Backup-Abdeckung: bestätigte Lücke und Sicherheitsgrenze
- Format 1: `cloud-portable-backup-core.mjs` führt exakt 17 erlaubte Tabellen aus dem Schema-Stand 19.11. auf. `scripts/cwl-goldpass-official-release.sql` definiert `cwl_goldpass_raffles`, die in dieser Liste fehlt. Damit ist die bisherige allgemeine Vollständigkeitszusage nicht haltbar.
- UI und Hilfe DE/EN korrigiert, Test für statische und dynamische Beschriftungen ergänzt. Keine Änderung von Exportformat, Serverbeleg, Zugriffsschutz, Restore-Transaktion, Produktionsdaten oder vorhandenen Backups.
- Vor einer Format-Erweiterung: alle seit 19.11. hinzugekommenen nutzerrelevanten Tabellen und Spalten gegen die tatsächlichen Export-/Restore-RPCs und Hosted-Schema inventarisieren (Grind, Mitgliedsmerkmale, offizielle Ziehungen, strategische Einstellungen). Für abgeleitete Assignments und Claims getrennt prüfen, ob sie sicher neu berechnet werden können. Format-1-Dateien weiterhin lesen und Umfang klar benennen. Neue immutable Ziehungen nicht duplizieren, Replay und Herkunft prüfen; nur leere Ersatzclans und transaktionale Restore-Tests. Keine Erweiterung bloß durch Client-Allowlist.
- CI und tatsächliche visuelle Abnahme noch offen. Das ist ein erster Sicherheits-/Transparenzfix, kein vollständiger Backup-Ausbau.

## Arena-Designs (Cloud)
- Nur Arena Dunkel (Standard, interner Token `arena`) und Arena Hell (Token `light`) in der Auswahl. Arena Dunkel bleibt optisch unverändert; Arena Hell verwendet warme helle Flächen, kontrastreiche Goldakzente und die gemeinsamen semantischen Farben.
- Beim ersten Paint und beim Laden derselbe Normalisierer: dark/cyber/arena/ungültig → arena, light/cyberlight → light, system → einmalig nach aktuellem OS-Farbschema. Kein automatischer Wechsel während einer Sitzung. Die gemeinsame lokale Einstellungsdatei wird beim Start nicht geschrieben; beim nächsten regulären Speichern der UI-Einstellungen wird der normalisierte Wert gespeichert. Keine Profil-, Plan- oder Clanmigration.
- Offline-PWA bewusst unverändert (separater Release und gemeinsame gespeicherte Präferenz). Legacy-CSS der Cloud bleibt bis zur vollständigen komponentenübergreifenden Abnahme als inaktive Kompatibilität erhalten; keine weitere auswählbare Cloud-Variante.
- Tests für beide Auswahloptionen, Migration, blockierten/beschädigten Speicher, Erhalt anderer UI-Einstellungen, Kontrast und Browser-Matrix bei 320/390/430/1366/1440 px ergänzt/angepasst. Neue CI, tatsächliche Screenshot-Sichtprüfung und reale Geräte bleiben offen; kein Release.
