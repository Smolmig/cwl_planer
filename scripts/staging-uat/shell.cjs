"use strict";
// External UAT of the NEW interface on the single GitHub TEST site with the isolated Test-Supabase (synthetic accounts
// only, never LIVE). Walks every view per role and screen size in Chromium and WebKit, imports the synthetic Aurora set
// through the new interface and (UAT_RESTORE=1) runs one backup/restore round trip. Collects every finding and fails at
// the end. No credentials in output; screenshots show synthetic data only.
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium, webkit } = require("playwright");
const assert = require("node:assert/strict");

const ORIGIN = "https://cwl-planer-test.github.io", API = "https://pstthfgrkoklqstyftnx.supabase.co";
const CLAN_A = "00000000-0000-4000-8000-000000000001";
const logins = { owner: process.env.UAT_OWNER, vize: process.env.UAT_VIZE, beobachter: process.env.UAT_BEOBACHTER, "owner-b": process.env.UAT_OWNER_B };
for (const v of Object.values(logins)) if (v) console.log("::add-mask::" + v);
const expected = process.env.EXPECTED_APP;
assert.match(expected || "", /^[a-f0-9]{40}$/);
for (const l of Object.keys(logins)) assert.ok(logins[l], "Missing login " + l);

const SHOTS = process.env.UAT_SHOTS || "uat-shots";
fs.mkdirSync(SHOTS, { recursive: true });
const report = [], findings = [];
const log = (...a) => { const line = a.join(" "); console.log(line); report.push(line); };
const finding = text => { findings.push(text); log("BEFUND:", text); };
const short = s => String(s || "").replace(/\s+/g, " ").trim().slice(0, 220);

const ROUTES = ["plan", "plan/saison", "kader", "einsaetze", "statistik", "statistik/verlauf", "statistik/ranked", "clan-tools", "clan-tools/goldpass",
  "clan-tools/backup", "clan-konto", "einstellungen", "einstellungen/backup", "archiv", "hilfe", "updates", "mehr"];
const SIZES = { handy: { width: 390, height: 844 }, tablet: { width: 820, height: 1180 }, desktop: { width: 1440, height: 900 }, ultrawide: { width: 2560, height: 1080 } };

let KEY = "";
async function token(request, login) {
  const r = await request.post(API + "/auth/v1/token?grant_type=password", { headers: { apikey: KEY, "Content-Type": "application/json" },
    data: { email: login + "@cwl.example.invalid", password: logins[login] } });
  assert.equal(r.status(), 200, "Login " + login);
  const s = await r.json(); s.expires_at = Math.floor(Date.now() / 1000) + s.expires_in; return s;
}
const headers = s => ({ apikey: KEY, Authorization: "Bearer " + s.access_token, "Content-Type": "application/json" });
async function rpc(request, s, name, body) {
  const r = await request.post(API + "/rest/v1/rpc/" + name, { headers: headers(s), data: body || {} });
  return { status: r.status(), body: await r.json().catch(() => null) };
}
async function rows(request, s, table, filter) {
  const r = await request.get(API + "/rest/v1/" + table + "?select=*&" + filter, { headers: headers(s) });
  assert.equal(r.status(), 200, "GET " + table); return r.json();
}
const imported = async (request, s) => ({
  wars: (await rows(request, s, "cwl_stat_wars", "clan_id=eq." + CLAN_A + "&war_key=like.cp:*")).length,
  attacks: (await rows(request, s, "cwl_stat_attacks", "clan_id=eq." + CLAN_A + "&war_key=like.cp:*")).length,
  missed: (await rows(request, s, "cwl_stat_missed", "clan_id=eq." + CLAN_A + "&war_key=like.cp:*")).length,
});

