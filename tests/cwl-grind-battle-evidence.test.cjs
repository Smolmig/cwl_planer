"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const load=()=>import("../cwl-grind-battle-evidence.mjs");
const player="#G9QL",clan="#2PYL",other="#J9QL";
const ts=n=>"2026-12-10T"+String(n).padStart(2,"0")+":00:00.000Z";
const item=(n,stars=3,mode="ranked",extra={})=>({attack:true,battleTimestamp:ts(n),battleType:mode,stars,destructionPercentage:stars===3?100:45,...extra});
const membership=(start,end)=>({playerTag:player,clanTag:clan,start:ts(start),end:ts(end)});
test("bounded battle batch requires verified identity, accepts observed modes, excludes defense and future",async()=>{
 const {battleObservationBatch:b}=await load();
 assert.throws(()=>b(player,other,[],ts(12)),/unverified/);
 const r=b(player,player,{items:[item(1),item(1),item(2,0,"homeVillage"),item(3,3,"ranked",{attack:false}),item(13),item(4,3,"unknown")]},ts(12));
 assert.equal(r.observations.length,2);assert.equal(r.defenses,1);assert.equal(r.rejected,2);
 assert.equal(b(player,player,Array(201).fill(item(1)),ts(12)).issues[0],"battle_batch_too_large");
 assert.equal(b(player,player,{},ts(12)).coverage,"unknown");
});
test("overlapping polls are idempotent and optional opponent enrichment is not another battle",async()=>{
 const {battleObservationBatch:b,reconcileBattleObservations:r}=await load();
 const a=b(player,player,[item(1),item(2)],ts(3)).observations;
 const c=b(player,player,[item(2,3,"ranked",{opponentPlayerTag:other}),item(3)],ts(4)).observations;
 const result=r(player,[...c,...a,...a]);assert.equal(result.records.length,3);
 assert.equal(result.records[1].opponentTag,other);assert.deepEqual(result.conflicts,[]);
 assert.deepEqual(r(player,[...a,...c]),result);
});
test("conflicting historical variants stay quarantined after retries including mode collisions",async()=>{
 const {battleObservationBatch:b,reconcileBattleObservations:r}=await load();
 const a=b(player,player,[item(1),item(1,2),item(2),item(2,3,"homeVillage"),item(3)],ts(4)).observations;
 const c=b(player,player,[item(1),item(2),item(3)],ts(5)).observations;
 const result=r(player,[...a,...c,...c]);assert.equal(result.records.length,1);assert.equal(result.conflicts.length,2);
 assert.throws(()=>r(other,a),/invalid_battle_observation/);
});
test("scope uses explicit intervals, leaves gaps and missing evidence unknown, and counts only home wins",async()=>{
 const {battleObservationBatch:b,scopedBattleProgress:p}=await load();
 const observations=b(player,player,[item(0),item(1,0),item(2,0,"homeVillage"),item(3,1,"homeVillage"),item(4),item(5),item(6,3,"homeVillage"),item(7)],ts(8)).observations;
 const args={clanTag:clan,playerTag:player,window:{start:ts(1),end:ts(7)},observations};
 assert.deepEqual(p(args).evidence,{});
 const result=p({...args,membershipIntervals:[membership(1,4),membership(5,7)]});
 assert.equal(result.evidence.rankedAttacks.value,2);assert.equal(result.evidence.rankedStars.value,3);
 assert.equal(result.evidence.homeAttacks.value,2);assert.equal(result.evidence.homeStars.value,4);
 assert.equal(result.excludedHomeLosses,1);assert.equal(result.unscoped,1);
 assert.equal(result.evidence.rankedParticipationPct,undefined);assert.equal(result.coverage,"unknown");
 assert.throws(()=>p({...args,membershipIntervals:[{...membership(1,4),clanTag:other}]}),/invalid_membership_scope/);
});
test("same-time conflicts in a campaign are visible, and do not manufacture a zero",async()=>{
 const {battleObservationBatch:b,scopedBattleProgress:p}=await load();
 const observations=b(player,player,[item(2,0,"homeVillage"),item(2,1,"homeVillage")],ts(3)).observations;
 const result=p({clanTag:clan,playerTag:player,window:{start:ts(1),end:ts(3)},observations,membershipIntervals:[membership(1,3)]});
 assert.equal(result.conflicts,1);assert.deepEqual(result.evidence,{});
});

test("Raw response bounds include defenses and out-of-event history; malformed timestamps do not become proof",async()=>{
 const {battleObservationBatch:b}=await load();
 const result=b(player,player,{items:[item(1,3,"ranked",{attack:false}),item(5),item(13),item(3,3,"ranked",{battleTimestamp:"bad"})],paging:{cursors:{after:"more"}}},ts(12));
 assert.deepEqual(result.pollMeta,{rawCount:4,timedCount:2,oldestAt:ts(1),newestAt:ts(5),receivedAt:ts(12),paged:true});
 assert.equal(result.observations.length,1);assert.equal(result.coverage,"unknown");
 assert.deepEqual(b(player,player,[],ts(12)).pollMeta,{rawCount:0,timedCount:0,oldestAt:null,newestAt:null,receivedAt:ts(12),paged:false});
});
