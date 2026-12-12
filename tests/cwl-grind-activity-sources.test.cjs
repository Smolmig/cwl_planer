"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const load=()=>import("../supabase/functions/coc-stats-collector/collector-grind-activity-sources.mjs");
const clan="#2PYL",player="#G9QL";
const member={tag:player,attacks:6,attackLimit:5,bonusAttackLimit:1,capitalResourcesLooted:12000};
const raid={state:"ended",startTime:"20261204T070000.000Z",endTime:"20261207T070000.000Z",totalAttacks:6,members:[member]};
const window={start:"2026-12-01T00:00:00Z",end:"2026-12-15T00:00:00Z"};
test("ended raid uses provider member limit and deduplicates repeat observations",async()=>{
 const {normalizeRaidSeasons,raidProgress}=await load();
 const result=normalizeRaidSeasons(clan,{items:[raid,raid,{...raid,state:"ongoing"}]});
 assert.equal(result.seasons.length,1);assert.equal(result.seasons[0].members[0].limit,6);
 const p=raidProgress(clan,player,result.seasons,window);
 assert.equal(p.raidAttacks.value,6);assert.equal(p.capitalGold.value,12000);assert.equal(p.raidCompletedWeekends.value,1);
 assert.equal(p.raidParticipationPct.coverage,"unknown");
 const p2=raidProgress(clan,"#J9QL",result.seasons,window);
 assert.equal(p2.observedWeekends,0);assert.equal(p2.raidParticipationPct.value,null);
 const p3=raidProgress(clan,player,result.seasons,{...window,start:"2026-12-05T00:00:00Z"});
 assert.equal(p3.raidAttacks.value,0);
});
test("incomplete or conflicting raid evidence is not credited",async()=>{
 const {normalizeRaidSeasons}=await load();
 assert.equal(normalizeRaidSeasons(clan,{}).coverage,"unknown");
 for(const bad of [{...raid,members:undefined},{...raid,totalAttacks:7},{...raid,members:[member,member]},{...raid,members:[{...member,attacks:7}]},{...raid,startTime:"20260230T070000.000Z"}]){
  assert.equal(normalizeRaidSeasons(clan,{items:[bad]}).seasons.length,0);
 }
 const conflict={...raid,members:[{...member,capitalResourcesLooted:13000}]};
 assert.equal(normalizeRaidSeasons(clan,{items:[raid,conflict,raid]}).seasons.length,0);
});
test("Games Champion snapshots require identity, valid counter and explicit account scope",async()=>{
 const {gamesChampionSnapshot,gamesChampionDelta}=await load();
 const profile={tag:player,achievements:[{name:"Games Champion",village:"home",value:20000}]};
 const a=gamesChampionSnapshot(player,profile,"2026-12-01T00:00:00Z");
 const b=gamesChampionSnapshot(player,{...profile,achievements:[{...profile.achievements[0],value:24000}]},"2026-12-02T00:00:00Z");
 assert.deepEqual(gamesChampionDelta(a,b),{playerTag:player,from:"2026-12-01T00:00:00.000Z",to:"2026-12-02T00:00:00.000Z",value:4000,scope:"account",clanVerified:false});
 assert.equal(gamesChampionSnapshot("#J9QL",profile,"2026-12-01T00:00:00Z"),null);
 assert.equal(gamesChampionSnapshot(player,{...profile,achievements:[]},"2026-12-01T00:00:00Z"),null);
 assert.equal(gamesChampionDelta(b,{...a,observedAt:"2026-12-03T00:00:00.000Z"}),null);
});

test("canonical timestamp normalization is idempotent and accepts both provider and ISO forms",async()=>{
 const {gamesChampionSnapshot,gamesChampionDelta}=await load();
 const profile={tag:player,achievements:[{name:"Games Champion",village:"home",value:5}]};
 for(const date of ["20261201T000000.000Z","2026-12-01T00:00:00Z","2026-12-01T00:00:00.000Z"]){
  const a=gamesChampionSnapshot(player,profile,date);
  assert.equal(a.observedAt,"2026-12-01T00:00:00.000Z");
  const b={...a,observedAt:"2026-12-02T00:00:00.000Z",value:9};
  assert.equal(gamesChampionDelta(a,b).value,4);
 }
});
test("Christmas uses confirmed personal totals for three raid endings, once per weekend",async()=>{
 const {normalizeRaidSeasons,raidProgress}=await load();
 const dates=[11,18,25].map(d=>({...raid,startTime:"202612"+d+"T070000.000Z",endTime:"202612"+(d+3)+"T070000.000Z"}));
 const range={start:"2026-12-11T11:00:00Z",end:"2026-12-28T19:00:00Z"};
 const score=(items,raidByEnd=true)=>raidProgress(clan,player,normalizeRaidSeasons(clan,{items}).seasons,{...range,raidByEnd});
 assert.equal(score([{...dates[0],state:"ongoing"}]).raidCompletedWeekends.value,0);
 assert.equal(score([dates[0]]).raidCompletedWeekends.value,1);
 assert.equal(score(dates,false).raidCompletedWeekends.value,2);
 const final=score([...dates,...dates]);
 assert.equal(final.raidCompletedWeekends.value,3);
 assert.equal(final.raidAttacks.value,12);
 assert.deepEqual(final,score(dates));
});
