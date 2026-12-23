// Inhalte der In-App-Hilfe (reine Daten, ohne DOM). Ein Thema = eine Aufgabe oder Frage.
// Pflegeregeln (durch tests/cloud-help-content.test.cjs abgesichert):
//  • [[Beschriftung]] ist eine Beschriftung aus der App. Sie muss dort wortgleich existieren.
//  • REVIEWED_FOR nennt die App-Version, für die diese Hilfe geprüft wurde. Jeder Cloud-Release
//    muss die Hilfe ansehen, betroffene Themen anpassen und den Wert hochsetzen.
//  • `views` ordnet ein Thema einer Ansicht zu (Hilfe-Knopf in der Kopfzeile, „Passend zu dieser Seite“).
// Blöcke: {p} Absatz · {steps:[…]} Schritte · {list:[…]} Aufzählung · {note} Hinweis · {more:[Titel, Absätze…]} Details.

export const REVIEWED_FOR = "v1.75.0";

export const CATEGORIES = Object.freeze([
  { id: "start", title: "Erste Schritte", sub: "Anmelden, Clan verbinden, Rollen" },
  { id: "plan", title: "CWL planen", sub: "Mitglieder, Regeln und Aufstellung" },
  { id: "war", title: "Während der CWL", sub: "Vorbereitung, Kriegstag, Saison" },
  { id: "summary", title: "Einsätze", sub: "Verteilung, Fairness, 8 Sterne" },
  { id: "stats", title: "Statistik und Form", sub: "Werte, Vergleiche, Ranked" },
  { id: "clan", title: "Gemeinsam planen", sub: "Zugänge, Freigaben, Hinweise" },
  { id: "management", title: "Clanverwaltung", sub: "Ränge und Fehlangriffe prüfen" },
  { id: "goldpass", title: "Goldpass und Grind", sub: "Verlosungen" },
  { id: "data", title: "Daten sichern", sub: "Backup, Import, Archiv" },
  { id: "app", title: "App und Darstellung", sub: "Installieren, Design, Updates" },
  { id: "problems", title: "Probleme lösen", sub: "Wenn etwas nicht klappt" },
]);

// Wer eine Funktion nutzen kann (als Kennzeichen am Thema).
export const AUDIENCE = Object.freeze({
  cloud: "Mit Anmeldung",
  lead: "Clanführer und Vize",
  owner: "Nur Clanführer",
  guest: "Ohne Anmeldung",
});

