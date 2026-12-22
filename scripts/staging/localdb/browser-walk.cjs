"use strict";
// Manual browser walk of the app against a local database with all product migrations (no TEST or LIVE access).
//   scripts/staging/localdb/bootstrap.sh /tmp/cwlwalk 55490
//   node scripts/staging/localdb/browser-walk.cjs 55490 [shots-dir]
// Creates a synthetic account and clan, then opens every route at phone and desktop width and reports script errors
// and horizontal overflow. Needs playwright (Chromium). Sign-in is simulated (tests/helpers/local-stack.cjs).
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "../../..");
const localStack = require(path.join(root, "tests/helpers/local-stack.cjs"));

const port = Number(process.argv[2]), shots = process.argv[3] || null;
if (!Number.isInteger(port)) { console.error("usage: browser-walk.cjs <database-port> [shots-dir]"); process.exit(2); }
const user = { id: "11111111-1111-4111-8111-111111111111", email: "walk@example.invalid", password: "synthetic" };
const routes = ["plan", "plan/saison", "kader", "einsaetze", "statistik", "statistik/verlauf", "statistik/ranked", "clan-tools", "clan-tools/verwaltung",
  "clan-tools/goldpass", "clan-tools/backup", "clan-konto", "einstellungen", "einstellungen/backup", "archiv", "hilfe", "updates"];
const types = { html: "text/html", css: "text/css", js: "text/javascript", mjs: "text/javascript", png: "image/png", svg: "image/svg+xml" };

(async () => {
  const stack = localStack.createStack({ port });
  await stack.psql(`insert into auth.users(id,email) values('${user.id}','${user.email}') on conflict do nothing`);
  const server = http.createServer((req, res) => {
    const name = new URL(req.url, "http://x").pathname.slice(1) || "cloud-app.html", file = path.join(root, name);
    if (!/^[\w-]+\.(html|js|mjs|css|json|png|svg|webmanifest)$/.test(name) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": types[name.split(".").pop()] || "application/json" });
    res.end(fs.readFileSync(file));
  });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const browser = await chromium.launch();
  let failed = 0;
  try {
    if (shots) fs.mkdirSync(shots, { recursive: true });
    for (const [size, viewport] of [["phone", { width: 390, height: 844 }], ["desktop", { width: 1440, height: 900 }]]) {
      const context = await browser.newContext({ viewport, serviceWorkers: "block" });
      await context.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/, r => r.abort());
      const page = await context.newPage(), errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await localStack.install(page, stack, { session: { user }, users: [user] });
      await page.goto(`http://127.0.0.1:${server.address().port}/cloud-app.html?shell=1`);
      await page.waitForSelector("#app-shell-root .pl-main .pl-page", { timeout: 30000 });
      await page.waitForTimeout(1500);
      if (!(await stack.psql(`select count(*) from cwl_clans where owner_user_id='${user.id}'`)).startsWith("1")) {
        await page.evaluate(() => { location.hash = "#/clan-konto"; });
        const app = page.locator("#app-shell-root");
        await app.getByLabel("Clanname").or(app.getByText("weiteren Clan hinzufügen")).first().waitFor();
        if (!(await app.getByLabel("Clanname").isVisible())) await app.getByText("weiteren Clan hinzufügen").first().click();
        await app.getByLabel("Clanname").fill("Testverband");
        await app.getByLabel("Clash-Clan-Tag").fill("#GYY2LGQ");
        await app.getByRole("button", { name: "Clan hinzufügen" }).click();
        await page.waitForTimeout(2000);
      }
      for (const route of routes) {
        await page.evaluate(r => { location.hash = "#/" + r; }, route);
        await page.waitForTimeout(900);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (overflow > 1) failed++;
        console.log(`${size.padEnd(8)} ${route.padEnd(22)} overflow=${overflow}`);
        if (shots) await page.screenshot({ path: path.join(shots, `${size}-${route.replace(/\//g, "_")}.png`), fullPage: true });
      }
      if (errors.length) { failed++; console.log(size, "script errors:", errors.slice(0, 5)); }
      await context.close();
    }
  } finally { await browser.close(); server.close(); }
  console.log(failed ? `FAILED (${failed})` : "browser walk ok");
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e.message); process.exit(1); });
