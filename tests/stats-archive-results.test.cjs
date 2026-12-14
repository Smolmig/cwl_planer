const { test } = require("node:test");
const assert = require("node:assert/strict");
const archive = () => import("../cwl-stats-archive.mjs");
const war={war_key:"fixture",war_type:"cwl",started_at:"2026-12-03T12:00Z",finalized:true};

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
 assert.equal(clash.result,null);
 assert.ok(clash.conflict);
 assert.equal(check({ours:11,own_pct:null,enemy_pct:null}).result,"win");
 assert.equal(check({theirs:11,own_pct:null,enemy_pct:82}).result,"loss");
 assert.equal(check({ours:11,own_pct:null,enemy_pct:null,result:"loss"}).result,null);
 assert.equal(check({ours:11,own_pct:null,enemy_pct:null,result:"win"}).result,"win");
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

 test("Different final stars decide without destruction; missing or invalid evidence stays unknown",async()=>{
 const {scoreOutcome}=await archive();
 for(const [a,b,x,y,want] of [[42,39,null,null,"win"],[39,42,undefined,95,"loss"],[42,39,80,null,"win"],[42,42,98,95,"win"],[42,42,98,98,"draw"],[42,42,null,95,null],[null,42,90,90,null],[46,42,null,null,null],[42,39,101,95,null]])
  assert.equal(scoreOutcome(15,a,b,x,y),want,JSON.stringify([a,b,x,y]));
});
