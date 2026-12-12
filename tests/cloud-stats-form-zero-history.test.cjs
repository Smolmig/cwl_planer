"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const http=require("node:http");
const {pathToFileURL}=require("node:url");
const {chromium}=require("playwright");

const root=path.resolve(__dirname,"..");
const read=name=>fs.readFileSync(path.join(root,name),"utf8");
const core=()=>import(pathToFileURL(path.join(root,"cwl-stats-core.mjs")));
const serve=()=>http.createServer((req,res)=>{
 const name=new URL(req.url||"/","http://localhost").pathname.slice(1);
 if(name==="cloud-sync.mjs"){
  res.writeHead(200,{"content-type":"text/javascript"});
  res.end("export {};\n");
  return;
 }
 if(name==="cloud-app.html"||name==="cwl-planning-core.js"||
    /^[a-z0-9-]+\.mjs$/.test(name)){
  if(fs.existsSync(path.join(root,name))){
   res.writeHead(200,{"content-type":name.endsWith(".html")?"text/html":"text/javascript"});
   res.end(read(name));
   return;
  }
 }
 res.writeHead(404);
 res.end("");
});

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