async function open(browser, request, login, size, downloads = false) {
  const context = await browser.newContext({ viewport: SIZES[size], acceptDownloads: downloads });
  if (login) {
    const session = await token(request, login);
    await context.addInitScript(([k, v]) => { if (location.origin === "https://cwl-planer-test.github.io" && !sessionStorage.getItem("uat-session")) { localStorage.setItem(k, v); sessionStorage.setItem("uat-session", "1"); } }, ["cwl-staging-auth-v1", JSON.stringify(session)]);
  }
  const page = await context.newPage();
  const problems = [];
  page.on("pageerror", e => problems.push("Skriptfehler: " + short(e.message)));
  // The invented UAT clans do not exist in Clash: exactly the matching number of 502 answers of the Clash functions is expected, nothing else.
  const clash = { answers: 0, lines: 0 };
  page.on("console", m => { if (m.type() === "error" && /Failed to load resource.*status of 502/.test(m.text())) { clash.lines++; return; } if (m.type() === "error") problems.push("Konsole: " + m.text().replace(/\s+/g, " ").slice(0, 600)); });
  page.on("response", r => { if (r.status() === 502 && CLASH_FUNCTION.test(r.url())) { clash.answers++; unknownClan++; return; } if (r.status() >= 400) problems.push("HTTP " + r.status() + " " + r.url().replace(/\?.*$/, "").replace(API, "api").replace(ORIGIN, "")); });
  await page.goto(ORIGIN + "/cloud-app.html", { waitUntil: "load" });
  await page.waitForSelector("#app-shell-root .pl-main .pl-page", { timeout: 45000 });
  await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
  return { context, page, problems, clash };
}
async function show(page, route) {
  await page.evaluate(r => new Promise(done => { const h = "#/" + r; if (location.hash === h) return done(); addEventListener("hashchange", () => done(), { once: true }); location.hash = h; }), route);
  await page.waitForTimeout(400);
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(300);
}
const heading = page => page.locator("#app-shell-root .pl-main h1").first().innerText().catch(() => "");
// Screenshots named in UAT_INLINE are also written into the job log (base64), for reviewers without artifact access.
const INLINE = new Set((process.env.UAT_INLINE || "").split(",").map(s => s.trim()).filter(Boolean));
async function shot(page, name) {
  try {
    await page.screenshot({ path: path.join(SHOTS, name + ".jpg"), type: "jpeg", quality: 55, fullPage: true });
    if (!INLINE.has(name)) return;
    const data = (await page.screenshot({ type: "jpeg", quality: 40, scale: "css" })).toString("base64");
    for (let i = 0; i * 4000 < data.length; i++) console.log("SHOT " + name + " " + i + " " + data.slice(i * 4000, (i + 1) * 4000));
  } catch (e) { finding("Bildschirmfoto " + name + ": " + short(e.message)); }
}
const CLASH_FUNCTION = /\/functions\/v1\/coc-(cwl-status|clan-members|cwl-strategy-beta|player-profile)(\?|$)/;
let unknownClan = 0;
const flush = (h, where) => {
  for (const p of [...new Set(h.problems.splice(0))]) finding(where + " – " + p);
  if (h.clash.lines > h.clash.answers) finding(where + " – unerwartete 502-Meldungen: " + (h.clash.lines - h.clash.answers));
};

