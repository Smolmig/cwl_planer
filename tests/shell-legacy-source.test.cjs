"use strict";
// Shell data source backed by the existing app: pure mapping + parity of the planned lineups against the real page.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const http=require("node:http");
const root=path.join(__dirname,"..");
const imp=f=>import(path.join(root,"planner-ui",f));
const profile=()=>({id:"p1",name:"Mein Clan",config:{slots:15,days:7},
 members:[{id:"a",name:"Anna",playerTag:"#2PYL",participating:true,fixed:false,statuses:Array(7).fill("auto")},{id:"b",name:"Ben",playerTag:"#2PYQ",participating:false,fixed:false,statuses:Array(7).fill("auto")}],
 archivedMembers:[{id:"z",name:"Zoe",playerTag:"#2PYV"}],
 locks:[{locked:true,lineup:["a"],snapshots:{a:{id:"a",name:"Anna"}}},{locked:false,lineup:["b"]},...Array.from({length:5},()=>({locked:false,lineup:[]}))]});
test("workspaceFromLegacy: Rollen, gespielte Tage 1-basiert, Snapshots, keine Mutation",async()=>{
 const {workspaceFromLegacy,roleOf}=await imp("legacy-source.mjs");
 const p=profile(),before=JSON.stringify(p);
 const local=workspaceFromLegacy({profile:p,cloud:undefined});
 assert.equal(local.role,"guest");assert.equal(local.localProfile,true);assert.equal(local.planLocked,false);
 assert.deepEqual(local.lockedLineups,{1:["a"]},"nur bestaetigte Tage, 1-basiert");
 assert.deepEqual(local.lockedSnapshots[1].a.name,"Anna");
 assert.equal(local.cwl.sizeConfirmed,true);assert.equal(local.cwl.size,15);assert.equal(local.members.length,2);assert.equal(local.archivedMembers[0].id,"z");
 local.members[0].name="X";local.lockedLineups[1].push("q");
 assert.equal(JSON.stringify(p),before,"Eingabe wird nie veraendert");
 const cloud=(role,locked=false)=>({active:true,isOwner:()=>role==="owner",isViewer:()=>role==="viewer",isPlanLocked:()=>locked,getActiveClanTag:()=>"#2PQ"});
 assert.deepEqual(["owner","editor","viewer"].map(r=>roleOf(cloud(r))),["owner","editor","viewer"]);
 assert.equal(roleOf({active:false,isOwner:()=>true}),"guest","ohne Cloud-Arbeitsbereich nie Eigentuemer");
 const w=workspaceFromLegacy({profile:p,cloud:cloud("editor",true)});
 assert.equal(w.planLocked,true);assert.equal(w.clan.tag,"#2PQ");assert.equal(w.localProfile,false);
 assert.equal(workspaceFromLegacy({profile:p,cloud:{...cloud("owner"),isPlanLocked:()=>true}}).planLocked,true);
 assert.equal(workspaceFromLegacy({profile:null}).clan,null);
 assert.equal(workspaceFromLegacy({profile:{...p,config:{slots:0,days:7}}}).cwl.sizeConfirmed,false,"ungueltige Teamgroesse bleibt unbekannt");
 assert.equal(workspaceFromLegacy({profile:{...p,config:{slots:15,days:5}}}).days,5);
});
test("createLegacySource: leere Teile sind ehrlich leer, Aenderungen kommen ueber subscribe/readWorkspace",async()=>{
 const {createLegacySource}=await imp("legacy-source.mjs");const {assertSource}=await imp("source.mjs");
 const listeners=new Set(),win={CWLLegacy:{getProfile:()=>profile(),subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn)}},CWLCloud:undefined};
 const src=assertSource(createLegacySource(win));
 assert.equal(src.kind,"cloud");assert.deepEqual([src.clans,src.access,src.actions],[[],[],[]]);
 await assert.rejects(()=>src.roster.load("#2PQ"));await assert.rejects(()=>src.refresher.run("api"));
 const init=src.initialWorkspace();assert.equal(init.clan.name,"Mein Clan");assert.ok(init.kader&&init.stats,"Ansichtszustand ist ergaenzt");
 let calls=0;const off=src.subscribe(()=>calls++);for(const f of listeners)f();assert.equal(calls,1);off();for(const f of listeners)f();assert.equal(calls,1);
 assert.equal(src.readWorkspace().kader,undefined,"readWorkspace liefert nur Datenfelder");
 assert.equal(createLegacySource({}).initialWorkspace().clan,null,"ohne bestehende App keine erfundenen Daten");
});

