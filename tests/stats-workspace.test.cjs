const { test } = require("node:test"),
  assert = require("node:assert/strict");
const load = () => import("../cwl-stats-workspace.mjs");
const DAY = 86400000,
  now = Date.parse("2026-12-12T12:00Z");
function fixture() {
  const wars = [],
    attacks = [],
    memberTags = ["#PYL2"],
    memberProfiles = [{ playerTag: "#PYL2", name: "Heute", townHall: 21 }];
  for (let i = 0; i < 65; i++) {
    const w = {
      war_key: "w" + i,
      war_type: "cwl",
      source: "api",
      finalized: i !== 0,
      roster_tags: memberTags,
      team_size: 1,
      missed_log_complete: true,
      started_at: new Date(now - i * DAY).toISOString(),
      league_run_id: "run" + Math.floor(i / 7),
    };
    wars.push(w);
    attacks.push({
      war_key: w.war_key,
      attacker_tag: "#PYL2",
      attacker_name: "Damals",
      attacker_th: i > 10 ? 18 : 19,
      defender_th: i === 1 ? 20 : i === 2 ? 18 : i > 10 ? 18 : 19,
      stars: i <= 30 ? 3 : 2,
      destruction: i === 3 ? null : 100,
    });
  }
  return { wars, attacks, memberTags, memberProfiles, now };
}
test("Same-month run identity, rolling inclusivity, last X, scope cache and RH comparisons", async () => {
  const { createEvidence } = await load(),
    data = createEvidence(fixture());
  assert.equal(data.performance().attacks, 30);
  assert.equal(data.performance({ period: "last", limit: 7 }).attacks, 7);
  assert.equal(data.performance({ period: "all" }).attacks, 64);
  assert.equal(data.performance({ period: "league:run0" }).attacks, 6);
  assert.equal(data.performance({ period: "league:run1" }).attacks, 7);
  assert.equal(data.performance({ type: "normal" }).attacks, 0);
  assert.equal(data.performance({ match: "plus" }).attacks, 29);
  assert.equal(data.performance({ match: "up" }).attacks, 1);
  assert.equal(data.performance({ match: "down" }).attacks, 1);
  const r = data.performance({ match: "same" }).rows[0];
  assert.equal(r.attacks, 28);
  assert.equal(r.desSamples, 27);
  assert.equal(r.destruction, 100);
  assert.equal(r.missed, 0);
  assert.equal(r.name, "Heute");
  assert.equal(r.th, 21);
  assert.equal(data.performance(), data.performance({ period: "30" }));
  assert.notEqual(createEvidence(fixture()).performance(), data.performance());
});
test("Historical equal RH survives upgrade, Wilson and reliability are identical to the existing model", async () => {
  const { createEvidence } = await load(),
    { computePlayerFormWindows } = await import("../cwl-stats-core.mjs");
  const model = fixture(),
    data = createEvidence(model),
    p = data.ranking(30, "all")[0];
  const expected = computePlayerFormWindows(model.wars, model.attacks, { ...model, asOf: now }).players[0]
    .windows[30];
  assert.deepEqual(p.windows[30], expected);
  assert.equal(p.attacks, 28);
  assert.equal(p.rhBasis.length, 2);
  assert.equal(p.th, 21);
  assert.ok(p.delta > 0 && p.formIndex < 100);
  model.wars = model.wars.slice(0, 5);
  const small = createEvidence(model).ranking(30, "all")[0];
  assert.equal(small.qualified, false);
  assert.equal(small.delta, null);
  model.wars.forEach((w) => {
    w.roster_tags = [];
    w.missed_log_complete = false;
  });
  const partial = createEvidence(model).ranking(30, "all")[0];
  // A documented CWL hit proves the personal allowance even without a roster.
  assert.equal(partial.reliability, 100);
  assert.notEqual(partial.formIndex, null);
  assert.equal(partial.qualified, false);
});
test("Former players keep known historical names; null sorting, stable highlights and page limits", async () => {
  const { createEvidence, paginate, sortRows, highlights } = await load();
  const model = fixture();
  model.memberTags = ["#PYY2"];
  const p = createEvidence(model).performance().rows[0];
  assert.ok(p.former);
  assert.equal(p.name, "Damals");
  assert.equal(highlights([p], 1).length, 0);
  const rows = Array.from({ length: 25 }, (_, i) => ({
    ...p,
    tag: "p" + i,
    former: false,
    threes: i,
    hitRate: i,
    attacks: 30,
  }));
  assert.deepEqual(highlights(rows, 88), highlights(rows, 88));
  assert.ok(highlights(rows, 88).length <= 3);
  assert.equal(paginate(rows, 9).rows.length, 1);
  assert.equal(paginate(rows, -1).page, 1);
  for (const key of ["hitRate", "threes", "averageStars", "missedKnown", "destruction", "th", "delta"]) {
    for (const asc of [true, false]) {
      const list = sortRows([{ [key]: null }, { [key]: 2 }, { [key]: 4 }], key, asc);
      assert.deepEqual(
        list.map((r) => r[key]),
        asc ? [2, 4, null] : [4, 2, null],
      );
    }
  }
});
test("All 31 projected form points match full clan evidence including missing slots and an upgrade", async () => {
  const { createEvidence, thresholds } = await load();
  const model = fixture();
  model.memberTags.push("#QYLP");
  model.attacks.push(...model.attacks.map((a) => ({ ...a, attacker_tag: "#QYLP", stars: 1 })));
  model.wars[27].missed_log_complete = false;
  model.attacks = model.attacks.filter((a) => a.war_key !== "w27" || a.attacker_tag === "#QYLP");
  model.missedEvents = [{ war_key: "w42", player_tag: "#PYL2", missed_count: 1 }];
  const data = createEvidence(model);
  for (const days of [30, 90, 180])
    for (const type of ["all", "cwl"]) {
      const curve = data.curve(days, type, "#PYL2");
      assert.equal(curve.length, 31);
      assert.equal(curve, data.curve(days, type, "#PYL2"));
      for (const point of curve) {
        const f = data.forms(days, type, (now - point.t) / DAY).find((p) => p.tag === "#PYL2");
        assert.equal(point.n, f.attacks);
        assert.equal(point.y, f.attacks >= thresholds[days][0] && !f.formProvisional ? f.formIndex : null);
      }
    }
});
test("Provisional missed evidence remains inspectable, never earns a confirmed rank", async () => {
  const { createEvidence } = await load(),
    model = fixture();
  model.wars[5].missed_log_complete = false;
  model.wars[5].war_type = "normal";
  model.attacks = model.attacks.filter((a) => a.war_key !== "w5");
  model.missedEvents = [{ war_key: "w5", player_tag: "#PYL2", missed_count: 1 }];
  const f = createEvidence(model).ranking(30, "all")[0];
  assert.ok(f.formProvisional);
  assert.ok(f.attacks >= 6);
  assert.equal(f.qualified, false);
  assert.equal(f.delta, null);
});

