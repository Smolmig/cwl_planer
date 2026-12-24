# App-Shell: Erweiterungspunkt (Stand 19.12.2026)

Neutraler Slot der neuen Oberfläche für Zusatzmodule, die nur in bestimmten Umgebungen existieren (z. B. das TEST-Labor aus #495). **Die Shell kennt keine konkrete Erweiterung**: Quelltext von LIVE und TEST bleibt byte-gleich, der Test `live-source-has-no-test-lab` verbietet Labor-Begriffe im Produktquelltext. Eine Erweiterung registriert sich selbst; ohne Registrierung bleibt der Slot leer und unsichtbar.

## Vertrag

```js
window.CWLShellExtensions.register({
  id: "mein-modul",            // ^[a-z][a-z0-9-]{1,40}$, eindeutig; Duplikate werden ignoriert (kein Überschreiben)
  label: "Anzeigename",        // 1–40 Zeichen
  group: "more",               // einzige Gruppe (Standard)
  icon: "flag",                // optional, bekannter Shell-Icon-Name, sonst „more“
  badge: "TEST",               // optional, höchstens 8 Zeichen, wird als Chip gezeigt
  roles: ["owner","editor"],   // optional; Standard owner/editor/viewer, Gäste nur wenn ausdrücklich genannt
  mount(container, ctx) { …; return () => { /* Aufräumen */ }; } // darf ein Promise liefern
});
```

- **Register vor der Shell:** Module, die früher laden, schieben ihre Definition in `window.CWLShellExtensionQueue = [...]`; die Shell spielt sie beim Start ein. Ungültige Definitionen werden abgelehnt (Rückgabe `false`, Konsolenwarnung), nie mit Ausnahme.
- **Platzierung:** Variante A unter *Mehr → Erweiterungen*, Variante B unter *Einstellungen → Erweiterungen*. Route `#/ext/<id>`; unbekannte oder nicht freigegebene Erweiterung zeigt eine neutrale Meldung, `mount` wird dann **nicht** aufgerufen.
- **Container:** leeres Element in der Seite, erbt die `--pl-*`-Tokens (Dunkel/Hell/System). Bitte nur dort rendern, CSS auf den Container beschränken, keine globalen Styles.
- **Lebenszyklus:** `mount` einmal beim Betreten; die Shell rendert sich bei Datenänderungen neu, der Container bleibt derselbe (kein zweites `mount`). Beim Verlassen der Route läuft die Aufräumfunktion genau einmal, auch wenn sie asynchron erst später eintrifft. Wirft `mount`, zeigt die Shell eine neutrale Meldung; der Rest der App bleibt unberührt.
- **`ctx` (nur Lesezugriff, live):** `role`, `clanTag`, `clanId` (in der Vorschau `null`), `user` (`null` für Gäste, sonst `{id}`; in der Vorschau ist `id` `null`), `theme {mode, resolved}`, `toast(text)`, `navigate(route, sub)`, `now()`. **Keine Supabase-Clients:** die Shell besitzt keinen; Erweiterungen beschaffen ihre Verbindung selbst (z. B. den bestehenden Cloud-Client). Die Rollenprüfung der Shell dient nur der Anzeige; Rechte setzen weiterhin SQL/RLS.

## Vorschau und Tests

`planner-ui/preview.html?ext=./demo-extension.mjs` lädt die Demo-Erweiterung (nur lokal, nur gleiche Herkunft). Tests: `planner-ui-core` (Registry, Validierung, Warteschlange, Host/Aufräumen) und `planner-ui-browser` „extension slot“ (leer ohne Erweiterung, Variante A und B, einmaliges Mounten beim Theme-Wechsel, Aufräumen beim Verlassen, Gastrolle, kein Überlauf, Touch-Ziele). Die Einbindung in `cloud-app.html` folgt nach dem Basis-Pinning mit identischem Vertrag; das Modul der Erweiterung muss ein flaches Root-Modul sein (Staging-Builder kopiert nur flache Dateien) und im Service-Worker-Netzwerkmuster stehen.