// ---- real page: planned lineups of the existing app vs. the shell's data path ----
const {chromium}=require("playwright");
function serve(){
 return http.createServer((req,res)=>{
  const name=new URL(req.url||"/","http://x").pathname.slice(1)||"cloud-app.html";
  if(name==="cloud-sync.mjs"){res.writeHead(200,{"content-type":"text/javascript"});res.end("export {};");return}
  if(/^[a-zA-Z0-9_-]+\.(html|js|mjs|css)$/.test(name)&&fs.existsSync(path.join(root,name))){
   res.writeHead(200,{"content-type":name.endsWith(".html")?"text/html":name.endsWith(".css")?"text/css":"text/javascript"});res.end(fs.readFileSync(path.join(root,name)));return}
  res.writeHead(404);res.end("");
 });
}
function seedApp(){
 const mk=i=>({id:"m"+i,name:"Spieler "+i,playerTag:"#2PY"+"LQGRJCUV0289"[i%12]+"LQGRJC"[i%6]+i,participating:i<22,fixed:i<2,priority:i%5===0?2:0,townHall:18-(i%4),threeStar:["high","medium","unknown","low"][i%4],statuses:Array(7).fill("auto"),firstDay:null,outFromDay:null,targetDays:null,rotationWeight:"balanced",note:""});
 const members=Array.from({length:26},(_,i)=>mk(i));
 members[3].statuses[2]="out";members[4].statuses[0]="out";members[5].targetDays=3;
 return {version:9,dataVersion:9,activeProfileId:"p1",updatedAt:1,profiles:[{id:"p1",name:"Paritaet Clan",config:{slots:15,days:7,memberSort:"manual"},members,archivedMembers:[],
  dayGoals:Array.from({length:7},()=>({})),locks:Array.from({length:7},()=>({locked:false,lineup:[]})),archives:[],updatedAt:1}]};
}
test("echte Seite: geplante Aufstellungen und Zaehler der Shell-Datenstrecke = bestehende App (7 Tage, Rotation, Pausen, Zieltage)",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844}});await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/,r=>r.abort());
  const seed=seedApp();await ctx.addInitScript(v=>{try{if(!localStorage.getItem("cwl_planer_mobile_v9"))localStorage.setItem("cwl_planer_mobile_v9",v)}catch{}},JSON.stringify(seed));
  const page=await ctx.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("http://127.0.0.1:"+s.address().port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>window.CWLLegacy?.getPlannedLineups?.().length>=7,null,{timeout:30000});
  const r=await page.evaluate(async()=>{
   const {createLegacySource}=await import("./shell-legacy-source.mjs?t="+Date.now());
   const {computePlan,participants}=await import("./shell-plan-adapter.mjs?t="+Date.now());
   const ws=createLegacySource(window).readWorkspace();
   const shell=computePlan({members:participants(ws.members),lockedLineups:ws.lockedLineups,lockedSnapshots:ws.lockedSnapshots,slots:ws.cwl.sizeConfirmed?ws.cwl.size:null});
   const legacy=window.CWLLegacy.getPlannedLineups();
   return {status:shell.status,shell:shell.days.map(d=>[d.day,[...d.lineup]]),legacy:legacy.map(d=>[d.day,[...d.lineup]]),members:ws.members.length};
  });
  assert.equal(r.status,"ok");assert.equal(r.members,26);
  assert.deepEqual(r.shell,r.legacy,"Aufstellungen je Tag identisch");
  assert.equal(r.shell.length,7);assert.ok(r.shell.every(([,l])=>l.length===15),"jede Aufstellung ist voll");
  assert.ok(new Set(r.shell.map(([,l])=>l.join())).size>1,"Rotation: die Tage unterscheiden sich");
  assert.ok(!r.shell[2][1].includes("m3")&&!r.shell[0][1].includes("m4"),"Pausen werden beachtet");
  assert.deepEqual(errors.filter(e=>!/esm\.sh|Failed to fetch|NetworkError/i.test(e)),[]);
 }finally{await browser.close();s.close()}
});

test("echte Seite: ?shell=1 zeigt Kader und Plan aus dem Profil der bestehenden App und folgt Aenderungen",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844}});await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/,r=>r.abort());
  await ctx.addInitScript(v=>{try{if(!localStorage.getItem("cwl_planer_mobile_v9"))localStorage.setItem("cwl_planer_mobile_v9",v)}catch{}},JSON.stringify(seedApp()));
  const page=await ctx.newPage();
  await page.goto("http://127.0.0.1:"+s.address().port+"/cloud-app.html?shell=1#/kader",{waitUntil:"domcontentloaded"});
  await page.waitForSelector("#app-shell-root .pl-main",{timeout:30000});
  await page.waitForFunction(()=>document.querySelector("#app-shell-root .pl-main")?.textContent.includes("Spieler 5"),null,{timeout:15000});
  assert.ok((await page.locator("#app-shell-root .pl-main").textContent()).includes("Spieler 0"));
  // the existing app changes its profile (rename) and re-renders: the shell takes it over without reload
  await page.evaluate(()=>{const p=window.CWLLegacy.getProfile();p.members[0].name="Umbenannt Eins";window.CWLLegacy.notify()});
  await page.waitForFunction(()=>document.querySelector("#app-shell-root .pl-main")?.textContent.includes("Umbenannt Eins"),null,{timeout:15000});
 }finally{await browser.close();s.close()}
});