export const TOPICS = Object.freeze([
  // ---------------------------------------------------------------- Erste Schritte
  { id: "overview", cat: "start", title: "Was kann der CWL-Planer?", views: ["plan", "more"],
    summary: "Er verteilt eure Spieler fair auf bis zu sieben CWL-Kriegstage und wertet eure Kriege aus.",
    blocks: [
      { p: "Du legst fest, wer mitspielt, wer fest gesetzt ist und wer an einzelnen Tagen fehlt. Der Planer berechnet daraus für jeden Kriegstag eine Aufstellung." },
      { p: "Mit Konto und verbundenem Clan kommen Mitglieder, Kriege und Ergebnisse aus Clash of Clans. Ohne Konto planst du auf diesem Gerät." },
      { note: "Der Planer ändert nichts im Spiel. Aufstellungen, Ränge und Einladungen setzt ihr in Clash selbst um." },
    ],
    keywords: ["anfang", "einstieg", "überblick", "wozu"] },
  { id: "first-plan", cat: "start", title: "In vier Schritten zum ersten Plan", views: ["plan", "members"],
    summary: "Mitglieder prüfen, Besonderheiten setzen, Plan ansehen, in Clash aufstellen.",
    blocks: [
      { steps: [
        "Unter [[Mitglieder]] prüfen, wer auf [[Dabei]] steht. Im verbundenen Clan kommen die Spieler aus Clash, sonst trägst du sie selbst ein.",
        "Feste Spieler auf [[Fix]] setzen. Für einzelne Tage „MUSS“ oder „RAUS“ wählen.",
        "Unter [[Plan]] die Aufstellung je Kriegstag ansehen.",
        "Die Aufstellung in Clash übernehmen. Während der Vorbereitung nennt der Planer nötige Wechsel.",
      ] },
    ],
    keywords: ["anleitung", "start", "neu", "plan erstellen"], related: ["member-rules", "read-plan"] },
  { id: "guest-or-account", cat: "start", title: "Ohne Konto oder mit Konto?", views: ["account", "more"],
    summary: "Ohne Konto bleibt alles auf diesem Gerät. Mit Konto plant ihr gemeinsam mit Daten aus Clash.",
    blocks: [
      { p: "Ohne Anmeldung kannst du:" },
      { list: ["Mitglieder von Hand oder per Datei eintragen und CWL-Aufstellungen planen.", "Mehrere lokale Clanprofile führen und als Datei sichern."] },
      { p: "Zusätzlich mit Anmeldung und verbundenem Clan:" },
      { list: ["Mitglieder, CWL-Kriege und Clankriege aus Clash.", "[[Statistik]], Spielerform und Ranked.", "Gemeinsames Planen mit Vizes und Beobachtern, Benachrichtigungen und Archiv."] },
      { note: "Beim Anmelden werden deine lokalen Profile nicht automatisch hochgeladen. Nach der Anmeldung gilt nur der gemeinsame Stand in der Cloud." },
    ],
    keywords: ["gast", "gastmodus", "lokal", "account", "registrieren", "unterschied"], related: ["connect-clan", "roles"] },
  { id: "connect-clan", cat: "start", title: "Anmelden und Clan verbinden", views: ["account"], go: "account",
    summary: "Konto anlegen, dann den eigenen Clan hinzufügen oder per Einladung beitreten.",
    blocks: [
      { steps: [
        "[[Clan & Konto]] öffnen (unter [[Mehr]], im Zahnrad oder über das Konto-Symbol).",
        "Anmelden oder [[Registrieren]] und die E-Mail bestätigen.",
        "Eigener Clan: [[Eigenen oder weiteren Clan hinzufügen]].",
        "Fremder Planer: Einladungslink öffnen oder [[Einladungscode eingeben]] und deinen Ingame-Namen angeben.",
      ] },
      { p: "Über [[Meine Clans]] wechselst du zwischen verbundenen Clans. Beim Wechsel erscheint der neue Clan erst, wenn sein Profil geladen ist." },
    ],
    keywords: ["anmeldung", "login", "konto", "clan tag", "beitreten", "code", "einladung"], related: ["roles", "password", "invites"] },
  { id: "password", cat: "start", title: "Passwort vergessen", views: ["account"],
    summary: "Bei der Anmeldung einen Link zum Zurücksetzen anfordern.",
    blocks: [
      { steps: ["[[Clan & Konto]] öffnen und [[Passwort vergessen?]] wählen.", "E-Mail-Adresse eingeben und den Link aus der E-Mail öffnen.", "Neues Passwort vergeben."] },
      { p: "Deine Clanrechte und CWL-Daten bleiben erhalten." },
    ],
    keywords: ["login", "kennwort", "zurücksetzen", "e-mail"] },
  { id: "roles", cat: "start", title: "Rollen: Clanführer, Vize, Beobachter", views: ["account", "members"], who: "cloud",
    summary: "Die Rolle im Planer bestimmt, was du ändern darfst. Sie ist kein Rang in Clash.",
    blocks: [
      { list: [
        "Besitzer (Clanführer): alles, inklusive Zugänge, Planfreigabe, Clanverwaltung, Verlosungen und vollständiges Backup.",
        "Vize: plant mit. Ist der Plan freigegeben, reicht er Änderungen als Vorschlag ein. Kann ClashPerk-Dateien importieren.",
        "Beobachter: liest mit, ändert nichts.",
      ] },
      { p: "Deine Rolle steht unter [[Clan & Konto]] beim gewählten Clan." },
    ],
    keywords: ["rechte", "owner", "editor", "viewer", "lesemodus", "berechtigung"], related: ["invites", "approval"] },

  // ---------------------------------------------------------------- CWL planen
  { id: "member-list", cat: "plan", title: "Mitglieder pflegen", views: ["members"], go: "members",
    summary: "Die Mitgliederliste entscheidet, wer eingeplant werden kann.",
    blocks: [
      { list: [
        "[[Dabei]]: Der Spieler wird eingeplant. Ohne Haken steht er auf Pause und bleibt in der Liste.",
        "[[Fix]]: Er ist für jeden verfügbaren Tag gesetzt.",
        "Suchen und filtern nach Name oder Spieler-Tag, Status und Sortierung.",
        "[[Mehrfachauswahl]] ändert mehrere Spieler auf einmal.",
      ] },
      { p: "Die Mitgliederliste ist die einzige Stelle für Dabei, Fix, Tagesregeln und Einsatzziele." },
    ],
    keywords: ["kader", "teilnahme", "pause", "spieler", "bearbeiten", "sortieren"], related: ["member-rules", "add-members"] },
  { id: "member-rules", cat: "plan", title: "Tagesregeln: AUTO, MUSS, RAUS", views: ["members", "plan"],
    summary: "Lege pro Kriegstag fest, ob ein Spieler spielen muss, fehlt oder der Planer entscheidet.",
    blocks: [
      { steps: ["Beim Spieler die Details öffnen.", "Bei T1 bis T7 antippen. Jedes Antippen wechselt: AUTO → MUSS → RAUS."] },
      { list: ["AUTO: Der Planer entscheidet.", "MUSS: Der Spieler wird an diesem Tag aufgestellt.", "RAUS: Er spielt an diesem Tag nicht. Bei automatischer Rotation gleicht der Planer das möglichst an anderen Tagen aus."] },
      { p: "Gespielte und gesperrte Tage bleiben unverändert. Widersprechen sich Vorgaben, zeigt der Plan einen Konflikt." },
    ],
    keywords: ["muss", "raus", "auto", "tag", "fehlt", "urlaub", "erst ab", "raus ab"], related: ["rotation", "conflict-plan"] },
  { id: "rotation", cat: "plan", title: "Rotation und Einsatzziel", views: ["members", "summary"],
    summary: "Bestimme, wer bei freien Plätzen eher mehr oder weniger Einsätze bekommt.",
    blocks: [
      { list: [
        "[[Ausgewogen]]: Freie Einsätze werden möglichst gleich verteilt.",
        "[[Bevorzugt berücksichtigen]] / [[Seltener berücksichtigen]]: entscheidet bei ähnlichen Chancen, wer eher einen Tag mehr spielt.",
        "[[Einsatzziel]]: eine genaue Zahl an Tagen. Sie hat Vorrang vor der Rotation.",
      ] },
      { p: "Ein Einsatzziel geht höchstens bis einen Tag weniger als die CWL lang ist. Wer immer spielen soll, wird [[Fix]]." },
    ],
    keywords: ["fair", "priorität", "bevorzugt", "seltener", "ziel", "anzahl einsätze"] },
  { id: "add-members", cat: "plan", title: "Mitglieder hinzufügen oder abgleichen", views: ["members"], go: "members",
    summary: "Verbundene Clans gleichen sich mit Clash ab. Ohne Konto trägst du Spieler ein oder importierst eine Liste.",
    blocks: [
      { p: "Mit verbundenem Clan:" },
      { list: [
        "Neue Spieler und Rathausstufen werden übernommen, solange die App geöffnet ist. Mit [[Mitglieder aktualisieren]] prüfst du sofort.",
        "Name und Rathaus kommen aus Clash und sind deshalb schreibgeschützt. Notizen, Fix und Rotation änderst du selbst.",
        "Sind ausgetretene Spieler noch eingeplant, prüfst du die Änderung vor dem Übernehmen.",
      ] },
      { p: "Ohne Anmeldung: [[Mitgliederliste importieren]] (CSV-Datei) oder [[Mitglieder manuell hinzufügen]]." },
      { more: ["Wenn der Abgleich ausfällt", "Bekannte Spieler und Pläne bleiben erhalten. Die [[Manuelle Notfallbearbeitung]] gibt es nur nach ausdrücklicher Aktivierung."] },
    ],
    keywords: ["import", "csv", "vorlage", "sync", "abgleich", "rathaus", "neue spieler"], related: ["roster-failed"] },
  { id: "read-plan", cat: "plan", title: "Den CWL-Plan lesen", views: ["plan"], go: "plan",
    summary: "Jeder Kriegstag zeigt die Aufstellung. Über das Info-Zeichen erfährst du, warum.",
    blocks: [
      { list: [
        "Tag wählen oder mit [[Alle Tage]] alle anzeigen.",
        "Das ⓘ am Tag öffnet [[Auswahl erklärt]]: warum jeder Spieler drin oder draußen ist.",
        "[[Gesamtplan kopieren]] erstellt einen Text für den Clanchat.",
      ] },
      { p: "Nach Kriegsende übernimmt die App im verbundenen Clan die tatsächliche Aufstellung. [[Manuell als gespielt bestätigen]] ist nur der Ersatz, falls das nicht klappt." },
    ],
    keywords: ["aufstellung", "kriegstag", "warum", "kopieren", "chat", "discord"], related: ["what-if", "correct-day"] },
  { id: "what-if", cat: "plan", title: "„Was wäre, wenn?“ ausprobieren", views: ["plan"],
    summary: "Teste eine Tagesregel, ohne etwas zu speichern.",
    blocks: [
      { steps: ["Unter [[Plan]] beim Tag das ⓘ öffnen.", "[[Was wäre, wenn]] aufklappen.", "Spieler und AUTO, MUSS oder RAUS wählen."] },
      { p: "Du siehst Wechsel, Gesamteinsätze und Konflikte für alle Tage. Gespeichert wird nichts. Echte Änderungen machst du unter [[Mitglieder]]." },
    ],
    keywords: ["simulation", "vorschau", "testen", "durchrechnen"] },
  { id: "rules-settings", cat: "plan", title: "Kriegsgröße und Anzahl der Tage", views: ["rules"], go: "rules",
    summary: "Im verbundenen Clan kommen beide aus Clash. Sonst wählst du sie selbst.",
    blocks: [
      { list: [
        "Verbundener Clan: Größe (z. B. 15 oder 30) und Zahl der Kriege übernimmt die App aus der Liga. Acht Clans spielen sieben Kriege, sechs Clans fünf.",
        "Ohne Cloud-Verbindung: Unter [[CWL-Regeln & Grunddaten]] wählbar, auch eigene Formate bis 50 Spieler.",
        "Sobald eine CWL läuft, sind die Grunddaten gesperrt.",
      ] },
      { p: "Solange Clash keine verlässlichen Daten liefert, bleibt der bisherige Plan erhalten." },
    ],
    keywords: ["15", "30", "größe", "tage", "kriege", "sechs clans", "grunddaten"] },
  { id: "smart-planner", cat: "plan", title: "Intelligenter CWL-Planer (Beta)", views: ["plan", "members"], who: "cloud",
    summary: "Ergänzt die faire Planung um Leistung und Gegner. Noch Beta.",
    blocks: [
      { p: "In verbundenen Clans erscheinen vor der CWL Kaderempfehlungen bei [[Mitglieder]] und während der Liga die Strategie bei [[Plan]]." },
      { list: ["Modi: [[Leistung]], [[Ausgewogen]] oder [[Förderung]].", "Deine Vorgaben (Dabei, Fix, MUSS, RAUS, Einsatzziele) gelten weiter.", "Mit aktivierter Automatik rechnet der Server auch bei geschlossener App. Gestartete Kriege verwenden die tatsächliche Aufstellung."] },
      { note: "Empfehlungen sind unverbindlich und noch nicht in einer echten Liga erprobt. Fehlen Daten, bleibt der normale Plan." },
      { more: ["Berechnungsdetails und Aktualisieren",
        "[[Berechnungsdetails prüfen]] zeigt „Warum diese Aufstellung?“ je Kriegstag, inklusive früherer Veröffentlichung und dem in Clash erfassten Team. Die Angaben gelten für den Zeitpunkt der Berechnung.",
        "[[Planstand prüfen]] liest das gespeicherte Ergebnis. [[Neu berechnen]] fordert eine neue Berechnung an; der bisherige gültige Plan bleibt solange sichtbar. Die Wartezeit ist eine Schätzung.",
        "Kurz vor Kampfbeginn tauscht der Planer bei einer geänderten Tagesregel möglichst wenige Spieler aus. Neue Angriffe allein lösen keinen Wechsel aus." ] },
    ],
    keywords: ["strategie", "automatik", "leistungsmodus", "förderung", "kader", "gegner", "beta"] },
  { id: "profiles", cat: "plan", title: "Clanprofile anlegen, umbenennen, löschen", views: ["profiles"], who: "guest", go: "profiles",
    summary: "Ohne Cloud-Clan kannst du mehrere Planungen nebeneinander führen.",
    blocks: [
      { p: "Unter [[Mehr]] → [[Clanprofile]]:" },
      { list: [
        "[[Neues Profil]] legt eine leere Planung an.",
        "[[Profil duplizieren]] kopiert die aktuelle Planung vollständig.",
        "[[Umbenennen]] ändert den Namen.",
        "[[Profil löschen]] entfernt das Profil von diesem Gerät. Sichere es vorher als Datei.",
      ] },
    ],
    keywords: ["profil", "profile", "duplizieren", "kopie", "löschen", "neu anlegen"], related: ["backup-local"] },
  { id: "new-season", cat: "plan", title: "Neue CWL starten", views: ["plan", "archive"],
    summary: "Im verbundenen Clan passiert das automatisch, lokal löst du es selbst aus.",
    blocks: [
      { list: [
        "Verbundener Clan: Meldet Clash die neue Liga, legt die App beim Clanführer den alten Stand im [[CWL-Archiv]] ab und öffnet den neuen Plan. Dafür braucht es eine Verbindung; bis zur Sicherung bleibt der alte Stand geschützt.",
        "Lokal: unter [[Plan]] [[Planung zurücksetzen]] wählen; nach gespielten Tagen heißt der Knopf [[Neue CWL starten]].",
        "Dabei wird die begonnene CWL archiviert. Mitglieder bleiben, gespielte Tage und Tagesregeln beginnen neu.",
      ] },
    ],
    keywords: ["neustart", "zurücksetzen", "saison", "monat"] },
  { id: "correct-day", cat: "plan", title: "Gespielten Tag korrigieren", views: ["plan"], who: "lead",
    summary: "Haben andere gespielt als geplant, korrigierst du die gespeicherte Aufstellung.",
    blocks: [
      { p: "Die berechtigte Clanführung kann die gespeicherte Aufstellung eines gespielten Tages anpassen. Bestätigte Tage bleiben geschützt; die kommenden Tage werden neu berechnet." },
    ],
    keywords: ["falsch", "korrektur", "eingesetzte spieler", "gespielt"] },

  // ---------------------------------------------------------------- Während der CWL
  { id: "war-day", cat: "war", title: "Vorbereitung und Kriegstag", views: ["plan"], who: "cloud", go: "plan",
    summary: "Erst abgleichen, dann offene Angriffe im Blick behalten.",
    blocks: [
      { list: [
        "Die Knöpfe [[Vorbereitung]] und [[Aktueller Krieg]] springen zum passenden Tag.",
        "Vorbereitung: Die Ansicht „Aufstellung“ vergleicht mit Clash und markiert Wechsel rot. „In Clash“ zeigt die echte Aufstellung, „Gegner“ das gegnerische Team.",
        "Laufender Krieg: offene Angriffe zuerst. Nach Kriegsende die Ergebnisse.",
      ] },
      { note: "Ändern musst du die Aufstellung in Clash selbst. Gespeicherte oder unvollständige Daten sind gekennzeichnet." },
    ],
    keywords: ["wechsel", "rein", "raus", "abgleich", "gegner", "angriffe offen"], related: ["last-hour", "missed-attack"] },
  { id: "last-hour", cat: "war", title: "Erinnerung in der letzten Stunde", views: ["plan"], who: "cloud",
    summary: "Der Plan zeigt, wer laut letztem Abruf noch nicht angegriffen hat.",
    blocks: [
      { list: [
        "Erscheint in den letzten 60 Minuten, wenn Datenstand und Kriegsende sicher bekannt sind.",
        "„Noch nicht angegriffen“ heißt: laut letztem Abruf. Ist der Stand veraltet, gibt es nur einen Prüfhinweis.",
        "[[Im Spiel erinnert]] merkt sich das nur auf diesem Gerät. Es markiert keinen Angriff.",
        "Bei geschlossener App gibt es keine Push-Nachricht.",
      ] },
    ],
    keywords: ["erinnern", "vergessen", "offen", "kriegsende", "benachrichtigung"] },
  { id: "missed-attack", cat: "war", title: "Ein Angriff wurde verpasst", views: ["plan", "management"], who: "cloud",
    summary: "Der Planer schlägt eine Prüfung vor. Er ändert nichts von allein.",
    blocks: [
      { p: "Ist ein CWL-Krieg mit vollständigen Daten beendet und ein Angriff fehlt wirklich, zeigt der Plan eine Prüfempfehlung. Sie nennt spätere noch änderbare Tage, Fix- und MUSS-Regeln und feste Einsatzziele." },
      { p: "Der Clanführer kann den Fall als [[Entschuldigt]], [[Später prüfen]] oder [[Pause prüfen]] festhalten. Die Einträge sind für den Clan sichtbar und lassen sich nicht löschen." },
      { more: ["Eine Tagespause übernehmen",
        "Nach „Pause prüfen“ erscheint für einen Tag in der Vorbereitung (mindestens 30 Minuten vor Kampfbeginn) gegebenenfalls [[Pause im Plan übernehmen]].",
        "Vor der Bestätigung prüft der Planer Einsatzziele, Regeln, volle Aufstellungen und das 8-Sterne-Ziel und zeigt die Änderungen. Nur ohne neue Konflikte wird für diesen Tag RAUS gesetzt. In Clash stellst du selbst um." ] },
    ],
    keywords: ["fehlangriff", "nicht angegriffen", "pause", "entschuldigen", "miss"] },
  { id: "season", cat: "war", title: "CWL-Saison: Gruppe, Runden, Clan", views: ["plan", "season"], who: "cloud",
    summary: "Tabelle, Runden und Spielerleistungen der laufenden Liga.",
    blocks: [
      { steps: ["Unter [[Plan]] [[Saison ansehen]] wählen.", "Zwischen Gruppe, Runden und Clan wechseln."] },
      { list: [
        "Nach der CWL zeigt [[Plan]] die Saisonergebnisse. Fehlt das letzte bestätigte Ergebnis, bleibt der Abschluss offen.",
        "Läuft ein normaler Clankrieg, steht er oben; die letzte CWL bleibt darunter aufklappbar.",
      ] },
    ],
    keywords: ["tabelle", "platzierung", "gruppenphase", "runde", "clankrieg", "rückblick"] },
  { id: "clan-war", cat: "war", title: "Normaler Clankrieg", views: ["plan"], who: "cloud",
    summary: "Sterne, Zerstörung und die Angriffe beider Seiten.",
    blocks: [
      { list: [
        "Unter „Unser Team“ und „Gegner“ erscheinen 1. und 2. Angriff, sobald Clash sie meldet.",
        "Ein fehlender Eintrag ist noch kein verpasster Angriff.",
        "„Top-Angriff“ ist die beste belegte Leistung nach Sternen und Schaden, nicht die Clash-Auszeichnung.",
      ] },
    ],
    keywords: ["cw", "kriegsstand", "sterne", "zerstörung", "heroisch"] },

  // ---------------------------------------------------------------- Einsätze
  { id: "deployments", cat: "summary", title: "Einsatzverteilung lesen", views: ["summary"], go: "summary",
    summary: "Wie oft hat jeder gespielt, wie oft ist er noch eingeplant?",
    blocks: [
      { p: "Verbundener Clan:" },
      { list: [
        "Ausgeführt: ein in Clash belegter Angriff dieser CWL, auch bei laufendem Krieg.",
        "Offen: geplant oder in Clash fest, ohne belegten Angriff. Ein beendeter Tag ohne Beleg ist „ungeklärt“, nicht verpasst.",
        "Gesamt: dokumentierte und geplante Einsätze zusammen.",
      ] },
      { p: "Ohne Anmeldung zählen Gespielt und Geplant die von Hand bestätigten Kriegstage." },
      { p: "Ist eine CWL bestätigt beendet oder gerade keine angesetzt, zeigt [[Einsätze]] keine alten Balken als aktuell. [[Letzte CWL im Archiv ansehen]] führt zum letzten Stand." },
      { p: "„6 von 7 Tagen verfügbar“ bedeutet: An sechs Tagen gilt kein RAUS. Das ist kein Einsatzziel. Tippe auf einen Spieler, um die einzelnen Tage mit Sternen zu sehen." },
    ],
    keywords: ["ausgeführt", "offen", "gespielt", "geplant", "gesamt", "balken"], related: ["fairness", "eight-stars", "filters"] },
  { id: "fairness", cat: "summary", title: "Fairness-Anzeige", views: ["summary"],
    summary: "Vergleicht die Einsätze der rotierenden Spieler.",
    blocks: [
      { p: "Die Spanne ist der Unterschied zwischen den meisten und den wenigsten Einsätzen unter den Rotationsspielern: bis 1 „sehr fair“, 2 „okay“, darüber „ungleich“." },
      { p: "Fixspieler und unterschiedliche Verfügbarkeit beeinflussen die Verteilung. Die Anzeige ist eine Orientierung, keine Garantie." },
    ],
    keywords: ["sehr fair", "okay", "ungleich", "konflikt", "spanne", "gerecht"] },
  { id: "eight-stars", cat: "summary", title: "Das 8-Sterne-Ziel", views: ["summary"], who: "cloud",
    summary: "Acht CWL-Sterne eines Spielers, zusammengezählt.",
    blocks: [
      { p: "Gezählt werden die bestätigten Sterne dieser CWL zusammen, nicht der Durchschnitt. Bei unvollständigen Daten bleibt der Stand unklar: Ein unbekannter Angriff zählt nicht als 0 Sterne." },
    ],
    keywords: ["medaillen", "bonus", "8 sterne", "liga medaillen"] },
  { id: "filters", cat: "summary", title: "Einsätze suchen, filtern, sortieren", views: ["summary"], who: "cloud",
    summary: "Finde Spieler mit offenem Ziel oder offenen Sternen.",
    blocks: [
      { list: [
        "Mit [[Filter]] wählst du [[Rotierende Spieler]], [[Ziel offen]], [[Ziel erreicht]], [[8 Sterne offen]] oder [[8 Sterne erreicht]].",
        "Jeder Filter erscheint als Chip; mit × entfernst du ihn.",
        "Filter lassen sich kombinieren; eine andere Wahl in derselben Gruppe ersetzt die vorige.",
        "[[Ziel offen]]: Es fehlen noch bestätigte Angriffe, z. B. 3/4 oder 1/5. Nur echte Angriffe zählen.",
        "„Im Plan: 3/4 Einsätze“ sind die derzeit vorgesehenen Einsätze, „Ziel: 3/4 Einsätze“ ist ein von dir festgelegtes Einsatzziel.",
        "Bei unvollständigen Clash-Daten bleibt der Status ungeklärt.",
      ] },
    ],
    keywords: ["suche", "sortieren", "chip", "3 sterne quote"] },

  // ---------------------------------------------------------------- Statistik
  { id: "stats-tabs", cat: "stats", title: "Die Statistik-Reiter", views: ["stats"], who: "cloud", go: "stats",
    summary: "Überblick, Kriege, Form, Vergleiche, Verlauf und Ranked.",
    blocks: [
      { list: [
        "[[Überblick]]: Clankrieg und CWL auf einen Blick, Spieler im Fokus und Datenstand.",
        "[[CW & CWL]]: Kennzahlen je Spieler; Zeitraum, Rathaus und Gegner wählbar.",
        "[[Spielerform]]: Formwert und Formrang.",
        "[[Vergleiche]]: zwei Spieler, frühere Rathausstufen oder zwei gleich lange Zeiträume.",
        "[[Verlauf & Kriegsarchiv]]: Entwicklung sowie jeder Krieg mit Aufstellung und Angriffen.",
        "[[Ranked]]: Turniere der Ranked-Liga.",
      ] },
      { p: "Ein Name öffnet das Spielerprofil; mit ✕ kommst du zurück. Die Statistik ändert keine Aufstellung." },
    ],
    keywords: ["kennzahlen", "dreierquote", "sterne", "angriffe", "profil", "archiv"], related: ["form", "evidence", "compare"] },
  { id: "form", cat: "stats", title: "Formwert, Formrang, Zuverlässigkeit", views: ["stats", "members"], who: "cloud",
    summary: "Form = 65 % Angriffsleistung + 35 % Zuverlässigkeit.",
    blocks: [
      { list: [
        "Leistung: Angriffe gegen dasselbe Rathaus wie dein eigenes zum Zeitpunkt des Angriffs.",
        "Zuverlässigkeit: belegte ausgeführte und verpasste Pflichtangriffe, unabhängig vom Rathaus.",
        "Ohne belegte Zuverlässigkeit erscheint nur ein Leistungswert mit „≈“ und [[Nur Leistung]].",
        "Formrang in der [[Spielerform]] ab 6 (30 Tage), 12 (90 Tage) oder 20 (180 Tage) gleichwertigen Angriffen.",
      ] },
      { p: "Ø Sterne: durchschnittlich erreichte Sterne pro Angriff. „≈“ heißt vorläufig, ein Strich heißt: keine vergleichbaren Daten." },
      { more: ["Wie kurze Serien bewertet werden", "Die Wilson-Untergrenze wertet wenige Angriffe vorsichtig. Ein Rathaus-Upgrade allein macht einen Wert nicht vorläufig."] },
    ],
    keywords: ["form", "rang", "65", "35", "3 sterne", "quote", "vorläufig", "strich", "rathaus"] },
  { id: "member-form", cat: "stats", title: "Form in der Mitgliederliste", views: ["members"], who: "cloud",
    summary: "CW-Form, CWL-Form oder Kombi-Form neben jedem Namen.",
    blocks: [
      { list: [
        "[[CW-Form]]: Clankriege der letzten 30 Tage.",
        "[[CWL-Form]]: die letzte dokumentierte Liga; sie gilt, bis die nächste abgeschlossen ist.",
        "[[Kombi-Form]]: CW der letzten 30 Tage, letzte CWL und abgeschlossene Tage der laufenden CWL.",
      ] },
      { p: "Die Auswahl ist nur deine Ansicht und ändert die Planung nicht. Angriffe desselben Spielers aus weiteren Clans, die du lesen darfst, zählen mit; die Quelle steht an der Karte." },
    ],
    keywords: ["leistungsanzeige", "sortieren leistung", "basis rh"] },
  { id: "compare", cat: "stats", title: "Spieler und Zeiträume vergleichen", views: ["stats"], who: "cloud",
    summary: "Nur gleichartige Daten werden gegenübergestellt.",
    blocks: [
      { list: [
        "Spieler gegen Spieler, frühere Rathausstufen oder zwei gleich lange Zeiträume.",
        "Ranked-Duelle brauchen dieselbe Liga, denselben Modus, denselben Turnierstart und belegte Limits.",
        "Im Verlauf zeigen gestrichelte Linien Abstände zwischen Messungen.",
      ] },
    ],
    keywords: ["duell", "gegenüberstellung", "entwicklung", "trend"] },
  { id: "ranked", cat: "stats", title: "Ranked-Liga", views: ["stats:ranked", "stats"], who: "cloud",
    summary: "Wochenvergleich eurer Spieler je Liga.",
    blocks: [
      { list: [
        "Überblick zählt bestätigte aktuelle Teilnehmer. Mit den Pfeilen wechselst du zwischen aktueller und abgeschlossener Woche.",
        "Die Zahl vor dem Namen ist der Clanrang in deiner Auswahl. Der Name öffnet das Profil, die Werte führen zu Turnierplatz, Kampflog und Ligaverlauf.",
        "Bei Verteidigungen sind niedrigere Werte besser.",
        "„Bester Spieler“: bestes belegtes Endergebnis der höchsten nachweisbaren Liga der angegebenen abgeschlossenen Woche.",
      ] },
      { p: "Ranked wird im Hintergrund abgeglichen. Bei historischen Importen kann das Kampflog fehlen." },
    ],
    keywords: ["turnier", "liga", "verteidigung", "bester spieler", "kampflog", "woche"] },
  { id: "evidence", cat: "stats", title: "Fehlende und unbekannte Daten", views: ["stats", "summary"], who: "cloud",
    summary: "Unbekannt ist nie dasselbe wie 0 oder verpasst.",
    blocks: [
      { list: [
        "Ein „–“ heißt: nicht belegt. Eine 0 heißt: belegt keine.",
        "Eine Aufstellung allein belegt keine verpassten Angriffe.",
        "Jede Kennzahl hat ihre eigene Stichprobe; Info-Zeichen nennen die Datenbasis.",
        "Importierte und von Clash erfasste Angriffe bleiben nach Herkunft unterscheidbar und zählen nur einmal.",
        "Bei widersprüchlichen Ergebnissen bleibt die Bilanz offen. Bestätigte Endsterne entscheiden, bei Gleichstand die Zerstörung.",
      ] },
    ],
    keywords: ["strich", "null", "lücke", "datenabdeckung", "doppelt", "≥", "mindestwert"] },

  // ---------------------------------------------------------------- Gemeinsam planen
  { id: "invites", cat: "clan", title: "Vizes und Beobachter einladen", views: ["account"], who: "lead", go: "account",
    summary: "Einen Link erstellen und teilen.",
    blocks: [
      { steps: [
        "[[Clan & Konto]] öffnen und zu [[Zugriff teilen]] gehen.",
        "Art wählen: Gruppenlink für mehrere oder einmaliger Link (7 Tage).",
        "Gültigkeit (Gruppenlink: [[Bis zum Widerruf]], 7 Tage, 24 Stunden) und Rolle wählen.",
        "[[Einladungslink erstellen]] und teilen.",
      ] },
      { p: "Wer den Link öffnet, sieht Planer und Rolle und wählt [[Beitreten]]. Ohne Konto registriert er sich zuerst; die Einladung bleibt dabei erhalten." },
      { p: "Der Clanführer verwaltet alle Zugänge. Vizes bearbeiten ihre eigenen Links und können Beobachter entfernen oder sperren." },
    ],
    keywords: ["einladen", "link", "code", "zugang", "sperren", "entfernen", "mitplanen"] },
  { id: "leave", cat: "clan", title: "Abmelden, Planer verlassen oder löschen", views: ["account"], who: "cloud", go: "account",
    summary: "Abmelden ändert nichts an den Daten. Verlassen und Löschen schon.",
    blocks: [
      { list: [
        "[[Abmelden]]: über das Konto-Symbol oben. Gemeinsame Daten und dein Zugang bleiben erhalten.",
        "[[Planer verlassen]] (Vize und Beobachter): unter [[Clan & Konto]] → [[Erweiterte Zugriffsverwaltung]]. Danach brauchst du eine neue Einladung.",
        "[[Gemeinsamen Planer endgültig löschen]] (nur Clanführer): an derselben Stelle.",
      ] },
      { note: "Beim Löschen gehen alle gemeinsamen Planungsdaten und Zugänge verloren. Sichere vorher ein Backup." },
    ],
    keywords: ["abmelden", "ausloggen", "clan verlassen", "austreten", "entfernen", "planer löschen", "konto"], related: ["backup-cloud", "invites"] },
  { id: "approval", cat: "clan", title: "Planfreigabe und Vorschläge", views: ["members", "account"], who: "lead", go: "members",
    summary: "Der Clanführer gibt den Plan frei; danach schlagen Vizes Änderungen vor.",
    blocks: [
      { list: [
        "Planfreigabe und Vorschläge verwaltest du ausschließlich bei [[Mitglieder]] unter [[Planfreigabe ansehen]].",
        "Vizes wählen [[Vorschlag einreichen]]. Beim Übernehmen bleiben unabhängige neuere Änderungen erhalten.",
        "Hat sich dieselbe Einstellung oder die Kriegsphase geändert, den Vorschlag neu prüfen.",
        "Freigaben gelten je Saison. Nach dem belegten Ende der CWL sind keine neuen möglich; ein alter Tab muss dann neu laden.",
      ] },
    ],
    keywords: ["freigeben", "gesperrt", "vorschlag", "vize", "änderung"] },
  { id: "sync-conflict", cat: "clan", title: "Gleichzeitig planen", views: ["account", "plan"], who: "cloud",
    summary: "Änderungen erscheinen auf allen Geräten; deine offene Arbeit wird nicht überschrieben.",
    blocks: [
      { list: [
        "Änderungen anderer werden nach Möglichkeit automatisch übernommen, mit Hinweis.",
        "Bei einem echten Konflikt musst du den Cloud-Stand neu laden.",
        "[[Gemeinsamen Stand prüfen]] lädt neue gespeicherte Planänderungen.",
        "Der [[Änderungsverlauf]] zeigt Planänderungen und Freigaben zuerst.",
      ] },
    ],
    keywords: ["konflikt", "überschrieben", "neu laden", "verlauf", "speichern"] },
  { id: "notifications", cat: "clan", title: "Benachrichtigungen", views: ["plan", "members"], who: "cloud",
    summary: "Die Glocke zeigt Änderungen anderer und offene Freigaben.",
    blocks: [
      { list: [
        "[[Handlungsbedarf]] filtert auf offene Freigabeaufgaben.",
        "„Gelesen“ gilt nur auf diesem Gerät, je Clan und Konto.",
        "Weitere Aktivitäten stehen im Änderungslog.",
      ] },
    ],
    keywords: ["glocke", "meldung", "gelesen"] },

  // ---------------------------------------------------------------- Clanverwaltung
  { id: "management", cat: "management", title: "Clanverwaltung: Überblick", views: ["management"], who: "owner", go: "management",
    summary: "Belegte Hinweise zu Rängen und Fehlangriffen. Du entscheidest und änderst in Clash.",
    blocks: [
      { list: [
        "Du findest sie unter [[Mehr]] → [[Clanverwaltung]].",
        "[[Handlungsbedarf]] mit Übersicht, Ränge, Clankriege und CWL.",
        "Die Übersicht zählt jede Person einmal; offene Fälle zählen jede Rangprüfung und jeden Krieg mit Fehlangriff.",
        "„Mindestens“ heißt: Eine Quelle fehlt, die Zahl ist eine Untergrenze.",
        "[[Mitgliedsmerkmale]] für Discord und Mehrfachaccounts, [[Regeln]] für eure Kriterien.",
      ] },
      { note: "Nichts wird automatisch befördert, degradiert oder gekickt. Clash liefert keine verlässliche letzte Onlinezeit; deshalb gibt es keinen Kick wegen Offlinezeit." },
    ],
    keywords: ["rang", "befördern", "degradieren", "kicken", "ältester", "discord"], related: ["promotion", "misses"] },
  { id: "promotion", cat: "management", title: "Wann wird eine Beförderung vorgeschlagen?", views: ["management"], who: "owner",
    summary: "Nur bei genügend belegter Clanzeit und Leistung oder, optional, Treue.",
    blocks: [
      { p: "Leistungsweg (Standardwerte, je Clan änderbar): mindestens 14 bestätigte Clantage und 10 belegte Angriffe mit 80 % Dreierquote im Zeitraum von 14 Tagen." },
      { p: "Treueweg (standardmäßig aus): 60 Clantage, 50 nachweislich hinzugekommene Spenden an 3 Tagen innerhalb von 30 Tagen. Zusätzlich muss in den letzten 14 Tagen ein Spendenzuwachs belegt sein." },
      { list: [
        "Beförderungen werden nur für den Rang Mitglied vorgeschlagen, nicht für Älteste, Vizes oder Clanführer.",
        "Wer zurückkehrt und früher einen höheren Rang hatte, bekommt statt eines Vorschlags den Hinweis „Früheren Rang prüfen“.",
        "Fehlende Daten zählen nicht als 0 Sterne.",
        "[[Als geprüft markieren]] hakt einen Vorschlag ab, bis neue Belege kommen. [[Vorschlag ausblenden]] unterdrückt ihn, bis du [[Wieder anzeigen]] wählst.",
      ] },
      { more: ["Wie die Clanzeit gemessen wird",
        "Clash liefert kein Eintrittsdatum. Zeit zählt nur zwischen zwei bestätigten Clanlisten mit höchstens drei Stunden Abstand, seit der Planer sie beobachtet.",
        "Austritt pausiert den Zähler, Rückkehr setzt ihn nicht zurück. Frühere Ränge werden nur nach beobachtetem Austritt gemerkt.",
        "Spendenzuwachs ist ein Aktivitätszeichen, aber kein Beweis für Anwesenheit oder Abwesenheit. Eine längere beobachtete Pause markiert die Treue nur zur Überprüfung." ] },
    ],
    keywords: ["kriterien", "clanzeit", "spenden", "treue", "80", "14 tage"] },
  { id: "misses", cat: "management", title: "Verpasste Angriffe prüfen", views: ["management"], who: "owner",
    summary: "Nur vollständig belegte Kriege der letzten 90 Tage zählen.",
    blocks: [
      { list: [
        "Clankriege: 2 Angriffe je Spieler. 0 von 2 oder Fehlangriffe in zwei aufeinanderfolgenden Kriegen können bei Ältesten „Degradierung prüfen“ auslösen.",
        "Bei Mitgliedern führt ein Krieg mit 0 von 2 zu „Verwarnung prüfen“, sonst erscheint „Fehlangriff prüfen“.",
        "CWL: 1 Angriff je Krieg. Zwei aufeinanderfolgende bestätigte Fehlangriffe eines Ältesten lösen „Degradierung prüfen“ aus. Importierte Kriege zählen dabei nicht.",
        "Du kannst Fälle quittieren, entschuldigen und mit [[Prüfung wieder öffnen]] zurückholen; der Verlauf bleibt sichtbar.",
      ] },
      { p: "Unvollständige und alte unbekannte Kriege bewertet die App nicht. Fällt ein Abruf aus, entsteht keine künstliche Null." },
    ],
    keywords: ["fehlangriff", "0/2", "entschuldigen", "degradierung", "nachweis"] },

  // ---------------------------------------------------------------- Goldpass
  { id: "goldpass-cwl", cat: "goldpass", title: "Goldpass-Verlosung zur CWL", views: ["goldpass"], who: "owner", go: "goldpass",
    summary: "Lose nach tatsächlichen Angriffen, Ziehung nur einmal.",
    blocks: [
      { list: [
        "Empfohlene Vorlage: 1 Los je ausgeführtem Angriff und 3 Zusatzlose je Dreier. Startlose gibt es einmal je Teilnehmer.",
        "Mindestleistung, Ausschluss bei bestätigten Fehlangriffen und eine Ausnahme dafür sind einstellbar.",
        "Gezählt wird nach Spieler-Tag und belegten Einsätzen, nicht nach dem Plan.",
      ] },
      { steps: ["Regeln speichern und den Veranstalter prüfen.", "Jederzeit eine unverbindliche Testziehung ansehen.", "Nach bestätigten Ergebnissen die offizielle Ziehung ausdrücklich bestätigen."] },
      { note: "Die offizielle Ziehung ist einmalig. Die App kauft und verschickt nichts." },
    ],
    keywords: ["lose", "gewinn", "ziehung", "raffle", "goldpass"] },
  { id: "grind", cat: "goldpass", title: "Grind-Verlosung", views: ["goldpass", "grind"], who: "owner", go: "grind",
    summary: "Lose für erreichte Ziele in einem Zeitraum. Es gelten die Regeln des jeweiligen Events.",
    blocks: [
      { list: [
        "Ziele sind Pflicht oder wählbar. Multiplayer, Ranked, Clanspiele, Raids und Spenden sind getrennt.",
        "Bonuslose sind optional und begrenzt. Die Gewichtung ist relativ, keine feste Gewinnchance.",
        "[[Live]] zeigt den Zwischenstand seit der letzten Erfassung; erst die bestätigte Wertung zählt für Lose.",
        "Teilnehmende melden Probleme privat über die öffentliche Eventseite; Discord bleibt möglich. Offene Nachweise werden vor der Ziehung geprüft.",
      ] },
      { more: ["Raids, Spenden und Clanspiele",
        "Raids: nur belegte abgeschlossene Wochenenden im Zeitraum; das Angriffslimit enthält den Bonusangriff. Normalerweise muss das ganze Wochenende im Event liegen; beim Weihnachts-Grind zählt auch der 11.–14. Dezember.",
        "Spenden: Der Fortschritt beginnt bei null. Nur Zuwächse zwischen bestätigten Beobachtungen im Zeitraum zählen; unbemerkte Resets können Lücken lassen.",
        "Clanspiele: beobachtete Zuwächse der Erfolgsmarke. Echte Punkte sind erst während der Spiele prüfbar, deshalb besser als Wahlziel." ] },
    ],
    keywords: ["grind", "raids", "spenden", "clanspiele", "lose", "event", "zwischenstand"] },

  // ---------------------------------------------------------------- Daten sichern
  { id: "backup-cloud", cat: "data", title: "Clan-Daten sichern (vollständiges Backup)", views: ["backup"], who: "owner", go: "backup",
    summary: "Plan, Kriegsstatistik, Archive und Entscheidungen als JSON-Datei.",
    blocks: [
      { steps: ["[[Backup & Import]] öffnen.", "Alle eigenen Clans oder nur den aktuellen wählen.", "[[Backup herunterladen]] und die Datei sicher aufbewahren."] },
      { p: "Enthalten sind 17 Datenbereiche pro Clan mit einem Herkunftsbeleg des Servers. Passwörter und Zugriffsrechte sind nicht enthalten." },
      { note: "Nicht in der Datei: Verlosungen (Goldpass zur CWL und Grind) mit ihren Nachweisen sowie Raid- und Ranked-Daten." },
    ],
    keywords: ["sichern", "export", "datei", "json"], related: ["restore-cloud", "plan-snapshots"] },
  { id: "restore-cloud", cat: "data", title: "Backup wiederherstellen", views: ["backup"], who: "owner", go: "backup",
    summary: "Nur in neu angelegte, unbenutzte Clans. Erst prüfen, dann bestätigen.",
    blocks: [
      { steps: [
        "Unter [[Clan & Konto]] je Quellclan einen neuen eigenen Clan mit demselben Clan-Tag anlegen.",
        "[[Backup wiederherstellen]] wählen und die Datei prüfen lassen.",
        "Zuordnung wählen, Vorschau ansehen und das Bestätigungswort eingeben.",
      ] },
      { p: "Aktive Clans werden nie überschrieben. Bei mehreren Clans wird alles oder nichts wiederhergestellt." },
      { more: ["Bei Totalverlust der Datenbank", "Die Datei allein beweist alte Angriffe nicht. Dafür braucht der Betreiber zusätzlich ein nach dem Export erstelltes, verschlüsseltes Server-Backup mit den alten Konten. Die App erfindet keine Konten oder Angriffe."] },
      { lang: "en", more: ["Full backup in English",
        "Only a clan owner can download the portable data of each selected clan (17 data areas, including the plan, played and locked CWL days, verified attacks, archives and decisions) with a server receipt. Passwords and access roles are excluded. Raffles (CWL Gold Pass and Grind) and their evidence, raid data and Ranked data are not included.",
        "To restore, create a new, unused clan of your own with the same clan tag for every source clan, check the file, review the preview and type the confirmation word. Active clans are never overwritten. Several clans restore together or not at all.",
        "After a total database loss the JSON file alone does not prove past attacks. The operator also needs an encrypted server backup made after the export that still holds the original accounts."] },
    ],
    keywords: ["restore", "zurückholen", "datei einlesen", "gerätewechsel"] },
  { id: "plan-snapshots", cat: "data", title: "Älteren Planstand zurückholen", views: ["backup"], who: "owner",
    summary: "Bis zu fünf automatische Sicherungen des CWL-Plans.",
    blocks: [
      { p: "Unter [[Backup & Import]] → [[Erweiterte Wiederherstellung · nur CWL-Plan]] → [[Automatische Plan-Sicherungspunkte]]. Sie enthalten nur den Plan, keine Statistik und keine Konten." },
    ],
    keywords: ["rückgängig", "versehentlich", "alter plan", "snapshot"] },
  { id: "backup-local", cat: "data", title: "Lokale Profile sichern", views: ["backup", "rules"], who: "guest", go: "backup",
    summary: "Ohne Konto liegen die Daten nur in diesem Browser. Sichere sie regelmäßig.",
    blocks: [
      { list: ["[[Aktuelles Profil exportieren]] oder [[Komplettes Backup erstellen]].", "[[Backup wiederherstellen]] liest eine Datei ein. Dabei können vorhandene Profile ersetzt werden."] },
      { note: "Löschst du Browserdaten, sind lokale Pläne ohne Sicherung weg." },
    ],
    keywords: ["export", "offline", "gast", "gerätewechsel", "browser"] },
  { id: "clashperk", cat: "data", title: "Alte Kriege aus ClashPerk importieren", views: ["stats"], who: "lead", go: "stats",
    summary: "Vier Excel-Exporte aus Discord hochladen; die Vorschau zeigt, was passiert.",
    blocks: [
      { p: "In Discord bei jedem Export unter clans denselben Clan wie in der App wählen, jeweils mit limit 100:" },
      { steps: [
        "/export attack-log mit war_type Regular",
        "/export attack-log mit war_type CWL",
        "/export missed für Regular (wenn wählbar)",
        "/export missed für CWL (wenn wählbar)",
      ] },
      { p: "Dann unter [[Statistik]] → [[Überblick]] die Dateien mit [[Excel-Dateien auswählen]] hochladen, gemeinsam oder nacheinander. Die Vorschau zeigt Inhalt, Zeitraum, Duplikate und Konflikte; Konflikte lassen sich ausschließen." },
      { list: ["Ein Missed-Export allein legt keine neuen Kriege an.", "[[/export wars]] wird nicht gebraucht.", "Fehlende Nachweise bleiben unbekannt. Ehemalige Spieler behalten ihre Ergebnisse."] },
    ],
    keywords: ["import", "excel", "xlsx", "discord", "historie", "attack log", "missed"] },
  { id: "archive", cat: "data", title: "Das CWL-Archiv", views: ["archive"], go: "archive",
    summary: "Jede Saison mit Kriegstagen, Tabelle, Spielern und Einsätzen.",
    blocks: [
      { list: [
        "Monat öffnen und zwischen Kriegstage, Tabelle, Spieler und Einsätze wechseln.",
        "Einsätze unterscheiden Plan (P) und in Clash aufgestellt (✓); Sterne nur bei beendetem Krieg.",
        "[[Mit Clash abgleichen]] prüft bekannte Endstände erneut. Unbekanntes wird nicht geschätzt.",
        "Ältere Einsatzziele können „nicht überliefert“ sein.",
        "Die Gruppenergebnisse aus Clash und eure archivierten Pläne stehen im selben Saisonrückblick. Gehört ein Plan nicht sicher zum Clan, bekommt er einen eigenen Eintrag.",
        "Nach dem Ende einer CWL führt [[Letzte CWL im Archiv ansehen]] unter [[Einsätze]] hierher.",
      ] },
      { p: "Gespeicherte Pläne lassen sich nur mit Bearbeitungsrecht im Reiter Einsätze löschen. Lege vorher eine Sicherung an." },
    ],
    keywords: ["frühere", "vergangene", "saison", "löschen", "rückblick"] },

  // ---------------------------------------------------------------- App
  { id: "install", cat: "app", title: "Als App installieren", views: ["install", "more"], go: "install",
    summary: "Auf iPhone, Android und PC ohne App Store.",
    blocks: [
      { list: [
        "iPhone oder iPad: in Safari auf Teilen, [[Zum Home-Bildschirm]] hinzufügen.",
        "Android: im Browsermenü „App installieren“ oder „Zum Startbildschirm hinzufügen“.",
        "PC: im Browsermenü „App installieren“, falls angeboten.",
      ] },
      { p: "Die App braucht eine Internetverbindung." },
      { more: ["Installierte App ohne Anmeldung oder Statistik?", "Dann ist vermutlich eine ältere, lokale Ansicht gespeichert. Entferne das Symbol und installiere den gemeinsamen Planer erneut aus dem Browser. Cloud-Daten bleiben erhalten; sichere lokale Daten vorher als Datei."] },
    ],
    keywords: ["pwa", "home-bildschirm", "startbildschirm", "iphone", "android", "symbol"] },
  { id: "appearance", cat: "app", title: "Farben und Design", views: ["settings", "more"], go: "settings",
    summary: "Im Zahnrad oben rechts.",
    blocks: [
      { p: "Unter [[Farbschema]] wählst du Arena Gold, Dunkel, Hell, System, Cyberpunk Dunkel oder Cyberpunk Hell. Die Wahl gilt für dieses Gerät. Ohne Konto findest du sie auch unter [[Design & Aktualisierung]]." },
    ],
    keywords: ["theme", "dunkel", "hell", "gold", "cyberpunk", "zahnrad"] },
  { id: "updates", cat: "app", title: "Was ist neu?", views: ["settings"], go: "settings",
    summary: "Alle Änderungen mit Datum.",
    blocks: [
      { p: "Im Zahnrad stehen die Neuerungen der aktuellen Version. [[Alle Updates ansehen]] zeigt den ganzen Verlauf. Ohne Cloud-Clan auch unter [[Mehr]] → [[Update-Verlauf]]." },
      { p: "Die App aktualisiert sich automatisch." },
    ],
    keywords: ["version", "changelog", "neuerungen", "update"] },
  { id: "layout", cat: "app", title: "Ansicht auf Handy und großem Bildschirm", views: ["plan"],
    summary: "Die Anordnung passt sich an die Fensterbreite an.",
    blocks: [
      { p: "Auf breiten Bildschirmen stehen Tagesauswahl, Aufstellung und Gruppenstand nebeneinander, auf schmalen untereinander. Die Seitenleiste am Computer kannst du einklappen." },
    ],
    keywords: ["desktop", "mobil", "tablet", "breit", "seitenleiste"] },

  // ---------------------------------------------------------------- Probleme
  { id: "conflict-plan", cat: "problems", title: "Der Plan zeigt einen Konflikt", views: ["plan", "members"], go: "members",
    summary: "Deine Vorgaben passen nicht zusammen.",
    blocks: [
      { p: "Häufige Ursachen:" },
      { list: [
        "An einem Tag sind weniger Spieler verfügbar als Plätze: RAUS oder Pause prüfen.",
        "Mehr Fix- und MUSS-Spieler als Plätze.",
        "Ein Einsatzziel ist nicht erreichbar oder schon überschritten.",
      ] },
      { p: "Die Meldung im Plan nennt Tag oder Spieler. Passe die Vorgabe unter [[Mitglieder]] an." },
    ],
    keywords: ["fehler", "nicht berechnet", "zu wenig spieler", "warnung"] },
  { id: "roster-failed", cat: "problems", title: "Clash-Abgleich klappt nicht", views: ["members", "plan"], who: "cloud", go: "members",
    summary: "Bekannte Spieler und Pläne bleiben erhalten.",
    blocks: [
      { steps: ["Kurz warten und unter [[Mitglieder]] [[Mitglieder aktualisieren]] wählen.", "Internetverbindung prüfen und die Seite neu laden.", "Bei längerem Ausfall notfalls die [[Manuelle Notfallbearbeitung]] aktivieren."] },
      { p: "Sind CWL-Daten kurz nicht aktuell, bleibt der Plan sichtbar; Änderungen sind gesperrt, bis Daten und Zugriff bestätigt sind." },
    ],
    keywords: ["sync fehlgeschlagen", "keine daten", "veraltet", "clash api"] },
  { id: "loading", cat: "problems", title: "Die App lädt lange oder zeigt „Erneut laden“", views: ["plan"], who: "cloud",
    summary: "Die Ladeanzeige nennt den aktuellen Schritt.",
    blocks: [
      { list: ["Bei Verbindungsproblemen erscheint „Erneut laden“ statt gemischter Clan-Daten.", "Gespeicherte Pläne gehen dabei nicht verloren.", "Hilft das nicht, Seite neu laden oder ab- und wieder anmelden."] },
    ],
    keywords: ["hängt", "lädt", "weiß", "ladebalken"] },
  { id: "storage-warning", cat: "problems", title: "Warnung: lokaler Speicher", views: ["plan"], who: "guest",
    summary: "Der Browser kann nicht speichern oder hat einen alten Stand geladen.",
    blocks: [
      { steps: ["Zuerst [[JSON-Backup jetzt sichern]].", "Speicherplatz freigeben und [[Speichern erneut versuchen]].", "Bei wiederhergestelltem Stand prüfen und [[Wiederhergestellten Stand übernehmen]]."] },
    ],
    keywords: ["speicher voll", "daten weg", "nicht gespeichert"] },
  { id: "missing-tab", cat: "problems", title: "Ein Bereich oder Knopf fehlt", views: ["more"],
    summary: "Meist liegt es an Anmeldung oder Rolle.",
    blocks: [
      { list: [
        "[[Statistik]] gibt es nur mit Anmeldung und ausgewähltem Clan.",
        "[[Clanverwaltung]] und [[Goldpass-Verlosung]] sieht nur der Clanführer.",
        "Beobachter sehen keine Bearbeiten-Knöpfe.",
        "[[Clanprofile]] und [[App installieren]] stehen im Menü ohne Cloud-Clan; mit Cloud-Clan findest du Darstellung und Updates im Zahnrad und die Installation hier in der Hilfe.",
      ] },
    ],
    keywords: ["verschwunden", "nicht sichtbar", "statistik fehlt", "keine bearbeiten"], related: ["roles", "install"] },
  { id: "report", cat: "problems", title: "Einen Fehler melden", views: ["settings", "more"],
    summary: "Öffnet ein vorausgefülltes, öffentliches Formular auf GitHub.",
    blocks: [
      { p: "[[Fehler / Problem melden]] im Zahnrad oder der Knopf oben in der Hilfe. Du brauchst ein GitHub-Konto." },
      { p: "Vorausgefüllt werden App-Version, Anzahl Profile, Teilnehmer und Fixspieler, Kriegsgröße und Browser. Du siehst alles vor dem Absenden." },
      { note: "Die Meldung ist öffentlich lesbar. Schreib keine Namen, E-Mail-Adressen, Einladungslinks oder Passwörter hinein." },
    ],
    keywords: ["bug", "problem", "kontakt", "support", "github"] },
]);

