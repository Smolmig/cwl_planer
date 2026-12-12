const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const { chromium, webkit } = require("playwright"),
  engine = process.env.CWL_TEST_BROWSER === "webkit" ? webkit : chromium;
test(
  "Statistics dashboard, paging, filters, profile return, refresh, themes and raid forecast",
  { timeout: 120000 },
  async () => {
    const b = await engine.launch({ headless: true });
    try {
      const page = await b.newPage({ serviceWorkers: "block" }),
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
        }));
        const attacks = wars.flatMap((w, i) =>
          members.flatMap((m, j) =>
            Array.from({ length: w.war_type === "cwl" ? 1 : 2 }, (_, k) => {
              const th = i > 12 && j % 3 === 0 ? 18 : m.townHall,
                stars = (j * 7 + i * 3 + k) % 13 < (i % 4) + (j % 5) ? 2 : 3;
              return {
                war_key: w.war_key,
                attacker_tag: m.playerTag,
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
        const sb = {
          rpc: async () => ({
            data: {
              rows: members.map((m, i) => ({
                active: true,
                player_tag: m.playerTag,
                summary: {
                  name: m.name,
                  mode: "ranked",
                  seasonId: "2026-12-07",
                  tierName: "Liga 32",
                  totalTrophies: 100 + i,
                  attack: { count: 8 },
                  defense: { count: 6 },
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
              eq() {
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
        await page.waitForTimeout(100);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(overflow <= 2, key + " overflow " + overflow);
        if (process.env.CWL_UX_SCREENSHOTS) {
          const dir = process.env.CWL_UX_SCREENSHOTS;
          fs.mkdirSync(dir, { recursive: true });
          await page.screenshot({ path: path.join(dir, key + ".png") });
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
          if (key === "players") assert.equal(await page.locator("#sx-players [data-tag]").count(), 12);
        }
        await page.locator("#sx-form [data-tag]").first().click();
        await snap("profil-" + width);
        await page.locator("#sx-profile [data-val=players]").click();
        await snap("angriffe-" + width);
        await page.locator("#sx-profile [data-action=close]").click();
        await page.waitForTimeout(50);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await tab("players");
      await page.locator("#sx-players [data-page='2']").click();
      const first = page.locator("#sx-players [data-tag]").first(),
        tag = await first.getAttribute("data-tag");
      await first.click();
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
