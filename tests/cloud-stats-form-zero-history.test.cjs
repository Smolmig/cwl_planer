"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const path=require("node:path");
const {pathToFileURL}=require("node:url");

const root=path.resolve(__dirname,"..");
const core=()=>import(pathToFileURL(path.join(root,"cwl-stats-core.mjs")));

test("current members without attacks have null form, and current profile names win",async()=>{
 const {computePlayerFormWindows,sortPlayerFormRows}=await core();
 const wars=[
  {war_key:"normal:A",war_type:"normal",source:"import",started_at:"2026-11-05T12:00:00Z"},
  {war_key:"cwl:B",war_type:"cwl",source:"api",finalized:true,started_at:"2026-10-25T12:00:00Z"},
  {war_key:"normal:draft",war_type:"normal",source:"api",finalized:false,started_at:"2026-11-06T12:00:00Z"}
 ];
 const attack=(tag,key,thD,stars=3)=>({
  attacker_tag:tag,attacker_name:"Historic "+tag,attacker_th:18,defender_th:thD,
  stars,war_key:key
 });
 const attacks=[
  attack("#PPPP","normal:A",18),attack("#RRRR","normal:A",17,2),
  attack("#JJJJ","cwl:B",18),attack("#QQQQ","normal:draft",18)
 ];
 const result=computePlayerFormWindows(wars,attacks,{
  asOf:"2026-11-09T12:00:00Z",windows:[30,90],
  memberTags:["#PPPP","qqqq","#RRRR","#YYYY"],
  memberProfiles:[
   {playerTag:"#PPPP",name:"Aktueller Name"},
   {playerTag:"#QQQQ",name:"Ohne erfassten Angriff"},
   {playerTag:"#RRRR",name:"Anderes RH"},
   {playerTag:"#YYYY",name:"Noch neu"},
   {playerTag:"#JJJJ",name:"Darf ehemaligen Spieler NICHT umbenennen"}
  ]
 });
 assert.equal(result.players.length,5);
 const p=tag=>result.players.find(x=>x.tag===tag);
 assert.equal(p("#PPPP").name,"Aktueller Name");
 assert.equal(p("#PPPP").windows[30].hitRate,100);
 assert.equal(p("#PPPP").former,false);
 for(const tag of ["#QQQQ","#YYYY"]){
  assert.equal(p(tag).former,false);
  assert.equal(p(tag).windows[30].attacks,0);
  assert.equal(p(tag).windows[30].hitRate,null);
  assert.equal(p(tag).windows[30].averageStars,null);
  assert.equal(p(tag).windows[30].quality,"keine Daten");
 }
 assert.equal(p("#RRRR").windows[30].attacks,0);
 assert.equal(p("#RRRR").windows[30].excludedDifferentRH,1);
 assert.equal(p("#RRRR").windows[30].hitRate,null);
 assert.equal(p("#JJJJ").former,true);
 assert.equal(p("#JJJJ").name,"Historic #JJJJ");
 assert.equal(p("#QQQQ").windows[30].excludedUnknownRH,0,
  "an unfinalized attack is not a zero or excluded sample");
 assert.ok(sortPlayerFormRows(result.players,30,"evidence").slice(-3)
  .every(x=>x.windows[30].hitRate===null),"unknown form sorts behind real evidence");
 assert.equal(attacks.length,4,"pure calculation must not change stored attack history");
 const legacy=computePlayerFormWindows(wars,attacks,{asOf:"2026-11-09T12:00:00Z"});
 assert.equal(legacy.players.some(x=>x.tag==="#YYYY"),false,
  "callers without current clan membership retain historical behavior");
});

// Empty state and profile refresh covered by stats-integration and stats-workspace-browser.