// Kurze Antworten auf häufige Fragen. `topic` verweist auf die ausführliche Anleitung.
export const FAQ = Object.freeze([
  { q: "Brauche ich ein Konto?", a: "Nein, zum Planen nicht. Für Daten aus Clash, Statistik und gemeinsames Planen schon.", topic: "guest-or-account" },
  { q: "Ändert der Planer etwas in Clash of Clans?", a: "Nein. Aufstellung, Ränge und Einladungen setzt ihr im Spiel selbst um.", topic: "overview" },
  { q: "Werden meine lokalen Profile beim Anmelden hochgeladen?", a: "Nein. Nach der Anmeldung gilt nur der gemeinsame Cloud-Stand; lokale Profile bleiben auf dem Gerät.", topic: "guest-or-account" },
  { q: "Warum wird ein Spieler nicht eingeplant?", a: "Prüfe [[Dabei]], die Tagesregeln und sein Einsatzziel. Das ⓘ am Kriegstag nennt den Grund.", topic: "read-plan" },
  { q: "Was ist der Unterschied zwischen Fix und MUSS?", a: "[[Fix]] gilt für alle verfügbaren Tage, MUSS nur für den gewählten Tag.", topic: "member-rules" },
  { q: "Warum spielen nicht alle gleich oft?", a: "Plätze gehen nicht immer glatt auf, und Fix, RAUS, Einsatzziele oder Rotation verschieben die Verteilung.", topic: "fairness" },
  { q: "Wie behandelt die App verkürzte CWLs?", a: "Im verbundenen Clan übernimmt sie die Zahl der Kriege aus Clash, bei sechs Clans also fünf.", topic: "rules-settings" },
  { q: "Warum steht da „–“ statt 0?", a: "Es gibt keinen Beleg. Unbekanntes wird nie als 0 gezählt.", topic: "evidence" },
  { q: "Warum hat ein Spieler keinen Formrang?", a: "Es fehlen genug gleichwertige Angriffe oder die persönliche Zuverlässigkeit ist nicht belegt.", topic: "form" },
  { q: "Ändert die Statistik die Aufstellung?", a: "Nein. Die normale faire Planung nutzt Vorgaben und Einsätze. Nur der intelligente Planer (Beta) bezieht Leistung ein.", topic: "smart-planner" },
  { q: "Warum kann ich nichts ändern?", a: "Du bist Beobachter, der Plan ist freigegeben oder die Daten sind gerade nicht bestätigt.", topic: "roles" },
  { q: "Sehen andere Clans meine Daten?", a: "Den Planer sehen nur Personen, denen ein Zugang gegeben wurde; unter [[Clan & Konto]] siehst du die Zugänge. Ausnahme: Die öffentliche Eventseite einer veröffentlichten Grind-Verlosung zeigt ohne Anmeldung Namen, Spieler-Tags und Stand der Teilnehmenden.", topic: "invites" },
  { q: "Bekomme ich Push-Nachrichten?", a: "Nein. Hinweise siehst du in der geöffneten App, etwa über die Glocke.", topic: "notifications" },
  { q: "Funktioniert die App ohne Internet?", a: "Der gemeinsame Planer braucht eine Verbindung.", topic: "install" },
  { q: "Sind Passwörter im Backup?", a: "Nein, weder Passwörter noch Zugriffsrechte.", topic: "backup-cloud" },
  { q: "Kann ich einen alten Plan zurückholen?", a: "Der Clanführer hat bis zu fünf Plan-Sicherungen.", topic: "plan-snapshots" },
  { q: "Wann werden meine Lose gezählt?", a: "Erst mit der bestätigten Wertung. Der Live-Stand ist ein Zwischenstand.", topic: "grind" },
]);

