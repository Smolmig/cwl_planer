const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");
const html = require("fs")
  .readFileSync("cloud-app.html", "utf8")
  .match(/<section id="view-stats"[\s\S]*?(?=<section id="view-help")/)[0];
const day = 86400000;
async function fixture({ n = 18, count = 4, empty = false } = {}) {
  const dom = new JSDOM(html, { url: "https://plan.test/" });
  global.window = dom.window;
  global.document = window.document;
  const el = (s) => document.querySelector(s),
    all = (s) => [...document.querySelectorAll(s)],
    click = (s) => {
      assert.ok(el(s), s);
      el(s).click();
    };
  el("#view-stats").classList.add("active");
  const tags = ["#PYL2", "#PYL8", "#PYL9", "#PYLP"].slice(0, count);
  const wars = Array.from({ length: n }, (_, i) => ({
    war_type: i % 3 ? "normal" : "cwl",
    war_key: "k" + i,
    finalized: true,
    source: "api",
    team_size: count,
    opponent_name: "Test" + i,
    started_at: new Date(Date.now() - (i + 1) * day).toISOString(),
    missed_log_complete: true,
    roster_tags: tags,
  }));
  const attacks = empty
    ? []
    : wars.flatMap((w, i) =>
        tags.flatMap((tag, j) =>
          Array.from({ length: w.war_type === "cwl" ? 1 : 2 }, (_, k) => ({
            war_key: w.war_key,
            attacker_tag: tag,
            attacker_name: "Alt" + j,
            attack_order: k + 1,
            attacker_th: i < 6 ? 20 : 19,
            defender_th: i < 6 ? 20 : 19,
            stars: j % 2 ? 2 : 3,
            destruction: j % 2 ? 90 : 100,
          })),
        ),
      );
  const ctx = {
    clanId: "A",
    memberTags: tags,
    memberProfiles: tags.map((t, i) => ({ name: "Neu" + i, playerTag: t, townHall: 21 })),
    active: true,
    role: "viewer",
  };
  const sb = {
    from() {
      throw Error("unexpected report");
    },
  };
  const { mountStatistics } = await import("../cwl-stats-workspace.mjs");
  let section;
  const show = (t) => {
    section = t;
    view.render(t, { wars: [...wars], attacks });
  };
  const view = mountStatistics({ root: el("#view-stats"), context: () => ctx, sb, navigate: show });
  const field = (k, v) => {
    const a = el("#sx-" + section + " [data-field=" + k + "]");
    a.value = v;
    a.dispatchEvent(new window.Event(a.type === "search" ? "input" : "change", { bubbles: true }));
  };
  return { view, show, ctx, el, all, click, field, wars, attacks, sb, reload: () => show(section) };
}
test("Single statistics shell and direct import without legacy tables", async () => {
  const { el, all } = await fixture();
  assert.equal(all("[data-stats-section]").length, 6);
  assert.equal(all(".sxLegacy,#statsRows,#statsWarHistory,#statsSummary").length, 0);
  assert.ok(el("[data-stats-panel=overview] #statsImportButton"));
  assert.ok(el("#statsImportHelp #statsMissedCoverage"));
});
test("Dashboard remains 30 days after changing independent player filters", async () => {
  const { show, el, field } = await fixture({ n: 60 });
  show("overview");
  const before = el("#sx-overview").textContent;
  show("players");
  field("period", "last");
  field("limit", "2");
  assert.match(el("#sx-players .sxKpi").textContent, /Angriffe12/);
  show("overview");
  assert.equal(el("#sx-overview").textContent, before);
});
test("Unfinished API wars stay in archive only", async () => {
  const { show, wars, el, click } = await fixture({ n: 2 });
  wars[1].finalized = false;
  wars[1].war_state = "inWar";
  wars[1].end_time = new Date(Date.now() + day).toISOString();
  wars[1].result = "loss";
  show("players");
  click("#sx-players [data-val=normal]");
  assert.match(el("#sx-players").textContent, /Keine passenden/);
  show("history");
  click("#sx-history [data-val=archive]");
  assert.match(el("#sx-history").textContent, /Laufend/);
  assert.doesNotMatch(el("#sx-history [data-war]").textContent, /Niederlage/);
});
test("Current names in list, form and duel preserve historical hits", async () => {
  const { show, el, attacks } = await fixture();
  for (const key of ["players", "form", "compare"]) {
    show(key);
    assert.match(el("#sx-" + key + " [data-tag]").textContent, /Neu/);
  }
  assert.equal(attacks[0].attacker_name, "Alt0");
});
test("No data is never scored as zero form", async () => {
  const { show, all, el } = await fixture({ empty: true });
  show("form");
  assert.equal(all("#sx-form [data-tag]").length, 0);
  assert.match(el("#sx-form").textContent, /Noch keine bewertbaren Spieler/);
  show("history");
  assert.match(el("#sx-history").textContent, /Noch keine belegten Werte/);
  show("compare");
  assert.match(el("#sx-compare").textContent, /keine zwei/);
});
test("Two triples do not earn focus or a qualified rank", async () => {
  const { show, el, all } = await fixture({ n: 2 });
  show("form");
  assert.equal(all("#sx-form [data-tag]").length, 0);
  show("overview");
  assert.equal(all(".sxFocus").length, 0);
  show("players");
  assert.match(el(".sxRecord .sxInfo").dataset.note, /Kleine Stichprobe/);
});
test("Missing TH and mixed levels have distinct accessible explanations", async () => {
  const { show, el, attacks, click } = await fixture();
  attacks[0].defender_th = null;
  show("form");
  click("#sx-form .sxRecord .sxInfo");
  assert.match(el(".sxTip").textContent, /RH19|RH20/);
  assert.equal(el("dialog").open, false);
  assert.match(el('[data-tag="#PYL2"]').title, /ohne RH-Zuordnung/);
});
test("Confirmed 65/35 score and rolling samples survive filter change", async () => {
  const { show, el, click, field } = await fixture();
  show("form");
  field("period", "90");
  click("#sx-form [data-curve]");
  assert.ok(el("#sx-form circle").dataset.note.includes("AG"));
  click("#sx-form [data-val=cwl]");
  assert.match(el("#sx-form").textContent, /Noch keine bewertbaren Spieler/);
});
test("Duel sides stay assigned after an attack update", async () => {
  const { show, click, all, reload, attacks } = await fixture();
  show("compare");
  click("[data-action=swap]");
  const chosen = () => all("#sx-compare [data-tag]").map((b) => b.dataset.tag);
  const first = chosen();
  assert.equal(new Set(first).size, 2);
  attacks[0].stars = 1;
  reload();
  assert.deepEqual(chosen(), first);
  assert.match(all(".sxMirror")[0].textContent, /100 %|96,?\d* %|97 %/);
});
test("Matrix drilldown follows historical TH rather than today's roster", async () => {
  const { show, click, el, reload, attacks } = await fixture();
  show("compare");
  click("[data-val=matrix]");
  click('[data-cell="20-20"]');
  assert.ok(!el('[data-cell="21-21"]'));
  assert.ok(el("[data-war]"));
  attacks[0].stars = 0;
  reload();
  assert.equal(el('[data-cell="20-20"]').getAttribute("aria-pressed"), "true");
});
test("Archive result filtering ignores unknown wars and respects current opponent search", async () => {
  const { show, click, el, field, wars, all, reload } = await fixture();
  wars[1].result = "win";
  show("history");
  click("[data-val=archive]");
  field("result", "win");
  assert.equal(all("[data-war]").length, 1);
  field("search", "Other");
  assert.equal(all("[data-war]").length, 0);
  reload();
  assert.equal(el("[data-field=search]").value, "Other");
});
test("Thousand-hit history stays paginated and single reports lazy", async () => {
  const { show, all, click, el, attacks, sb } = await fixture({ n: 200 });
  let reads = 0;
  sb.from = () => {
    reads++;
    throw Error("offline");
  };
  assert.ok(attacks.length > 1000);
  show("history");
  click("[data-val=archive]");
  assert.equal(reads, 0);
  assert.ok(all("[data-war]").length <= 10);
  click("[data-war]");
  await new Promise((r) => setImmediate(r));
  assert.equal(reads, 1);
  assert.match(el("dialog").textContent, /nicht abrufbar/);
  click("[data-val=log]");
  assert.ok(all(".sxEvent").length <= 10);
});
test("Linked player buttons and current RH are scoped to one dialog", async () => {
  const { show, el, click } = await fixture();
  show("form");
  click("[data-tag]");
  assert.equal(
    el("dialog [data-linked-player]").dataset.linkedPlayer,
    el("dialog [data-current-profile]").dataset.currentProfile,
  );
});
test("Member filter and full-text tag search preserve input position across refresh", async () => {
  const { show, field, el, reload, all } = await fixture();
  show("players");
  el("[data-field=search]").focus();
  field("search", "pyl8");
  reload();
  assert.equal(document.activeElement.value, "pyl8");
  assert.equal(all("[data-tag]").length, 1);
});
test("No fake stars, official result or opponents in historical reports", async () => {
  const { show, click, el } = await fixture();
  show("history");
  click("[data-val=archive]");
  click("[data-war]");
  assert.match(el("dialog").textContent, /Ergebnis nicht erfasst/);
  assert.doesNotMatch(el("dialog").textContent, /Laufend|Unentschieden|Niederlage|Sieg/);
  click("[data-val=line]");
  click("[data-val=enemy]");
  assert.match(el("dialog").textContent, /Keine Aufstellung belegt/);
});
test("Chart has Austrian dates and no zero-valued gap points", async () => {
  const { statsUI } = await import("../cwl-stats-workspace.mjs");
  const plot = statsUI.chart([
    {
      label: "CWL",
      values: [
        { t: Date.UTC(2026, 1, 1), y: 50, n: 2 },
        { t: Date.UTC(2026, 2, 2), y: 75, n: 4 },
      ],
    },
  ]);
  assert.equal((plot.match(/<circle/g) || []).length, 2);
  assert.match(plot, /stroke-dasharray/);
  assert.match(plot, /01.02.26/);
  assert.match(plot, /02.03.26/);
});

test("Unconfirmed old snapshots cannot be displayed as live wars or official results", async () => {
  const { show, wars, el, click } = await fixture({ n: 2 });
  Object.assign(wars[1], {
    finalized: false,
    war_state: "inWar",
    end_time: new Date(Date.now() - day).toISOString(),
    result: "loss",
  });
  show("history");
  click("[data-val=archive]");
  assert.match(el("#sx-history [data-war]").textContent, /Abschluss offen/);
  assert.doesNotMatch(el("#sx-history [data-war]").textContent, /Laufend|Niederlage/);
});
