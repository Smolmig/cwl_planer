# Fachvertrag: Gast-Entwurf im Planer (verbindlich seit 18.12.2026)

Quelle der Entscheidung: Nutzerfreigabe vom 18.12.2026 im Projektthread zu [#356](https://github.com/Smolmig/cwl_planer/issues/356) (Empfehlung des unabhängigen Reviews zu [#496](https://github.com/Smolmig/cwl_planer/pull/496) übernommen). Dieser Vertrag ersetzt die frühere Arbeitsannahme „nur Sitzung/Arbeitsspeicher“. Technische Umsetzung: `planner-ui/guest-store.mjs`, Tests `tests/planner-ui-core.test.cjs` und `tests/planner-ui-browser.test.cjs`.

## Regeln
1. **Browser-lokal über Sitzungen hinweg.** Ein Gast (ohne Konto) behält seinen Entwurf nach Neuladen und Browser-Neustart auf demselben Gerät/Browser.
2. **Keine Cloud-Synchronisation.** Der Entwurf verlässt den Browser nie (kein Upload, kein Abgleich zwischen Geräten, keine serverseitige Kopie).
3. **Kein Gastbackup.** Es gibt keinen Export, kein Cloud-Backup und keinen Backup-Eintrag für Gast-Entwürfe.
4. **Keine automatische Übernahme in ein Benutzerkonto.** Anmeldung oder Registrierung lesen, verschieben oder löschen den Gast-Entwurf nie. Eine spätere bewusste Übernahmefunktion wäre eine neue Produktentscheidung.
5. **Bewusstes Zurücksetzen.** Löschen nur durch ausdrückliche, bestätigte Nutzeraktion („Entwurf zurücksetzen“, auch beim Wechsel zu einem anderen Clan-Tag und beim Ersetzen durch ein Altbackup). Nie automatisch, nie durch Fehler, nie durch Updates.
6. **Ein Entwurf pro Browser.** Ein Gast hält einen Clan; ein anderer Tag setzt den Entwurf bewusst zurück.
7. **Eigener Speicherplatz.** Schlüssel `cwl_planer_guest_v1` (Schema-Version 1). Die Daten des alten Offline-Planers (`cwl_planer_mobile_v9`), Theme-Einstellungen und alle Cloud-Schlüssel werden vom Gast-Speicher weder gelesen noch geschrieben oder gelöscht.
8. **Minimale, geprüfte Daten.** Gespeichert werden nur Clan (Tag, Name), Mitglieder mit Planungsfeldern (Name, Tag, RH, dabei, fix, Priorität, Drei-Sterne-Einschätzung, Status je Tag, Clanrolle), bestätigte Saisongröße (sonst unbekannt) und Ladezeit. **Nicht** gespeichert: Statistik, gespielte Tage/Aufstellungen, Rollen, Tokens, Kontodaten. Eingelesene Daten werden bereinigt und begrenzt (max. 400 KB, 80 Mitglieder).
9. **Unbekannt bleibt unbekannt.** Eine Teamgröße wird nur gespeichert, wenn eine Quelle sie bestätigt hat; sonst bleibt die Planung vorläufig (Teilnehmerliste).
10. **Ehrliche Fehlerzustände.** Speicher voll/nicht verfügbar (z. B. privater Modus): Planung funktioniert weiter, die Oberfläche sagt, dass der Entwurf das Neuladen nicht übersteht. Unlesbarer Eintrag: Hinweis, wird nicht still gelöscht (ein neuer Entwurf ersetzt ihn erst nach bewusstem Laden). Eintrag einer **neueren** Schema-Version: unverändert lassen und nie überschreiben, bis der Nutzer bewusst zurücksetzt.
11. **Nur Gäste.** Angemeldete Rollen lesen und schreiben den Gast-Speicher nie. Berechtigungen bleiben Aufgabe von Auth/RLS, nicht dieses Speichers.
12. **Wahrheitsgemäße Statusmeldungen (Nachtrag 18.12.).** „Entwurf gelöscht“ und „gespeichert“ werden nur gemeldet, wenn der Speicher es nach einem Rückleseversuch bestätigt: Ein fehlgeschlagenes oder wirkungsloses Löschen (`removeItem` wirft oder lässt den Eintrag bestehen) lässt den Entwurf sichtbar, zeigt den Hinweis „konnte nicht gelöscht werden … bleibt beim Neuladen erhalten“ und meldet nie Erfolg; ein still verworfener Schreibvorgang gilt als „Speichern nicht möglich“; die Übernahme eines Altbackups sagt nur „gespeichert“, wenn das Speichern gelang. Getestet in `planner-ui-core` und `planner-ui-browser`.
13. **Sichtbare Transparenz.** Banner „Gastmodus · Entwurf in diesem Browser“ nennt Ort, fehlende Cloud/Backup/Auto-Übernahme und letzten Speicherzeitpunkt und bietet „Entwurf zurücksetzen“.

## Bekannte Grenzen (Stand 18.12.2026)
- Mehrere Tabs desselben Browsers: letzter Schreibzugriff gewinnt, kein Live-Abgleich.
- Geräte-/Browserwechsel und das Löschen von Websitedaten verlieren den Entwurf (gewollt, kein Backup).
- Ein Cache-/Speicherbereinigen durch Safari bei längerer Nichtnutzung ist möglich; echte iPhone-/PWA-Prüfung steht aus (#213).
- Das echte Laden öffentlicher Clandaten per Tag benötigt weiterhin einen begrenzten serverseitigen Proxy; die Vorschau nutzt Fixtures.