const fold = s => String(s || "").toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export const plain = s => String(s || "").replace(/\[\[(.+?)\]\]/g, "$1");
export const blockTexts = b => [b.p, b.note, ...(b.steps || []), ...(b.list || []), ...(b.more || [])].filter(Boolean);
export const topicById = id => TOPICS.find(t => t.id === id) || null;

/** Alle Suchwörter müssen vorkommen; Treffer im Titel zählen mehr. */
export function searchHelp(query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return { topics: [], faq: [] };
  const rank = (title, keywords, body) => {
    const t = fold(title), k = fold(keywords.join(" ")), all = t + " " + k + " " + fold(plain(body));
    return words.every(w => all.includes(w)) ? words.reduce((n, w) => n + (t.includes(w) ? 4 : 0) + (k.includes(w) ? 2 : 0) + 1, 0) : 0;
  };
  const sorted = list => list.filter(x => x.score).sort((a, b) => b.score - a.score).map(x => x.item);
  return {
    topics: sorted(TOPICS.map(item => ({ item, score: rank(item.title, item.keywords || [], [item.summary, ...item.blocks.flatMap(blockTexts)].join(" ")) }))),
    faq: sorted(FAQ.map(item => ({ item, score: rank(item.q, [], item.a) }))),
  };
}

/** Themen zur aktuellen Ansicht. "stats:ranked" fällt auf "stats" zurück. */
export function topicsForView(view, limit = 4) {
  const keys = view?.includes(":") ? [view, view.split(":")[0]] : [view];
  const out = [];
  for (const key of keys) {
    // Erst Themen, deren Hauptansicht das ist, dann die weiteren.
    for (const first of [true, false])
      for (const t of TOPICS) if ((first ? t.views[0] === key : t.views.includes(key)) && !out.includes(t)) out.push(t);
  }
  return out.slice(0, limit);
}
