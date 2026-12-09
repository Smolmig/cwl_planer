"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const load=()=>import("../cwl-activity-raffle-core.mjs");
const player="#2PYL";
const battle=(mode="RANKED",timestamp="20261125T183001.000Z",extra={})=>({battleType:mode,battleTimestamp:timestamp,attack:true,stars:3,destructionPercentage:100,opponentPlayerTag:"#8PYL",...extra});
test("Battle modes stay distinct; replay and defense cannot add attacks",async()=>{
 const {normalizeBattleLog}=await load();
 const result=normalizeBattleLog(player,[battle(),battle(),battle("HOME_VILLAGE"),battle("LEGEND"),battle("RANKED","20261125T183002.000Z",{attack:false}),battle("UNKNOWN"),battle("RANKED","20261131T183001.000Z")]);
 assert.equal(result.records.length,3);assert.equal(result.defenses,1);assert.equal(result.rejected,2);assert.equal(result.coverage,"unknown");
 assert.deepEqual(result.records.map(x=>x.mode),["HOME_VILLAGE","LEGEND","RANKED"]);
 assert.ok(result.records.every(x=>x.timestamp==="2026-11-25T18:30:01.000Z"));
});
test("Contradictory records and malformed attacks are not counted",async()=>{
 const {normalizeBattleLog}=await load();
 const result=normalizeBattleLog(player,[battle(),battle("RANKED","20261125T183001.000Z",{stars:2}),battle(),
  battle("RANKED","20261125T183002.000Z",{attack:undefined}),battle("HOME_VILLAGE","2026-11-25T18:31:00Z",{opponentPlayerTag:null,stars:0,destructionPercentage:0})]);
 assert.equal(result.records.length,1);assert.equal(result.records[0].stars,0);assert.equal(result.ambiguous,1);assert.equal(result.rejected,1);
});
test("Incomplete counts qualify only when their proven lower bound meets the rule",async()=>{
 const {evaluateActivityRequirement:check}=await load();
 const r={metric:"donations",minimum:3500};
 assert.equal(check(r,{donations:{value:3600,coverage:"lower_bound"}}).status,"met");
 assert.equal(check(r,{donations:{value:3000,coverage:"lower_bound"}}).status,"unknown");
 assert.equal(check(r,{donations:{value:3000,coverage:"complete"}}).status,"unmet");
 assert.equal(check(r,{}).status,"unknown");
 assert.equal(check({metric:"rankedParticipationPct",minimum:90},{rankedParticipationPct:{value:100,coverage:"lower_bound"}}).status,"unknown");
});
test("Manual participation is independent of Discord membership and unknown stays unknown",async()=>{
 const {evaluateActivityEligibility:check}=await load();
 const rules=[{metric:"cwStars",minimum:28},{metric:"discord",minimum:true},{metric:"voted",minimum:true}];
 const evidence={cwStars:{value:29,coverage:"complete"}};
 assert.equal(check(rules,evidence,{discord:true}).status,"unknown");
 assert.equal(check(rules,evidence,{discord:true,voted:false}).status,"unmet");
 assert.equal(check(rules,evidence,{discord:false,voted:true}).status,"unmet");
 assert.deepEqual(check(rules,evidence,{discord:true,voted:true}).tickets,1);
 assert.equal(check(rules,evidence,{discord:true,voted:true,organizer:true}).status,"excluded");
 assert.throws(()=>check([{metric:"cwStars",minimum:28},{metric:"cwStars",minimum:1}],evidence));
});

test("Live observed case-folded Ranked and HomeVillage types normalize without guessing other modes",async()=>{
 const {normalizeBattleLog}=await load();
 const result=normalizeBattleLog(player,[battle("Ranked"),battle("RANKED"),battle("HomeVillage"),battle("HOME_VILLAGE"),battle("rankedbattle"),battle("pvp"),battle("Ranked","20261125T183002.000Z",{attack:false})]);
 assert.deepEqual(result.records.map(x=>x.mode),["HOME_VILLAGE","RANKED"]);
 assert.equal(result.defenses,1);assert.equal(result.rejected,2);assert.equal(result.coverage,"unknown");
});
test("Missing opponent metadata cannot duplicate an attack and contradictory opponents quarantine it",async()=>{
 const {normalizeBattleLog}=await load();
 const missing=battle("Ranked",undefined,{opponentPlayerTag:null});
 const known=battle("ranked");
 for(const records of [[missing,known],[known,missing]]){
  const r=normalizeBattleLog(player,records);
  assert.equal(r.records.length,1);assert.equal(r.records[0].opponentTag,"#8PYL");
 }
 const conflict=normalizeBattleLog(player,[missing,known,battle("Ranked",undefined,{opponentPlayerTag:"#G9QL"}),known]);
 assert.equal(conflict.records.length,0);assert.equal(conflict.ambiguous,1);
});

test("Grind Multiplayer credits only own victories, Ranked still counts all offensive attempts",async()=>{
 const {projectBattleGrind,evaluateActivityRequirement}=await load();
 const range={start:"2026-11-25T18:30:00Z",end:"2026-11-25T18:40:00Z"};
 const r=projectBattleGrind(player,[
  battle("HomeVillage","20261125T183001.000Z",{stars:0,destructionPercentage:40}),
  battle("HomeVillage","20261125T183002.000Z",{stars:1,destructionPercentage:35}),
  battle("HomeVillage","20261125T183003.000Z",{stars:2,destructionPercentage:80}),
  battle("HomeVillage","20261125T183004.000Z"),
  battle("HOME_VILLAGE","20261125T183004.000Z"),
  battle("HomeVillage","20261125T183005.000Z",{attack:false}),
  battle("Ranked","20261125T183006.000Z",{stars:0,destructionPercentage:25}),
  battle("Ranked","20261125T183007.000Z"),
  battle("Legend","20261125T183008.000Z",{stars:0,destructionPercentage:0}),
  battle("HomeVillage","20261125T182959.000Z"),
  battle("HomeVillage","20261125T184000.000Z")
 ],range);
 assert.deepEqual(r.evidence,{homeAttacks:{value:3,coverage:"lower_bound"},homeStars:{value:6,coverage:"lower_bound"},homeTriples:{value:1,coverage:"lower_bound"},rankedAttacks:{value:2,coverage:"lower_bound"},rankedStars:{value:3,coverage:"lower_bound"},rankedTriples:{value:1,coverage:"lower_bound"},legendAttacks:{value:1,coverage:"lower_bound"},legendStars:{value:0,coverage:"lower_bound"}});
 assert.equal(r.excludedHomeLosses,1);assert.equal(r.defenses,1);
 assert.equal(evaluateActivityRequirement({metric:"homeAttacks",minimum:4},r.evidence).status,"unknown");
});
test("A conflicting 0-star and 1-star Multiplayer replay cannot become a win",async()=>{
 const {projectBattleGrind}=await load();
 const range={start:"2026-11-25T18:30:00Z",end:"2026-11-25T18:40:00Z"};
 const win=battle("HomeVillage",undefined,{stars:1,destructionPercentage:50});
 const loss=battle("HOME_VILLAGE",undefined,{stars:0,destructionPercentage:40});
 for(const rows of [[win,loss],[loss,win],[win,loss,win]]){
  const r=projectBattleGrind(player,rows,range);
  assert.deepEqual(r.evidence,{});assert.equal(r.counted.length,0);assert.equal(r.ambiguous,1);
 }
 assert.deepEqual(projectBattleGrind(player,[loss],range).evidence,{});
 assert.throws(()=>projectBattleGrind(player,[win],{start:range.end,end:range.start}),/invalid_battle_window/);
});
