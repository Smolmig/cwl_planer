const test=require("node:test");
const assert=require("node:assert/strict");
const player="#Q8Q2JJJ00",clan="#2JGC2J8VG",other="#PYP";
const scope={player_tag:player,extra_clan_tag:clan,start_at:"2026-12-11T11:00:00Z",end_at:"2026-12-28T19:00:00Z"};
const now=()=>Date.parse("2026-12-13T00:00:00Z");
const get=()=>import("../supabase/functions/coc-grind-exception/collector.mjs");
const playerPath="/players/"+encodeURIComponent(player),clanPath="/clans/"+encodeURIComponent(clan);
const attack={attack:true,battleTimestamp:"20261212T200000.000Z",battleType:"ranked",stars:3,destructionPercentage:100,opponentPlayerTag:other};
function raid(state,start,end){
 return {state,startTime:start,endTime:end,totalAttacks:11,members:[
 {tag:player,attacks:6,attackLimit:5,bonusAttackLimit:1,capitalResourcesLooted:12000},
 {tag:other,attacks:5,attackLimit:5,bonusAttackLimit:0,capitalResourcesLooted:10000}
 ]};
}
test("single-player public API projection excludes other members, defense and out-of-event attacks",async()=>{
 const {collectExceptionFacts}=await get();
 const requests=[];
 const r=await collectExceptionFacts(scope,async path=>{
  requests.push(path);
  if(path===playerPath)return {status:200,body:{tag:player,clan:{tag:clan},donations:22,achievements:[{name:"Games Champion",village:"home",value:123}]}};
  if(path===playerPath+"/battlelog")return {status:200,body:[attack,{...attack,attack:false},{...attack,battleTimestamp:"20261210T200000.000Z"}]};
  if(path===clanPath+"/capitalraidseasons?limit=5")return {status:200,body:{items:[raid("ongoing","20261211T070000.000Z","20261214T070000.000Z")]}};
  return {status:404};
 },now);
 assert.equal(requests.length,4);
 assert.equal(r.present,true);
 assert.deepEqual(r.facts.filter(x=>x.kind==="profile")[0].data,{present:true,donations:22,games:123});
 assert.equal(r.facts.filter(x=>x.kind==="battle").length,1);
 assert.deepEqual(r.facts.filter(x=>x.kind==="raid")[0].data,{end:"2026-12-14T07:00:00.000Z",finalized:false,attacks:6,limit:6,capitalGold:0});
 assert.equal(r.facts.filter(x=>x.kind==="raid").length,1);
});
test("outside UF2 does not pull battlelog or retain donation and games counters",async()=>{
 const {collectExceptionFacts}=await get();
 const requests=[];
 const r=await collectExceptionFacts(scope,async path=>{
  requests.push(path);return path===playerPath?{status:200,body:{tag:player,clan:{tag:"#99JP2RL2"},donations:100}}:{status:404};
 },now);
 assert.equal(requests.includes(playerPath+"/battlelog"),false);
 assert.deepEqual(r.facts[0].data,{present:false,donations:null,games:null});
});
test("unknown or mismatched profile must not manufacture an absence observation",async()=>{
 const {collectExceptionFacts}=await get();
 const r=await collectExceptionFacts(scope,async path=>path===playerPath?{status:200,body:{tag:other,clan:{tag:clan}}}:{status:503},now);
 assert.equal(r.profileObserved,false);
 assert.deepEqual(r.facts,[]);
});
test("final raid member evidence is isolated and independent of later membership",async()=>{
 const {collectExceptionFacts}=await get();
 const endNow=()=>Date.parse("2026-12-14T08:00:00Z");
 const r=await collectExceptionFacts(scope,async path=>path===clanPath+"/capitalraidseasons?limit=5"?{status:200,body:{items:[raid("ended","20261211T070000.000Z","20261214T070000.000Z")]}}:{status:404},endNow);
 assert.equal(r.facts.length,1);
 assert.deepEqual(r.facts[0].data,{end:"2026-12-14T07:00:00.000Z",finalized:true,attacks:6,limit:6,capitalGold:12000});
});
