"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const load=()=>import("../supabase/functions/coc-stats-collector/collector-grind-activity-sources.mjs");
const clan="#2PYL",player="#G9QL",member={tag:player,attacks:6,attackLimit:5,bonusAttackLimit:1,capitalResourcesLooted:12000};
const raid={state:"ended",startTime:"20261204T070000.000Z",endTime:"20261207T070000.000Z",totalAttacks:6,members:[member]};
test("raid capture keeps distinct reconciled variants and ignores repeats, open or invalid evidence",async()=>{
 const {raidObservationBatch,raidObservationSummary}=await load();
 const conflict={...raid,members:[{...member,capitalResourcesLooted:13000}]};
 const payload={items:[raid,raid,conflict,{...raid,state:"ongoing"},{...raid,totalAttacks:7}]};
 const r=raidObservationBatch(clan,payload);
 assert.equal(r.observations.length,2);
 assert.equal(r.observations[0].members[0].baseLimit,5);
 assert.equal(r.observations[0].members[0].bonusLimit,1);
 assert.deepEqual(r.issues,["ongoing_season","attack_total_unreconciled","conflicting_season"]);
 const summary=raidObservationSummary(clan,payload);
 assert.equal(summary.reconciledSeasons,0);assert.equal(summary.conflictingSeasons,1);
 assert.equal(JSON.stringify(summary).includes(player),false);
 assert.equal(JSON.stringify(summary).includes(clan),false);
 assert.equal(raidObservationBatch(clan,{items:Array(11).fill(raid)}).observations.length,0);
});

test("Ongoing reconciled individual attacks are preview only, even at 6/6",async()=>{
 const {liveRaidPreview,raidObservationBatch}=await import("../supabase/functions/coc-stats-collector/collector-grind-activity-sources.mjs");
 for(const attacks of [2,4,6]){
  const item={state:"ongoing",startTime:"20261211T070000.000Z",endTime:"20261214T070000.000Z",totalAttacks:attacks,
   members:[{tag:"#PYY",attacks,attackLimit:5,bonusAttackLimit:1,capitalResourcesLooted:12}]};
  const preview=()=>liveRaidPreview("#PYY",{items:[item]},Date.parse("2026-12-12T08:00Z"));
  assert.equal(preview().members[0].attacks,attacks);assert.equal(preview().members[0].limit,6);
  assert.equal(raidObservationBatch("#PYY",{items:[item]}).observations.length,0);
  item.totalAttacks++;assert.equal(preview(),null);
 }
});