test("Statistics rank uses individual complete slots without a complete historical clan roster", async () => {
  const { createEvidence } = await load();
  const { computePlayerFormWindows } = await import("../cwl-stats-core.mjs");
  const tags = ["#PYL2", "#QYLP", "#PYY2", "#QYLY", "#QYLR"];
  const model = { now, memberTags: tags, wars: [], attacks: [], missedEvents: [] };
  for (let i = 1; i <= 8; i++) {
    const war_key = "partial" + i;
    model.wars.push({war_key, war_type: "normal", source: "import", finalized: true,
      team_size: 5, roster_tags: null, missed_log_complete: false,
      started_at: new Date(now - i * DAY).toISOString()});
    const add = (tag, count) => {
      for (let j = 0; j < count; j++) model.attacks.push({war_key, attacker_tag: tag,
        attacker_th: 19, defender_th: 19, stars: 3, attack_order: j + 1, destruction: 100});
    };
    add(tags[0], 2);
    add(tags[1], 1);
    add(tags[2], 1);
    add(tags[3], 2);
    add(tags[4], 2);
    model.missedEvents.push({war_key, player_tag: tags[1], missed_count: 1});
    if (i === 1) model.missedEvents.push({war_key, player_tag: tags[3], missed_count: 1});
  }
  model.wars.push({war_key:"live", war_type:"normal", source:"api", finalized:false,
    roster_tags:tags, team_size:5, missed_log_complete:false, started_at:new Date(now).toISOString()});
  model.attacks.push({war_key:"live",attacker_tag:tags[0],attacker_th:19,defender_th:19,stars:3});
  const data = createEvidence(model);
  const rows = new Map(data.ranking(30, "all").map(p => [p.tag, p]));
  assert.equal(rows.get(tags[0]).qualified, true);
  assert.equal(rows.get(tags[0]).attacks, 16);
  assert.equal(rows.get(tags[0]).reliability, 100);
  assert.equal(rows.get(tags[1]).qualified, true);
  assert.equal(rows.get(tags[1]).reliability, 50);
  assert.equal(rows.get(tags[1]).missedKnown, 8);
  assert.equal(rows.get(tags[2]).qualified, false);
  assert.equal(rows.get(tags[2]).reliability, null);
  assert.equal(rows.get(tags[3]).qualified, false);
  assert.equal(rows.get(tags[4]).qualified, true);
  assert.equal(data.curve(30, "all", tags[0]).at(-1).y, rows.get(tags[0]).formIndex);
  assert.equal(data.curve(30, "all", tags[2]).at(-1).y, null);
  const legacy = computePlayerFormWindows(model.wars, model.attacks, {
    asOf: now, windows: [30], memberTags: tags, missedEvents: model.missedEvents
  }).players.find(p => p.tag === tags[0]).windows[30];
  assert.equal(legacy.reliability, null);
});
