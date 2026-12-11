"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const load=()=>import("../supabase/functions/coc-stats-collector/collector-ranked-snapshot.mjs");
const playerTag="#8PYL",clanTag="#2PYL",groupTag="#Q9QL",seasonId="2026-12-07",observedAt="2026-12-11T12:00:00.000Z";
const row=(stars,destructionPercentage)=>({stars,destructionPercentage});
const input={playerTag,clanTag,groupTag,seasonId,observedAt,profile:{tag:playerTag,clan:{tag:clanTag},currentLeagueGroupTag:groupTag,currentLeagueSeasonId:seasonId,townHallLevel:19,leagueTier:{id:42}},response:{members:[{tag:playerTag}],attackLogs:[row(3,100),row(3,100),row(1,45)],defenseLogs:[row(2,80),row(0,20)]}};
test("Ranked tournament snapshot keeps attacks and defense distinct, retains identical undated rows",async()=>{
 const {normalizeRankedSnapshot:n}=await load(),x=n(input);
 assert.equal(x.status,"observed");assert.equal(x.attack.validEntries,3);assert.equal(x.attack.starsSum,7);assert.equal(x.attack.triples,2);assert.equal(x.attack.averageStars,7/3);assert.equal(x.attack.tripleRate,2/3);
 assert.equal(x.defense.averageStars,1);assert.equal(x.defense.averageDestruction,50);assert.equal(x.coverage,"unknown");assert.equal(x.modifierContext,"unknown");assert.equal(x.tierId,42);
});
test("Missing, empty and invalid logs are different; no fake zero averages or implicit completeness",async()=>{
 const {normalizeRankedSnapshot:n}=await load();
 const x=n({...input,response:{members:[{tag:playerTag}],attackLogs:[],defenseLogs:[row(2,60),row(4,100),row(3,null)]}});
 assert.equal(x.attack.status,"observed");assert.equal(x.attack.entries,0);assert.equal(x.attack.averageStars,null);
 assert.equal(x.defense.status,"partial");assert.equal(x.defense.entries,3);assert.equal(x.defense.validEntries,1);assert.equal(x.defense.averageStars,2);
 const y=n({...input,response:{members:[{tag:playerTag}]}});
 assert.equal(y.attack.status,"unknown");assert.equal(y.attack.entries,null);
});
test("Reject foreign player, clan, tournament, ambiguous group membership and bad timestamps",async()=>{
 const {normalizeRankedSnapshot:n}=await load();
 assert.equal(n({...input,profile:{...input.profile,clan:{tag:"#G9QL"}}}).status,"identity_or_scope_mismatch");
 assert.equal(n({...input,profile:{...input.profile,currentLeagueSeasonId:"2026-12-14"}}).status,"identity_or_scope_mismatch");
 assert.equal(n({...input,response:{...input.response,members:[{tag:"#G9QL"}]}}).status,"membership_unverified");
 assert.equal(n({...input,response:{...input.response,members:[{tag:playerTag},{playerTag:playerTag}]}}).status,"membership_unverified");
 assert.equal(n({...input,response:{...input.response,tag:"#G9QL"}}).status,"group_mismatch");
 assert.equal(n({...input,observedAt:"2026-02-31T12:00:00.000Z"}).status,"invalid_context");
});
test("A newer snapshot replaces, never accumulates, and stale or foreign snapshots do not overwrite",async()=>{
 const {normalizeRankedSnapshot:n,chooseRankedSnapshot:choose}=await load(),a=n(input),b=n({...input,observedAt:"2026-12-11T12:05:00.000Z"});
 assert.equal(choose(a,b),b);assert.equal(choose(b,a),b);assert.equal(choose(b,{status:"unknown"}),b);assert.equal(choose(a,b).attack.validEntries,3);
 assert.throws(()=>choose(b,{...b,groupTag:"#G9QL"}),/scope_mismatch/);
});
