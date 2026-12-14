const { test } = require("node:test");
const assert = require("node:assert/strict");
const analysis = () => import("../cwl-stats-analysis.mjs"),
  archive = () => import("../cwl-stats-archive.mjs");
const day = 86400000,
  now = Date.parse("2026-12-12T10:00:00Z");
for (const days of [30, 90, 180]) {
  test("Two relative " + days + " day windows share no boundary attack", async () => {
    const { relative } = await analysis();
    const [a, b] = relative(
      [0, day * days, day * days + 1, 2 * day * days, 2 * day * days + 1, -1].map((age, i) => ({
        time: now - age,
        stars: i % 4,
      })),
      now,
      days,
    );
    assert.equal(
      a.reduce((s, g) => s + g.n, 0),
      2,
    );
    assert.equal(
      b.reduce((s, g) => s + g.n, 0),
      2,
    );
    assert.equal(a[0].averageStars, 1);
    assert.equal(b.at(-1).averageStars, 2);
    assert.equal(a[0].t, b[0].t);
    assert.equal(a[0].actual - b[0].actual, days * day);
  });
}
test("Duel samples separate modes, tournaments and limits; player tags cannot repeat", async () => {
  const { cohorts } = await analysis();
  const make = (tag, mode = "ranked", seasonId = "1796619600", limit = 18) => ({
    player_tag: tag,
    summary: { seasonId, mode, attack: { count: 7, limit } },
  });
  const rows = [
    make("#PYL2"),
    make("#PYL2"),
    make("#PYL8"),
    make("#PYL0", "legend_modified"),
    make("#PYL9", "legend1"),
    make("#PYLV", "unknown"),
    make("#PYLG", "ranked", "1796619600", 22),
    make("#PYLU", "ranked", "2026-11-01"),
  ];
  const groups = cohorts(rows, { current: new Map(), members: new Set() });
  assert.equal(groups.length, 5);
  assert.deepEqual(
    groups.map((g) => g.players.length),
    [2, 1, 1, 1, 1],
  );
  assert.doesNotMatch(groups[0].label, /1796619600/);
});
test("Profile displays localized league and dates without epoch or unknown IDs", async () => {
  const { league, tournament } = await analysis();
  assert.equal(league({ tierName: "Electro League 33" }), "Elektro-Liga 33");
  assert.match(tournament({ seasonId: "1796619600", mode: "ranked" }), /2026/);
  assert.doesNotMatch(tournament({ seasonId: "secret" }), /secret/);
});
test("Aggregation counts individual attacks, partial star success and missing values", async () => {
  const { aggregate } = await analysis();
  assert.equal(aggregate([]).hitRate, null);
  const g = aggregate([{ stars: 3 }, ...Array(9).fill({ stars: 1 })]);
  assert.equal(g.hitRate, 10);
  assert.equal(g.averageStars, 1.2);
});
const war = {
  clan_id: "A",
  war_key: "cwl:#PYL8",
  updated_at: "v1",
  started_at: "2026-12-03T12:00Z",
  war_type: "cwl",
  finalized: true,
};
function query(row) {
  const calls = [];
  const sb = {
    from(t) {
      calls.push(t);
      return this;
    },
    select(columns) {
      calls.push(columns);
      return this;
    },
    eq(k, v) {
      calls.push([k, v]);
      return this;
    },
    maybeSingle() {
      return { data: row };
    },
  };
  return { sb, calls };
}
test("Single report reads are bound to clan and exact war key", async () => {
  const { readReport } = await archive(),
    { sb, calls } = query({ ...war, report: { version: 1 } });
  assert.deepEqual(await readReport(sb, "A", war), { version: 1 });
  assert.deepEqual(calls.slice(2), [
    ["clan_id", "A"],
    ["war_key", war.war_key],
  ]);
});
for (const delta of [{ clan_id: "B" }, { updated_at: "v2" }, { war_key: "other" }]) {
  test("Reject mismatched report " + Object.keys(delta)[0], async () => {
    const { readReport } = await archive();
    await assert.rejects(readReport(query({ ...war, ...delta }).sb, "A", war), /snapshot/);
  });
}
test("Old war with no report remains unknown", async () => {
  const { readReport } = await archive();
  assert.equal(await readReport(query(war).sb, "A", war), null);
});
test("CWL exact war tag and side join; no month-only link or fabricated seven days", async () => {
  const { archiveModel } = await archive();
  const a = { tag: "#PYL2", name: "Team A", stars: 32, destructionPercentage: 98 },
    b = { tag: "#PYL9", name: "Team B", stars: 32, destructionPercentage: 99 };
  const match = { available: true, warTag: "#PYL8", clan: a, opponent: b, state: "warEnded", teamSize: 15 };
  const group = {
    clan_tag: b.tag,
    season: "2026-12",
    group_json: { clanTag: b.tag, season: "2026-12", clans: [a, b], rounds: [{ day: 4, matches: [match] }] },
  };
  const wars = [war, { ...war, war_key: "cwl:#PYLV", started_at: "2026-12-04T12:00Z" }];
  const result = archiveModel(wars, [group], b.tag);
  assert.equal(result.runs.length, 2);
  assert.equal(result.runs[1].wars.length, 1);
  assert.equal(result.runs[1].own.stars, 42);
  assert.equal(result.runs[1].group.complete, false);
  assert.equal(result.lookup.get(war.war_key).result, "win");
  assert.equal(result.lookup.get(war.war_key).info.day, 4);
  assert.equal(result.runs[0].group, undefined);
  assert.equal(archiveModel(wars, [group], a.tag).lookup.get(war.war_key).result, null);
  match.state = "inWar";
  assert.equal(archiveModel(wars, [group], b.tag).lookup.get(war.war_key).result, null);
});
test("Missing results are never labeled as draws; old API and log data stay distinct", async () => {
  const { archiveModel } = await archive();
  const s = archiveModel([war]);
  assert.equal(s.lookup.get(war.war_key).result, null);
  assert.equal(s.runs[0].inferred, true);
});

