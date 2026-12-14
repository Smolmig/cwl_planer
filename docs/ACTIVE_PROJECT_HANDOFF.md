# Aktiver Projektstand – 14.12.2026

Vor und nach jeder Aufgabe gelten AGENTS.md und docs/START_HERE.md. Prioritäten: [#121](https://github.com/Smolmig/cwl_planer/issues/121); Fachdetails in den zuständigen Issues. Historische Nachweise im [bisherigen Handoff auf a647baf](https://github.com/Smolmig/cwl_planer/blob/a647bafe10717adf5c02c7bd2de8ec099431f4ca/docs/ACTIVE_PROJECT_HANDOFF.md), nicht erneut als offene Arbeiten behandeln.

## Aktuell: Cloud v1.72.0 veröffentlicht und Backend verifiziert

- Integrations-PR [#486](https://github.com/Smolmig/cwl_planer/pull/486), Head f6a8bd6, 11/11 Workflows, [1423/1423 Regression](https://github.com/Smolmig/cwl_planer/actions/runs/49393265558), keine Skips; [Goldpass SQL/Chromium/WebKit](https://github.com/Smolmig/cwl_planer/actions/runs/49393265706) vollständig grün. WebKit-Installationsverzögerung ohne Testfehler beendet. Merge a647baf; #480/#483/#484/#485 als Vorfahren gemergt/geschlossen. MINOR wegen neuer rückwärtskompatibler Funktionen.
- [Pages-Deployment 49405092731](https://github.com/Smolmig/cwl_planer/actions/runs/49405092731), [ClashPerk WebKit 49405105213](https://github.com/Smolmig/cwl_planer/actions/runs/49405105213) und [Historical CWL SQL 49405105454](https://github.com/Smolmig/cwl_planer/actions/runs/49405105454) erfolgreich, [Main-Regression 49405104916](https://github.com/Smolmig/cwl_planer/actions/runs/49405104916) erfolgreich (1423/1423, 0 Skips). [Offizieller Release v1.72.0](https://github.com/Smolmig/cwl_planer/releases/tag/v1.72.0) veröffentlicht am 14.12.2026 um 23:12 MEZ. Direkter HTTP-Abruf von Pages im Chat nicht möglich; keine visuelle/echte Geräteabnahme behaupten.
- Freigegebener Umfang: Eventabschluss und separate Gewinnübergabe; kompakte Grind-Ziele, historische Namen und neutraler Austrittsstatus; Ranked je Liga, Vergleiche, Matrix, gemeinsamer manueller Refresh; Archiv mit belastbaren Endsternen und getrennten CWL-Durchgängen. Auto-60s-Aktualisierung weiterhin deaktiviert.

## Backend und Datenintegrität

- #487 / #178 Backup-Fix auf bfb2ad0. [Verschlüsseltes Backup](https://github.com/Smolmig/cwl_planer/actions/runs/49393134873) und [isolierter Restore](https://github.com/Smolmig/cwl_planer/actions/runs/49393724272) vollständig erfolgreich; exakte Privatdaten, CW/CWL-Fakten und RLS verifiziert. Kein Produktiv-Restore.
- Produktiv angewendet: Supabase-Migration `20261214220718_grind_v172_handover_and_verified_event_names`. Quellen am freigegebenen Head f6a8bd6: supabase/migrations/20261213110000_grind_prize_handover.sql (Blob e3bf7f8a790c9a496762893fbf172ad5622430b6) und supabase/experimental/grind-event-names.sql (Blob 4ec417518a561535ee517f3dfe4ada43828e90e4), mit Vor-/Nach-Fingerprint- und ACL-Guard gemeinsam ausgeführt. Tatsächlich registrierte Migration nicht mit früherem Dateinamen verwechseln.
- Postflight: Projektion e4bd47c4da406e6d5a12c72fc9844494, Manager d7540a07e83c9696b13ad7c86d5012bb, Reader e85c46b00289129ee2e8d5808f3b5e73, jeweils exakt erwartet. Handover nur authenticated plus Owner-/Revision-/Receipt-Guard; private Projektion kein Execute für anon/authenticated/service_role. Advisor-Warnung zu bewusst exponiertem SECURITY DEFINER RPC dokumentiert, keine ungezielte Rechteänderung. Ursprüngliche Hashes und geprüfter Rückfallweg in [#486 Freigabe](https://github.com/Smolmig/cwl_planer/pull/486#issuecomment-7715513992); Originaldefinitionen im wiederherstellbaren Backup.
- Lesende Vorschau der neuen Projektion: 51/51 Eventteilnehmer, 0 Ersatznamen, 6 belegte Abwesenheiten, keine Gewinnübergaben. Persistierter öffentlicher Stand nach regulärem Refresh 22:12:01 UTC verifiziert: 51 Teilnehmer, 0 Ersatznamen, 6 bestätigte Abwesenheiten, keine Ziehung/Übergabe. Keine echte Ziehung, keine Qualifikations-/Los-/Regelmutation, keine Retention oder Löschung.

## Nächste Schritte

1. Release, Main-CI und öffentlicher Snapshot verifiziert; direkte Browser-/Geräteabnahme weiterhin offen.
2. #213 praktische UAT: iPhone Safari/PWA, Desktop/Ultrawide, Grind-Identität und Zahlen, Statistikfilter/Refresh/Ranked, Archiv. Echte Eventabschluss-/Ziehungsaktionen nur beim regulären Eventende; keine Testziehung. Nächste CWL separat.
3. Projekt-Skills #488: fünf schlanke `.agents/skills/`-Workflows und Querverweise zum Obsidian-Design; auf main gemergt als 7d44ceb nach [1423/1423 Regression](https://github.com/Smolmig/cwl_planer/actions/runs/49405575232), ohne Skips. Docs-only, kein Cloud-App-Release. Tatsächliche Codex-Erkennung und Nutzen mit neuem Auftrag verifizieren. Main-CI des Doku-Merges separat prüfen.
4. Danach Roadmap #121: insbesondere Planer #407 vor Januar-CWL und Eventabschluss #436/#430; Clan-Hub #469 erst nach dem Event. Aufbewahrung #428/#445 separat, nicht vor gesicherter Gewinnübergabe.

Weitere historische Details sind über Git, Issue-Kommentare und archivierte Dokumentation erhalten. Offene Arbeit nicht anhand alter Versionsstände ableiten.
