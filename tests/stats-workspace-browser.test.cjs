const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const { chromium, webkit } = require("playwright"),
  engine = process.env.CWL_TEST_BROWSER === "webkit" ? webkit : chromium;
test(
  "Statistics dashboard, paging, filters, profile return, refresh, themes and raid forecast",
  { timeout: 210000 },
  async () => {
    const b = await engine.launch({ headless: true });
    try {
      const page = await b.newPage({ serviceWorkers: "block", hasTouch: true }),
        errors = [];
      page.setDefaultTimeout(5000);
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("**/*", (route) => {
        const u = new URL(route.request().url()),
          file = u.pathname.slice(1);
        if (u.hostname !== "plan.test" || !/^[a-z0-9-]+\.(m?js|html|css)$/.test(file) || !fs.existsSync(file))
          return route.abort();
        return route.fulfill({
          contentType: file.endsWith(".css")
            ? "text/css"
            : file.endsWith(".html")
              ? "text/html"
              : "text/javascript",
          body: file === "cloud-sync.mjs" ? "export {};" : fs.readFileSync(file, "utf8"),
        });
      });
      await page.goto("https://plan.test/cloud-app.html");
      await page.evaluate(async () => {
        window.CWLStartup?.finish?.();
        document.body.classList.add("cloud-mode");
        document.querySelector("#statsNav").hidden = false;
        document.querySelector('[data-view="plan"].active')?.classList.remove("active");
        document.querySelector("#statsNav").classList.add("active");
        document.querySelectorAll(".view.active").forEach((e) => e.classList.remove("active"));
        document.getElementById("view-stats").classList.add("active");
        const { createCloudStats } = await import("./cwl-stats.mjs");
        const names =
          "Orion Nova Luna Echo Maple Flint Ruby Amber Pixel Atlas Juno Vega Sky Rocky Raven Jade Sunny Tiger Frost Forest Comet Blitz Coco Thor Ace Hugo".split(
            " ",
          );
        const members = names.map((name, i) => ({
          name,
          playerTag: "#PYL" + "0289PYLQGRJCUV"[Math.floor(i / 14)] + "0289PYLQGRJCUV"[i % 14],
          townHall: i % 4 ? 19 : 18,
        }));
        const tags = members.map((m) => m.playerTag);
        const wars = Array.from({ length: 44 }, (_, i) => ({
          war_key: "w" + i,
          war_type: i % 20 < 7 ? "cwl" : "normal",
          started_at: new Date(Date.now() - (i + 1) * 1.4 * 86400000).toISOString(),
          team_size: 26,
          source: "import",
          finalized: true,
          missed_log_complete: true,
          roster_tags: tags,
          opponent_name: "Team " + (i + 1),
          ...(i === 7
            ? { result: "win", ours: 71, theirs: 68 }
            : i === 8
              ? { result: "loss", ours: 62, theirs: 68 }
              : i === 9
                ? { result: "draw", ours: 78, theirs: 78 }
                : {}),
        }));
        const attacks = wars.flatMap((w, i) =>
          members.flatMap((m, j) =>
            Array.from({ length: w.war_type === "cwl" ? 1 : 2 }, (_, k) => {
              const th = i > 12 && j % 3 === 0 ? 18 : m.townHall,
                stars = (j * 7 + i * 3 + k) % 13 < (i % 4) + (j % 5) ? 2 : 3;
              return {
                war_key: w.war_key,
                attacker_tag: m.playerTag,
                defender_tag: "#Q" + j,
                defender_name: "Rival " + (j + 1),
                attacker_name: m.name,
                attacker_th: th,
                defender_th: (i + j) % 7 === 0 ? th + 1 : th,
                stars,
                destruction: stars === 3 ? 100 : 80 + (j % 19),
                attack_order: k + 1,
              };
            }),
          ),
        );
        window.reports = 0;
        const lineup = members.map((m, i) => ({
          name: m.name,
          tag: m.playerTag,
          position: i + 1,
          th: m.townHall,
        }));
        const enemy = lineup.map((m, i) => ({ ...m, name: "Rival " + (i + 1), tag: "#Q" + i }));
        const seasonId=String(Math.floor(Date.now()/1000)-86400);
        const sb = {
          rpc: async () => (window.rankReads=(window.rankReads||0)+1, {
            data: {
              rows: members.map((m, i) => ({
                active: true, observed_at:new Date().toISOString(),
                player_tag: m.playerTag,
                summary: {
                  name: m.name,
                  mode: "ranked",
                  seasonId, phase:"active", groupTag:"#PYL",
                  tierName: i<20 ? "Liga 32" : "Liga 31",
                  totalTrophies: 100 + i,
                  tierId: i<20 ? 105000032 : 105000031,
                  townHallLevel: m.townHall,
                  placement: i + 1,
                  attack: {
                    count: 8,
                    limit: 12,
                    tripleSamples: 8,
                    starSamples: 8,
                    tripleRate: i % 2 ? 0.625 : 0.75,
                    averageStars: i % 2 ? 2.625 : 2.75,
                    averageDestruction: 93, destructionSamples: 8,
                  },
                  defense: { count: 6, limit: 12, tripleSamples: 6, starSamples: 6, destructionSamples: 6, tripleRate: 0.5, averageStars: 2.5, averageDestruction: 88 },
                },
              })),
            },
          }),
          from(name) {
            const data = name === "cwl_stat_wars" ? wars : name === "cwl_stat_attacks" ? attacks : [];
            return {
              select() {
                return this;
              },
              async maybeSingle() {
                window.reports++;
                if(window.staleWar)return {data:{clan_id:"A",war_key:this.key,updated_at:"old"}};
                const key = this.key;
                const hits = attacks.filter((a) => a.war_key === key);
                return {
                  data: {
                    clan_id: "A",
                    war_key: key,
                    report: {
                      version: 1,
                      result: "win",
                      slots: 1,
                      ownBalanced: true,
                      enemyLogComplete: true,
                      own: {
                        name: "Sternenbund",
                        lineup,
                        stars: hits.reduce((n, a) => n + a.stars, 0),
                        destruction: 94,
                        used: hits.length,
                      },
                      enemy: { name: "Rivalen", lineup: enemy, stars: 2, destruction: 3.5, used: 1 },
                      orders: Object.fromEntries(tags.map((t, i) => [t, [i + 2]])),
                      defenses: [{ attacker: "#Q1", defender: tags[0], order: 1, stars: 2, destruction: 91 }],
                    },
                  },
                };
              },
              eq(field, v) {
                if (field === "war_key") this.key = v;
                return this;
              },
              order() {
                return this;
              },
              range(a, b) {
                return Promise.resolve({ data: data.slice(a, b + 1) });
              },
              limit() {
                return Promise.resolve({ data: [] });
              },
            };
          },
        };
        window.statsTest = createCloudStats({
          sb,
          context: () => ({
            active: true,
            clanId: "A",
            role: "owner",
            memberTags: tags,
            memberProfiles: members,
          }),
          notify: () => {},
        });
        await window.statsTest.load();
      });
      const snap = async (key) => {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(85);
        const clipped = await page.evaluate(() =>
          [...document.querySelectorAll(".sx:where(dialog[open],div) button")]
            .filter((b) => b.offsetWidth && b.scrollWidth > b.clientWidth + 4)
            .map((b) => b.outerHTML.slice(0, 110)),
        );
        assert.deepEqual(clipped, [], key + " " + clipped);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(overflow <= 2, key + " overflow " + overflow);
        if (process.env.CWL_UX_SCREENSHOTS) {
          const dir = process.env.CWL_UX_SCREENSHOTS;
          fs.mkdirSync(dir, { recursive: true });
          const modal = await page.locator("dialog[open]").count();
          const mobile = page.viewportSize().width <= 430;
          if (mobile && !modal) {
            const target = key.startsWith("hinweis")
              ? ".sxTip"
              : key.startsWith("matrix")
                ? ".sxScroll"
                : key.startsWith("period")
                  ? "#sx-compare .sxPlot"
                  : key.startsWith("leer")
                    ? ".sxForm"
                    : key.startsWith("overview")
                      ? "#statsSectionTabs"
                      : "[data-stats-panel]:not([hidden])";
            const region = page.locator(target).first();
            if (await region.isVisible())
              await region.evaluate((e) => window.scrollBy(0, e.getBoundingClientRect().top - 98));
          }
          await page.screenshot({
            fullPage: !modal && !mobile,
            path: path.join(dir, key + ".png"),
          });
        }
      };
      const tab = async (k) => page.locator('[data-stats-section="' + k + '"]').click();
      for (const [width, height] of [
        [1440, 810],
        [390, 844],
        [768, 1024],
        [1024, 768],
        [320, 760],
        [3440, 1440],
      ]) {
        await page.setViewportSize({ width, height });
        for (const key of ["overview", "players", "form"]) {
          await tab(key);
          await snap(key + "-" + width);
          if (key === "players")
            assert.equal(
              await page.locator("#sx-players [data-tag]").count(),
              width <= 620 ? 6 : width <= 1024 ? 8 : 10,
            );
        }
        const el = (selector) => page.locator(selector).first();
        const click = (selector) => el(selector).click();
        const panel = "#sx-profile ";
        const info = el("#sx-form .sxRecord .sxInfo");
        await info.tap();
        assert.equal(await page.locator("dialog[open]").count(), 0);
        assert.match(await el("#sx-form .sxTip").textContent(), /RH18.*RH19|RH19.*RH18/);
        await snap("hinweis-" + width);
        await page.keyboard.press("Escape");
        assert.equal(await page.locator(".sxTip").count(), 0);
        await click("#sx-form [data-curve]");
        assert.ok((await page.locator("#sx-form circle").count()) > 4);
        await click("#sx-form [data-curve]");
        await el("#sx-form input").fill("Kein Treffer");
        assert.match(await el("#sx-form").innerText(), /Noch keine bewertbaren Spieler/);
        await snap("leer-" + width);
        await el("#sx-form input").fill("");
        await click("#sx-form [data-tag]");
        await snap("profil-" + width);
        await page.locator("#sx-profile [data-val=players]").click();
        await snap("angriffe-" + width);
        await click(panel + "[data-val=trend]");
        await snap("profil-verlauf-" + width);
        await click(panel + "[data-val=ranked]");
        await snap("profil-ranked-" + width);
        if (width === 1440) {
          const box = await el("#sx-profile").boundingBox();
          assert.ok(Math.abs((width - box.width) / 2 - box.x) < 3);
          await page.mouse.move(box.x + 80, box.y + 44);
          await page.mouse.down();
          await page.mouse.move(box.x + 180, box.y + 45, { steps: 4 });
          await page.mouse.up();
          assert.ok((await el("#sx-profile").boundingBox()).x > box.x + 60);
        }
        await page.keyboard.press("Escape");
        await page.waitForTimeout(100);
        await tab("compare");
        for (const mode of ["duel", "matrix", "rank", "period"]) {
          await click("#sx-compare [data-val=" + mode + "]");
          await snap(mode + "-" + width);
          if (mode === "duel" || mode === "rank") {
            const names = () => page.locator("#sx-compare [data-tag]").allTextContents();
            const before = await names();
            assert.equal(before.length, 2);
            await click("#sx-compare [data-action=swap]");
            assert.deepEqual(await names(), before.reverse());
            await click("#sx-compare [data-pick=a]");
            assert.equal(await page.locator("#sx-compare [data-select]").count(), 5);
            await el("#sx-compare input").fill("a");
            await click("#sx-compare [data-select]");
            const selected = await names();
            await click("#sx-compare [data-tag]");
            await click(panel + "[data-action=close]");
            await page.waitForTimeout(75);
            assert.deepEqual(await names(), selected);
          }
          if (mode === "matrix") {
            await click("#sx-compare [data-cell]");
            assert.ok(await el("#sx-compare [data-war]").isVisible());
            await click("#sx-compare [data-cell]");
          }
        }
        await tab("history");
        await click("#sx-history [data-val=curve]");
        const dot = el("#sx-history circle");
        await dot.focus();
        await page.keyboard.press("Enter");
        assert.match(await el("#sx-history output").textContent(), /AG/);
        assert.ok(await el("#sx-history output button[data-war]").isVisible());
        await snap("verlauf-" + width);
        await click("#sx-history [data-val=archive]");
        await click("#sx-history [data-val=normal]");
        await snap("cw-" + width);
        const resultFilter = el("#sx-history [data-field=result]");
        await resultFilter.selectOption("win");
        assert.equal(await page.locator("#sx-history [data-war]").count(), 1);
        await resultFilter.selectOption("");
        await click("#sx-history [data-val=cwl]");
        await snap("cwl-" + width);
        await click("#sx-history [data-run]");
        await snap("saison-" + width);
        if (width === 1440) assert.equal(await page.evaluate(() => window.reports), 0);
        await click(panel + "[data-war]");
        for (const view of ["score", "line", "log"]) {
          await click(panel + "[data-val=" + view + "]");
          await snap("bericht-" + view + "-" + width);
          if (view === "line") {
            await click(panel + "[data-val=enemy]");
            assert.equal(await page.locator("#sx-profile .sxEvent [data-tag]").count(), 1);
            await click(panel + "[data-val=own]");
          }
        }
        if(width===1440){
          await page.evaluate(()=>{window.staleWar=true;document.querySelector("#statsRefresh").click()});
          await page.locator('#statsReadStatus[data-state=error]').waitFor();
          assert.match(await page.locator("#statsReadStatus").textContent(),/Kriegsbericht/);
          assert.ok(await el(panel+".sxEvent").isVisible());
          await page.evaluate(()=>{window.staleWar=false;document.querySelector("#statsRefresh").click()});
          await page.locator('#statsReadStatus[data-state=status]').waitFor();
        }
        await click(panel + ".sxEvent [data-tag]");
        await click(panel + "[data-action=back]");
        await el(panel + ".sxEvent").waitFor();
        await page.goBack();
        await el(panel + "[data-war]").waitFor();
        await click(panel + "[data-action=close]");
        await page.waitForTimeout(100);
        await tab("ranked");
        await el("[data-ranked-action=player]").waitFor();
        await snap("ranked-" + width);
        const rankedWidth = (await el("#statsRanked").boundingBox()).width;
        await tab("overview");
        assert.ok(Math.abs((await el("[data-stats-panel=overview]").boundingBox()).width - rankedWidth) < 3);
        await page.waitForTimeout(50);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await tab("overview");
      const group=page.locator("#sx-rank select");
      assert.equal(await group.locator("option").count(),2);
      await page.locator('#sx-rank details[data-ranked-details="performance"] summary').click();
      await group.selectOption({index:1});
      assert.match(await page.locator("#sx-rank .sxRankBasis").first().innerText(),/Liga 31.*6 Spieler/);
      const reads=await page.evaluate(()=>window.rankReads);
      await page.evaluate(()=>{document.querySelector("#statsRefresh").click();document.querySelector("#statsRefresh").click()});
      await page.waitForFunction(()=>document.querySelector("#statsReadStatus")?.textContent.includes("Ranked geprüft"));
      assert.equal(await page.evaluate(()=>window.rankReads),reads+1);
      assert.match(await page.locator("#sx-rank .sxRankBasis").first().innerText(),/Liga 31/);
      await tab("players");
      await page.locator("#sx-players [data-page='2']").first().click();
      const first = page.locator("#sx-players [data-tag]").first(),
        tag = await first.getAttribute("data-tag");
      await page.locator("#sx-players [data-page='1']").last().click();
      await page.locator("#sx-players [data-page='2']").last().click();
      assert.equal(await first.getAttribute("data-tag"), tag);
      await first.click();
      await page.evaluate(()=>document.querySelector("#statsRefresh").click());
      await page.locator('#statsReadStatus[data-state=status]').waitFor();
      await page.evaluate(() => window.statsTest.load(true));
      assert.ok(await page.locator("#sx-profile").isVisible());
      await page.goBack();
      await page.waitForTimeout(100);
      assert.equal(await page.locator("#sx-profile").isVisible(), false);
      assert.equal(await first.getAttribute("data-tag"), tag);
      await page.locator("#sx-players input[type=search]").fill("Nova");
      assert.equal(await page.locator("#sx-players [data-tag]").count(), 1);
      await page.locator("#sx-players [data-action=filter]").click();
      for (const [field, values] of Object.entries({
        match: ["same", "up", "down", "plus", ""],
        membership: ["former", "current", ""],
        th: ["18", "19", ""],
        period: ["90", "180", "365", "all", "last", "30"],
        sort: ["hitRate", "threes", "averageStars", "missedKnown", "th", "destruction"],
      })) {
        for (const value of values)
          await page.locator("#sx-players [data-field=" + field + "]").selectOption(value);
      }
      for (const theme of ["light", "dark", "cyber", "cyberlight", "arena"]) {
        await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
        await snap("filter-" + theme);
      }
      await page.evaluate(async () => {
        const { createActivityCampaignView } = await import("./cwl-activity-campaign-view.mjs");
        document.querySelector("#view-stats").classList.remove("active");
        document.querySelector("#view-activity-goldpass").classList.add("active");
        const root = document.querySelector("#activityGoldpassContent");
        window.writes = [];
        const v = createActivityCampaignView({
          root,
          getContext: () => ({ owner: true, clanId: "A", clanTag: "#8PYL", session: 1 }),
          api: async (req) => {
            if (req.action !== "list") window.writes.push(req);
            return [];
          },
          raidAvailable: true,
          timedAvailable: true,
          today: () => "2026-12-11",
          clock: () => new Date("2026-12-11T10:30Z"),
        });
        v.open();
      });
      await page.setViewportSize({ width: 1024, height: 970 });
      await page.getByText("Neue Verlosung", { exact: true }).click();
      await page.locator("#activityGoldpassContent input[type=date]").last().fill("2026-12-28");
      await snap("raid-moeglich");
      assert.match(await page.locator("#activityGoldpassContent").innerText(), /Maximal 3 Raid/);
      await page.locator("#activityGoldpassContent input[type=date]").last().fill("2026-12-13");
      await snap("raid-unmoeglich");
      assert.match(await page.locator("#activityGoldpassContent").innerText(), /unerreichbar/);
      await page.getByText("Verlosung anlegen", { exact: true }).click();
      assert.equal(await page.evaluate(() => window.writes.length), 0);
      await page.locator("#activityGoldpassContent input[type=date]").last().fill("2026-12-28");
      await page.locator("#activityGoldpassContent input[type=date]").first().fill("2026-12-13");
      await page.getByText("Ziele", { exact: true }).first().click();
      await page.locator('[aria-label="Mindestziel Vollständige Raid-Wochenenden"]').fill("3");
      await page.locator('[aria-label="Mindestziel Vollständige Raid-Wochenenden"]').blur();
      page.once("dialog", (d) => d.dismiss());
      await page.getByText("Verlosung anlegen", { exact: true }).click();
      assert.equal(await page.evaluate(() => window.writes.length), 0);
      page.once("dialog", (d) => d.accept());
      await page.getByText("Verlosung anlegen", { exact: true }).click();
      assert.equal(await page.evaluate(() => window.writes[0]?.decisions?.confirmLateRaid), true);
      assert.deepEqual(errors, []);
    } finally {
      await b.close();
    }
  },
);