async function walk(browser, request, engine, role, size) {
  const where = engine + " " + (role || "gast") + " " + size;
  const h = await open(browser, request, role, size);
  try {
    flush(h, where + " Start");
    log(where, "Start:", await heading(h.page), "·", short(await h.page.locator('#app-shell-root [data-key="clanchip"]').innerText().catch(() => "ohne Clan")));
    for (const route of ROUTES) {
      await show(h.page, route);
      const title = await heading(h.page), text = await h.page.locator("#app-shell-root .pl-main").innerText().catch(() => "");
      const overflow = await h.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (!title || text.length < 30) finding(where + " #/" + route + " – Ansicht leer oder ohne Überschrift");
      if (overflow > 1) finding(where + " #/" + route + " – seitlicher Überlauf " + overflow + " px");
      if (/undefined|\[object |NaN\b/.test(text)) finding(where + " #/" + route + " – Platzhaltertext sichtbar: " + short(text.match(/.{0,40}(undefined|\[object |NaN\b).{0,40}/)?.[0]));
      await shot(h.page, [engine, role || "gast", size, route.replace("/", "_")].join("-"));
      flush(h, where + " #/" + route);
    }
    await h.page.reload({ waitUntil: "load" });
    await h.page.waitForSelector("#app-shell-root .pl-main .pl-page", { timeout: 45000 });
    await h.page.waitForTimeout(1500);
    flush(h, where + " nach Neuladen");
    log(where, "alle", ROUTES.length, "Ansichten + Neuladen geprüft");
  } finally { await h.context.close(); }
}

// Answers the dialogs of the new interface in order until the import reports a result. Returns the dialog titles and the message.
async function importThroughShell(page, files) {
  await show(page, "statistik");
  const noteText = () => page.locator('#app-shell-root [data-key="stats-import-feedback"]').textContent().catch(() => "");
  const before = (await noteText())?.trim() || "";
  await page.locator('#app-shell-root [data-key="stats-import-file"]').setInputFiles(files);
  const titles = [];
  for (let step = 0; step < 8; step++) {
    const state = await page.waitForFunction(([seen, old]) => {
      const dialog = document.querySelector("dialog[open]"), title = dialog?.querySelector("h2,h3")?.textContent?.trim();
      if (dialog && title !== seen) return { dialog: title };
      const note = document.querySelector('#app-shell-root [data-key="stats-import-feedback"]')?.textContent?.trim() || "";
      return !dialog && note !== old && /✓|✗|abgebrochen|Keine |nicht |fehlgeschlagen|identisch|bereits/.test(note) ? { note } : null;
    }, [titles.at(-1) || "", before], { timeout: 120000 }).then(x => x.jsonValue());
    if (state.note) return { titles, note: state.note };
    titles.push(state.dialog);
    const buttons = (await page.locator("dialog[open] button").allInnerTexts()).map(t => t.trim()).filter(Boolean);
    const want = buttons.find(t => /^(Trotzdem übernehmen|Mit diesem Datum übernehmen|Geprüfte (Kriege|Belege) übernehmen|Importieren)$/.test(t));
    if (!want) {
      const preview = short(await page.locator("dialog[open]").innerText());
      await page.locator("dialog[open] button", { hasText: /Schließen|^OK$|Verstanden|Abbrechen/ }).last().click();
      return { titles, note: preview, readOnly: true };
    }
    await page.locator("dialog[open]").getByRole("button", { name: want, exact: true }).click();
  }
  throw new Error("Import endet nicht: " + titles.join(" > "));
}

async function importCheck(browser, request, engine, files) {
  const owner = await token(request, "owner");
  const reset = await rpc(request, owner, "cwl_staging_reset_import_baseline");
  assert.ok(reset.status === 200 || reset.status === 204, "baseline reset " + reset.status);
  const h = await open(browser, request, "owner", "handy");
  try {
    const started = Date.now();
    const first = await importThroughShell(h.page, files);
    log(engine, "Import (neue Oberfläche):", ((Date.now() - started) / 1000).toFixed(1), "s ·", first.titles.join(" > "), "·", short(first.note));
    await shot(h.page, engine + "-import-ergebnis");
    const stored = await imported(request, owner);
    if (stored.wars !== 8 || stored.attacks !== 8 || stored.missed !== 2) finding(engine + " Import: erwartet 8 Kriege/8 Angriffe/2 Missed, gespeichert " + JSON.stringify(stored));
    if (!/Gespeichert und geprüft/.test(first.note)) finding(engine + " Import: Erfolgsmeldung fehlt – " + short(first.note));
    await h.page.reload({ waitUntil: "load" });
    await h.page.waitForSelector("#app-shell-root .pl-main .pl-page", { timeout: 45000 });
    for (const route of ["statistik", "statistik/verlauf", "einsaetze", "kader"]) { await show(h.page, route); await shot(h.page, engine + "-nach-import-" + route.replace("/", "_")); }
    const again = await importThroughShell(h.page, files);
    log(engine, "Wiederholung:", short(again.note));
    const after = await imported(request, owner);
    if (JSON.stringify(after) !== JSON.stringify(stored)) finding(engine + " Wiederholter Import änderte Zahlen: " + JSON.stringify(stored) + " → " + JSON.stringify(after));
    flush(h, engine + " Import");
  } finally {
    await h.context.close();
    await rpc(request, owner, "cwl_staging_reset_import_baseline");
  }
}

async function restoreCheck(browser, request) {
  const h = await open(browser, request, "owner-b", "desktop", true);
  try {
    await show(h.page, "einstellungen/backup");
    const download = h.page.waitForEvent("download", { timeout: 120000 });
    await h.page.locator('#app-shell-root [data-key="bk-download"]').click();
    const file = path.join(os.tmpdir(), "uat-backup.json");
    await (await download).saveAs(file);
    log("Sicherung erstellt:", fs.statSync(file).size, "Bytes");
    await h.page.locator('#app-shell-root [data-key="bk-file"]').setInputFiles(file);
    await h.page.locator('#app-shell-root [data-key="bk-preview"]').waitFor({ timeout: 60000 });
    for (const select of await h.page.locator("#app-shell-root [data-source-clan-id]").all()) {
      const value = await select.evaluate(e => [...e.options].map(o => o.value).find(v => /new/i.test(v)));
      if (value) await select.selectOption(value);
    }
    await h.page.locator('#app-shell-root [data-key="bk-preview"]').click();
    const confirm = async name => { const b = h.page.locator("dialog[open]").getByRole("button", { name }); await b.waitFor({ timeout: 90000 }); await b.click(); };
    await confirm("Anlegen und prüfen");
    await h.page.locator('#app-shell-root [data-key="bk-apply"]').waitFor({ timeout: 120000 });
    await shot(h.page, "wiederherstellung-vorschau");
    const started = Date.now();
    await h.page.locator('#app-shell-root [data-key="bk-apply"]').click();
    await confirm("Weiter zur Bestätigung");
    await h.page.locator("dialog[open] input").fill("WIEDERHERSTELLEN");
    await h.page.locator("dialog[open] button.danger, dialog[open] button.pl-btn.danger").first().click();
    await h.page.waitForFunction(() => /abgeschlossen|fehlgeschlagen|abgebrochen/i.test(document.querySelector('#app-shell-root [data-key="bk-status"]')?.textContent || ""), null, { timeout: 180000 });
    const status = await h.page.locator('#app-shell-root [data-key="bk-status"]').innerText();
    log("Wiederherstellung:", ((Date.now() - started) / 1000).toFixed(1), "s ·", short(status));
    if (!/abgeschlossen/i.test(status) || /fehlgeschlagen/i.test(status)) finding("Wiederherstellung: " + short(status));
    await shot(h.page, "wiederherstellung-ergebnis");
    flush(h, "Wiederherstellung");
  } catch (e) {
    await shot(h.page, "wiederherstellung-fehler");
    finding("Wiederherstellung abgebrochen: " + short(e.message) + " · Status: " + short(await h.page.locator('#app-shell-root [data-key="bk-status"]').innerText().catch(() => "")));
    flush(h, "Wiederherstellung");
  } finally { await h.context.close(); }
}

(async () => {
  KEY = (await (await fetch(ORIGIN + "/cloud-sync.mjs")).text()).match(/sb_publishable_[A-Za-z0-9_-]+/)[0];
  const stand = await (await fetch(ORIGIN + "/stand.json")).json();
  assert.equal(stand.app, expected, "Deployed app SHA");
  log("App", stand.app, "Schema", stand.stagingSchema);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aurora-"));
  execFileSync("unzip", ["-q", path.join(__dirname, "Aurora.zip"), "-d", dir]);
  const files = fs.readdirSync(dir).filter(f => f.endsWith(".xlsx")).sort().map(f => path.join(dir, f));

  for (const [engine, type] of [["chromium", chromium], ["webkit", webkit]]) {
    const browser = await type.launch();
    try {
      const request = (await browser.newContext()).request;
      const run = async (name, fn) => { try { await fn(); } catch (e) { finding(name + " abgebrochen: " + short(e.message)); } };
      for (const size of engine === "chromium" ? ["handy", "tablet", "desktop", "ultrawide"] : ["handy", "desktop"])
        await run(engine + " owner " + size, () => walk(browser, request, engine, "owner", size));
      for (const role of ["vize", "beobachter", "owner-b", null])
        for (const size of engine === "chromium" ? ["handy", "desktop"] : ["handy"])
          await run(engine + " " + (role || "gast") + " " + size, () => walk(browser, request, engine, role, size));
      await run(engine + " Import", () => importCheck(browser, request, engine, files));
      if (engine === "chromium" && process.env.UAT_RESTORE === "1") await run("Wiederherstellung", () => restoreCheck(browser, request));
    } finally { await browser.close(); }
  }
  log("Clash kennt die erfundenen Prüf-Clans nicht (502, erwartet):", String(unknownClan));
  log(findings.length ? findings.length + " Befunde" : "keine Befunde");
  fs.writeFileSync(path.join(SHOTS, "bericht.txt"), report.join("\n") + "\n");
  fs.writeFileSync(process.env.GITHUB_STEP_SUMMARY || "/dev/null", "## Neue Oberfläche auf TEST\n```\n" + report.join("\n") + "\n```\n", { flag: "a" });
  process.exitCode = findings.length ? 1 : 0;
})().catch(e => {
  console.error("FAILED:", e.message);
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY || "/dev/null", "\nFAILED: " + e.message + "\n```\n" + report.join("\n") + "\n```\n");
  process.exitCode = 1;
});
