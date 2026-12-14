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

test("Exact tier and both limits gate comparisons. Each metric uses its own observed sample",async()=>{
 const {cohorts,rankedSamples}=await analysis();
 const make=(tag,tierId,limit,count,rate)=>({player_tag:tag,summary:{
  mode:"legend_modified",seasonId:"2026-12-07",tierId,
  attack:{limit,count,tripleSamples:count,tripleRate:rate,starSamples:1,averageStars:2},
  defense:{limit,count:1,creditEntries:4,destructionSamples:1,averageDestruction:70}
 }});
 const groups=cohorts([make("#PYL2",33,12,1,1),make("#PYL8",33,12,9,0),
  make("#PYL9",32,12,1,1),make("#PYL0",33,null,2,1)],{current:new Map(),members:new Set()});
 assert.equal(groups.length,3);
 assert.equal(groups.filter(g=>g.comparable).length,2);
 const a=rankedSamples(groups[0].players,"attack"),d=rankedSamples(groups[0].players,"defense");
 assert.deepEqual(a.rate,{value:.1,n:10});
 assert.equal(a.stars.n,2);
 assert.equal(d.count,2);
 assert.equal(d.rate.value,null);
 assert.equal(d.destruction.value,70);
 assert.equal(rankedSamples([],"attack").count,null);
});

test("Revision adapter deduplicates reads, ignores hidden and obsolete results and retries after errors",async()=>{
 const {watchStats}=await import("../cwl-stats-revision.mjs");
 let scope={clanId:"A",wars:"1",ranked:"1"},show=true,next=scope,timer,reads=0,errors=0;
 const changes=[];
 const w=watchStats({read:()=>{reads++;return next},current:()=>scope,visible:()=>show,
   apply:(keys,valid)=>{if(valid())changes.push(keys)},onError:()=>errors++,
   clock:{setTimeout:(_,ms)=>timer=ms,clearTimeout:()=>timer=null}});
 await Promise.all([w.check(),w.check()]);
 assert.equal(reads,1); assert.equal(timer,60000); assert.deepEqual(changes,[]);
 next={...scope,ranked:"2"};await w.check();
 assert.deepEqual(changes,[["ranked"]]);
 next=null;await w.check();assert.equal(errors,1);
 next={...scope,wars:"2"};const p=w.check();scope={...scope,clanId:"B"};await p;
 assert.equal(changes.length,1);w.stop();show=false;await w.check();
 assert.equal(timer,null);assert.equal(reads,4);
});
