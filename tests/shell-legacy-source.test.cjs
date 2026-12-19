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

// ---- write commands: same result as the buttons of the existing app, same rules ----
async function openPage(browser,port,{shell=false,viewport={width:1280,height:900}}={}){
 const ctx=await browser.newContext({viewport});await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/,r=>r.abort());
 await ctx.addInitScript(v=>{try{if(!localStorage.getItem("cwl_planer_mobile_v9"))localStorage.setItem("cwl_planer_mobile_v9",v)}catch{}},JSON.stringify(seedApp()));
 const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html"+(shell?"?shell=1":""),{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.CWLLegacy?.getPlannedLineups?.().length>=7,null,{timeout:30000});
 return page;
}
const snapshot=page=>page.evaluate(()=>{const p=window.CWLLegacy.getProfile();return {locks:JSON.parse(JSON.stringify(p.locks)),planned:window.CWLLegacy.getPlannedLineups().map(d=>[d.day,[...d.lineup],!!d.locked])}});
test("echte Seite: Tag bestaetigen und entsperren per Shell-Befehl = Knoepfe der bestehenden App",{timeout:180000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const port=s.address().port;
  // A: the existing buttons (day card -> modal -> save)
  const a=await openPage(browser,port);
  await a.locator('.lock-day[data-day="0"]').first().click();
  await a.waitForSelector("#lineupModal.open, #lineupModal[open], #lineupModal:not([hidden])",{timeout:10000});
  await a.locator("#modalSave").click();await a.waitForTimeout(300);
  const viaUi=await snapshot(a);
  // B: the shell command
  const b=await openPage(browser,port);
  const planned=await b.evaluate(()=>window.CWLLegacy.getPlannedLineups()[0].lineup);
  assert.deepEqual(await b.evaluate(ids=>window.CWLLegacy.commands.confirmDay(1,ids),planned),{ok:true,edit:false});
  const viaCmd=await snapshot(b);
  assert.deepEqual(viaCmd,viaUi,"Sperre, Snapshots und neu berechnete Folgetage identisch");
  assert.equal(viaCmd.locks[0].locked,true);assert.equal(viaCmd.locks[0].lineup.length,15);
  // gates: wrong size, day out of order, unknown member
  assert.equal((await b.evaluate(()=>window.CWLLegacy.commands.confirmDay(2,["m0"]))).reason,"lineup_size");
  assert.equal((await b.evaluate(ids=>window.CWLLegacy.commands.confirmDay(4,ids),planned)).reason,"previous_days_first");
  // unlock: only the last confirmed day
  assert.equal((await b.evaluate(()=>window.CWLLegacy.commands.unlockDay(3))).ok,false);
  assert.deepEqual(await b.evaluate(()=>window.CWLLegacy.commands.unlockDay(1)),{ok:true});
  const norm=x=>({...x,locks:x.locks.map(l=>({locked:l.locked,lineup:l.lineup,...(l.snapshots&&Object.keys(l.snapshots).length?{snapshots:l.snapshots}:{})}))});
  const afterUnlock=norm(await snapshot(b));const fresh=norm(await snapshot(await openPage(browser,port)));
  assert.deepEqual(afterUnlock,fresh,"nach dem Entsperren ist der Ausgangszustand wieder da");
  for(const pg of [a,b])assert.deepEqual(pg.errors.filter(e=>!/esm\.sh|Failed to fetch|NetworkError/i.test(e)),[]);
 }finally{await browser.close();s.close()}
});
test("echte Seite: Rollen-Sperren der Befehle (Beobachter, freigegebener Plan fuer Vize) und Kader-Schalter",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await openPage(browser,s.address().port);
  const planned=await page.evaluate(()=>window.CWLLegacy.getPlannedLineups()[0].lineup);
  const withCloud=(role,released)=>page.evaluate(([role,released])=>{window.CWLCloud={active:true,isOwner:()=>role==="owner",isViewer:()=>role==="viewer",isPlanLocked:()=>released,hasApiClan:()=>false,getActiveClanId:()=>"c1",afterRender(){},onLocalChange(){}};return true},[role,released]);
  await withCloud("viewer",false);
  assert.equal((await page.evaluate(ids=>window.CWLLegacy.commands.confirmDay(1,ids),planned)).reason,"read_only");
  assert.equal((await page.evaluate(()=>window.CWLLegacy.commands.updateMember("m0",{fixed:false}))).reason,"read_only");
  await withCloud("editor",true);
  assert.equal((await page.evaluate(ids=>window.CWLLegacy.commands.confirmDay(1,ids),planned)).reason,"vize_released","Vize bei freigegebenem Plan");
  await withCloud("owner",true);
  assert.equal((await page.evaluate(ids=>window.CWLLegacy.commands.confirmDay(1,ids),planned)).ok,true,"Eigentuemer nie blockiert");
  await page.evaluate(()=>{delete window.CWLCloud});
  // roster switches: only participating/fixed, same effect as the checkboxes (fixed stays when someone leaves)
  const before=await page.evaluate(()=>window.CWLLegacy.getProfile().members.find(m=>m.id==="m0").fixed);assert.equal(before,true);
  assert.equal((await page.evaluate(()=>window.CWLLegacy.commands.updateMember("m0",{name:"X"}))).reason,"field_not_allowed");
  assert.equal((await page.evaluate(()=>window.CWLLegacy.commands.updateMember("nope",{fixed:true}))).reason,"unknown_member");
  assert.equal((await page.evaluate(()=>window.CWLLegacy.commands.updateMember("m0",{participating:false}))).ok,true);
  const m0=await page.evaluate(()=>{const m=window.CWLLegacy.getProfile().members.find(m=>m.id==="m0");return [m.participating,m.fixed]});
  assert.deepEqual(m0,[false,true],"wie im Altcode: Teilnahme aus laesst Fix unveraendert");
  assert.ok(!(await page.evaluate(()=>window.CWLLegacy.getPlannedLineups()[1].lineup)).includes("m0"),"Plan wurde neu berechnet (Tag 1 ist bestaetigt und bleibt Historie)");
 }finally{await browser.close();s.close()}
});
test("echte Seite: ?shell=1 speichert Tage und Kader ueber die bestehende App; lokales Profil darf bearbeiten, Cloud-Gast nicht",{timeout:180000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await openPage(browser,s.address().port,{shell:true,viewport:{width:390,height:844}});
  await page.waitForSelector("#app-shell-root .pl-main",{timeout:30000});
  await page.waitForFunction(()=>window.__planner?.store.get().members.length===26,null,{timeout:15000});
  const st=await page.evaluate(()=>{const s=window.__planner.store.get();return {role:s.role,local:s.localProfile}});
  assert.deepEqual(st,{role:"guest",local:true});
  const planned=await page.evaluate(()=>window.CWLLegacy.getPlannedLineups()[0].lineup);
  await page.evaluate(ids=>window.__planner.ctx.lockDay(1,ids),planned);
  await page.waitForFunction(()=>window.__planner.store.get().lockedLineups[1]?.length===15,null,{timeout:15000});
  assert.equal(await page.evaluate(()=>window.CWLLegacy.getProfile().locks[0].locked),true,"gespeichert in der bestehenden App");
  await page.evaluate(()=>window.__planner.ctx.updateMember("m7",{participating:false}));
  await page.waitForFunction(()=>window.__planner.store.get().members.find(m=>m.id==="m7").participating===false,null,{timeout:15000});
  assert.equal(await page.evaluate(()=>window.CWLLegacy.getProfile().members.find(m=>m.id==="m7").participating),false);
  assert.deepEqual(page.errors.filter(e=>!/esm\.sh|Failed to fetch|NetworkError/i.test(e)),[]);
 }finally{await browser.close();s.close()}
});