test("Only a complete final report or a confirmed result counts, conflicts stay visible",async()=>{
 const {archiveModel,scoreOutcome}=await archive();
 for(const [a,b,x,y,want] of [[11,10,75,90,"win"],[10,11,90,75,"loss"],[10,10,87.1,87,"win"],
  [10,10,87,87.1,"loss"],[10,10,87,87,"draw"],[10,10,null,87,null],[10,10,101,87,null],[16,10,100,87,null]])
  assert.equal(scoreOutcome(5,a,b,x,y),want);
 const base={...war,war_type:"normal",source:"api",report_version:1,war_state:"warEnded",team_size:5,
  ours:10,theirs:10,own_pct:81,enemy_pct:82};
 const check=patch=>archiveModel([{...base,...patch}]).all[0];
 assert.equal(check({}).result,"loss");
 for(const bad of [{war_state:"inWar"},{finalized:false,result:"win"},{theirs:null},{enemy_pct:null},{report_version:null},{source:"import"}])
  assert.equal(check(bad).result,null);
 const clash=check({result:"win"});
 assert.equal(clash.result,"win");
 assert.ok(clash.conflict);
 assert.equal(archiveModel([base],[],null,[{importKey:base.war_key}]).all[0].result,null);
});

test("Two June 2026 CWLs remain separate with stable chronological labels",async()=>{
 const {archiveModel}=await archive();
 const wars=[4,19].flatMap(d=>Array.from({length:7},(_,i)=>({...war,war_key:"cwl:"+ (d+i),
   started_at:new Date(Date.UTC(2026,5,d+i,12)).toISOString()})));
 const {runs}=archiveModel(wars);
 assert.deepEqual(runs.map(r=>[r.sequence,r.days,r.from,r.to]),[
  [2,7,"2026-06-19","2026-06-25"],[1,7,"2026-06-04","2026-06-10"]]);
 assert.notEqual(runs[0].id,runs[1].id);
});

test("Offline CW preview takes the best hit per base and refuses incomplete or mixed logs",async()=>{
 const {previewWarScore}=await import("../scripts/preview-war-score.mjs");
 const hit=(attacker,defender,slot,stars,destruction)=>({attacker,defender,slot,stars,destruction});
 const own={warKey:"a",complete:true,lineup:["A","B"],used:3,
  hits:[hit("A","X",1,2,60),hit("B","X",1,2,80),hit("A","Y",2,1,55)]};
 const enemy={warKey:"a",complete:true,lineup:["X","Y"],used:1,hits:[hit("X","A",1,3,100)]};
 const w={key:"a",type:"normal",finalized:true,teamSize:2,own,enemy};
 assert.deepEqual(previewWarScore(w),{own:{stars:3,destruction:67.5},enemy:{stars:3,destruction:50},result:"win"});
 for(const bad of [{enemy:null},{enemy:{...enemy,complete:false}},{enemy:{...enemy,used:2}},
   {enemy:{...enemy,warKey:"b"}},{type:"cwl"},{conflict:true},{result:"loss"},
   {own:{...own,hits:[own.hits[0],own.hits[0],own.hits[2]]}}])
  assert.equal(previewWarScore({...w,...bad}),null);
});
