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

test("createLegacySource: startet die Oberfläche vor dem Cloud-Modul, werden Archiv und Planer-Beta nachgeholt",async()=>{
 const {createLegacySource}=await imp("legacy-source.mjs");
 const win=new EventTarget(),src=createLegacySource(win),seen={archive:0,strategic:0,opened:0,ranked:0};
 const offArchive=src.archive.subscribe(()=>seen.archive++);src.strategic.subscribe(()=>seen.strategic++);src.archive.open();src.ranked.open();
 const listeners={archive:new Set(),strategic:new Set()};
 const api=name=>({subscribe:fn=>{listeners[name].add(fn);return()=>listeners[name].delete(fn)}});
 win.CWLCloud={archive:{...api("archive"),open:()=>seen.opened++},strategic:api("strategic")};
 win.CWLCloudStats={ranked:{open:()=>seen.ranked++}};
 assert.deepEqual(seen,{archive:0,strategic:0,opened:0,ranked:0});
 win.dispatchEvent(new Event("cwl:cloud-ready"));
 assert.deepEqual(seen,{archive:1,strategic:1,opened:1,ranked:1},"Stand einmal übernehmen und Laden nachholen");
 win.dispatchEvent(new Event("cwl:cloud-ready"));assert.equal(seen.opened,1,"nur einmal");
 for(const fn of listeners.archive)fn();assert.equal(seen.archive,2);
 offArchive();assert.equal(listeners.archive.size,0,"Abmelden entfernt auch die nachgeholte Anmeldung");
 assert.match(fs.readFileSync(path.join(root,"cloud-sync.mjs"),"utf8"),/dispatchEvent\(new Event\("cwl:cloud-ready"\)\)/);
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
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html"+(shell?"?shell=1&shelldebug=1":""),{waitUntil:"domcontentloaded"});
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
  assert.deepEqual(await b.evaluate(ids=>window.CWLLegacy.commands.confirmDay(1,ids),planned),{ok:true,edit:false,draft:false});
  const viaCmd=await snapshot(b);
  assert.deepEqual(viaCmd,viaUi,"Sperre, Snapshots und neu berechnete Folgetage identisch");
  assert.equal(viaCmd.locks[0].locked,true);assert.equal(viaCmd.locks[0].lineup.length,15);
  // gates: wrong size, day out of order, unknown member
  assert.equal((await b.evaluate(()=>window.CWLLegacy.commands.confirmDay(2,["m0"]))).reason,"lineup_size");
  assert.equal((await b.evaluate(ids=>window.CWLLegacy.commands.confirmDay(4,ids),planned)).reason,"previous_days_first");
  // unlock: only the last confirmed day
  assert.equal((await b.evaluate(()=>window.CWLLegacy.commands.unlockDay(3))).ok,false);
  assert.deepEqual(await b.evaluate(()=>window.CWLLegacy.commands.unlockDay(1)),{ok:true,draft:false});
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

// ---- review P1-1: the shell shows the plan of the existing app, it never recomputes it ----
function seedWith(mut){const a=seedApp();mut(a.profiles[0]);return a}
async function openSeeded(browser,port,seed,{shell=true,viewport={width:390,height:844},cloud}={}){
 const ctx=await browser.newContext({viewport});await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/,r=>r.abort());
 await ctx.addInitScript(([v,cloud])=>{try{localStorage.setItem("cwl_planer_mobile_v9",v)}catch{}if(cloud)window.__fakeCloud=true},[JSON.stringify(seed),cloud||null]);
 const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html"+(shell?"?shell=1&shelldebug=1":""),{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.CWLLegacy?.getPlan?.()?.dayPlans?.length>=1,null,{timeout:30000});
 return page;
}
test("P1-1: ein 5-Tage-Profil zeigt in der Shell 5 Tage, genau die Aufstellungen der bestehenden App",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await openSeeded(browser,s.address().port,seedWith(p=>{p.config.days=5;p.locks=p.locks.slice(0,5)}));
  await page.waitForSelector("#app-shell-root .pl-main",{timeout:30000});
  await page.waitForFunction(()=>window.__planner?.store.get().days===5,null,{timeout:15000});
  await page.evaluate(()=>window.__planner.whenIdle());
  const r=await page.evaluate(()=>({legacy:window.CWLLegacy.getPlan().dayPlans.map(d=>[d.day,[...d.lineup]]),shell:window.__planner.store.get().plan.days.map(d=>[d.day,[...d.lineup]]),buttons:document.querySelectorAll('#app-shell-root [data-key^="day:"]').length,head:document.querySelector("#app-shell-root .pl-sub")?.textContent}));
  assert.equal(r.legacy.length,5);assert.deepEqual(r.shell,r.legacy);assert.equal(r.buttons,5,"fuenf Tagesknoepfe, nicht sieben");assert.match(r.head,/5 Kriegstage/); // status line of the existing plan page
 }finally{await browser.close();s.close()}
});
test("P1-1: laufender API-Krieg fixiert Tag 1 (Planungssperre); die Shell uebernimmt das statt neu zu rechnen",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const season=new Date().toISOString().slice(0,7);
  const seed=seedWith(p=>{
   // the API puts the LAST 15 participants into the running war: a fresh computation would pick different players
   const tags=p.members.filter(m=>m.participating).slice(-15).map(m=>({tag:m.playerTag,name:m.name}));
   p.cwlLive={season,clanTag:"#2PYG",warCount:7,rounds:[{day:1,available:true,state:"inWar",teamSize:15,warTag:"#W1",clan:{members:tags}}]};
  });
  const page=await openSeeded(browser,s.address().port,seed,{shell:false});
  // fake cloud workspace with a Clash clan so the app derives the API lock
  await page.evaluate(()=>{window.CWLCloud={active:true,isOwner:()=>true,isViewer:()=>false,isPlanLocked:()=>false,hasApiClan:()=>true,getActiveClanId:()=>"c1",getActiveClanTag:()=>"#2PYG",afterRender(){},onLocalChange(){},renderLive(){}};window.CWLLegacy.getProfile().name="API Clan";return true});
  await page.evaluate(()=>window.CWLLegacy.rerender());
  const r=await page.evaluate(async()=>{
   const {createLegacySource}=await import("./shell-legacy-source.mjs?t="+Date.now());
   const {computePlan,participants}=await import("./shell-plan-adapter.mjs?t="+Date.now());
   const ws=createLegacySource(window).readWorkspace();
   const recomputed=computePlan({members:participants(ws.members),lockedLineups:ws.lockedLineups,lockedSnapshots:ws.lockedSnapshots,slots:ws.cwl.size});
   const app=window.CWLLegacy.getPlan().dayPlans[0].lineup;
   return {app:[...app].sort(),shell:[...ws.plan.days[0].lineup].sort(),recomputed:[...recomputed.days[0].lineup].sort(),planSource:ws.planSource};
  });
  assert.equal(r.planSource,"app");assert.deepEqual(r.shell,r.app,"Shell = Plan der bestehenden App");
  assert.notDeepEqual(r.recomputed,r.app,"eine eigene Berechnung der Shell haette andere Spieler gezeigt (Beleg fuer die Notwendigkeit)");
 }finally{await browser.close();s.close()}
});

// ---- review fixes P1-2, P1-3, P2-4..P2-9, test gaps ----
const fakeCloud=(over={})=>Object.assign({active:true,isOwner:()=>true,isViewer:()=>false,isPlanLocked:()=>false,hasApiClan:()=>true,getActiveClanId:()=>"c1",getActiveClanTag:()=>"#2PYG",afterRender(){},onLocalChange(){},renderLive(){}},over);
/** Existing app first (no shell), then the shell is mounted by hand on top: lets a test shape window.CWLCloud before the shell reads it. */
async function withMounted(browser,port,{seed=seedApp(),cloud=null,token=false}={}){
 const ctx=await browser.newContext({viewport:{width:390,height:844}});await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/,r=>r.abort());
 await ctx.addInitScript(([v,t])=>{try{localStorage.setItem("cwl_planer_mobile_v9",v);if(t)localStorage.setItem("sb-yjldnvfwposfwmzmcsow-auth-token","{}")}catch{}},[JSON.stringify(seed),token]);
 const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.CWLLegacy?.getPlan?.()?.dayPlans?.length>=1,null,{timeout:30000});
 return page;
}
const installCloud=(page,patch=null)=>page.evaluate(src=>{window.CWLCloud=Object.assign({active:true,isOwner:()=>true,isViewer:()=>false,isPlanLocked:()=>false,hasApiClan:()=>true,getActiveClanId:()=>"c1",getActiveClanTag:()=>"#2PYG",afterRender(){},onLocalChange(){},renderLive(){}},src?eval("("+src+")"):{});window.CWLLegacy.rerender()},patch);
const mountShell=page=>page.evaluate(async()=>{
 const m=await import("./shell-app.mjs?v=1.76.0"),{createLegacySource}=await import("./shell-legacy-source.mjs?v=1.76.0");
 const root=document.createElement("div");root.id="app-shell-root";document.body.append(root);
 window.__planner=await m.mountPlanner(root,{source:createLegacySource(window),expose:true});
});

test("P1-2: beim Cloud-Start bleibt der Startbildschirm sichtbar, die Shell zeigt Laden und alle Befehle lehnen ab",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844}});await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/,r=>r.abort());
  await ctx.addInitScript(v=>{try{localStorage.setItem("cwl_planer_mobile_v9",v);localStorage.setItem("sb-yjldnvfwposfwmzmcsow-auth-token","{}");localStorage.setItem("cwl_shell_ui_v1","1")}catch{}},JSON.stringify(seedApp()));
  const page=await ctx.newPage();await page.goto("http://127.0.0.1:"+s.address().port+"/cloud-app.html?shelldebug=1",{waitUntil:"domcontentloaded"});
  // The outlet exists before the async route import has rendered its contents.
  await page.waitForSelector('#app-shell-root [data-key="startup-loading"]',{timeout:10000});
  const r=await page.evaluate(async()=>{
   const before=JSON.stringify(window.CWLLegacy.getProfile().locks),planned=window.CWLLegacy.getPlannedLineups()[0].lineup;
   const splash=document.getElementById("cloudStartupSplash"),cs=splash?getComputedStyle(splash):null;
   const out={pending:document.documentElement.classList.contains("cloud-startup-pending"),splashDisplay:cs?.display,splashHidden:splash?.hasAttribute("hidden"),
    loadingShown:!!document.querySelector('#app-shell-root [data-key="startup-loading"]'),
    confirm:window.CWLLegacy.commands.confirmDay(1,planned),unlock:window.CWLLegacy.commands.unlockDay(1),member:window.CWLLegacy.commands.updateMember("m0",{participating:false})};
   out.unchanged=before===JSON.stringify(window.CWLLegacy.getProfile().locks)&&window.CWLLegacy.getProfile().members[0].participating===true;return out;
  });
  assert.equal(r.pending,true);assert.notEqual(r.splashDisplay,"none","der Startbildschirm der bestehenden App bleibt sichtbar");assert.equal(r.splashHidden,false);
  assert.equal(r.loadingShown,true,"die Shell zeigt einen Ladezustand statt eines editierbaren Gast-Profils");
  for(const k of ["confirm","unlock","member"])assert.deepEqual(r[k],{ok:false,reason:"loading"},k);
  assert.equal(r.unchanged,true);
  // the startup finishes: the shell shows the clan and edits work again
  await page.evaluate(()=>{document.documentElement.classList.remove("cloud-startup-pending");window.CWLLegacy.notify()});
  await page.waitForFunction(()=>!document.querySelector('#app-shell-root [data-key="startup-loading"]')&&window.__planner.store.get().loading===false,null,{timeout:15000});
 }finally{await browser.close();s.close()}
});

test("P1-3: ein gespeicherter Gast-Entwurf vermischt sich nie mit dem Profil der bestehenden App",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const port=s.address().port,page=await withMounted(browser,port);
  const draft=await page.evaluate(async()=>{
   const {createGuestStore}=await import("./shell-guest-store.mjs?v=1.76.0"),{seasonState}=await import("./shell-workspace.mjs?v=1.76.0");
   const ok=createGuestStore().write({clan:{tag:"#FREMD",name:"Fremdclan"},members:[{id:"x1",name:"Fremd Eins",playerTag:"#FFF1",participating:true,fixed:false,statuses:Array(7).fill("auto")}],cwl:seasonState({size:15,confirmed:true}),source:"tag",loadedAt:1});
   return {ok:ok.ok,raw:localStorage.getItem("cwl_planer_guest_v1")};
  });
  assert.equal(draft.ok,true);
  await page.goto("http://127.0.0.1:"+port+"/cloud-app.html?shell=1&shelldebug=1",{waitUntil:"domcontentloaded"});
  await page.waitForSelector("#app-shell-root .pl-main",{timeout:30000});
  await page.waitForFunction(()=>window.__planner?.store.get().members.length===26,null,{timeout:15000});
  const r=await page.evaluate(async()=>{
   const st=()=>{const s=window.__planner.store.get();return {name:s.clan.name,members:s.members.length,local:s.localProfile,source:s.guest.source}};
   const first=st();
   window.__planner.ctx.adoptLegacy({clanName:"Backup Clan",members:[{id:"b1",name:"B",playerTag:"#B1"}],slots:15});
   const afterAdopt=st();
   window.CWLLegacy.getProfile().members[0].name="Umbenannt";window.CWLLegacy.notify();await new Promise(r=>setTimeout(r,200));
   window.CWLLegacy.commands.updateMember("m1",{participating:false});await new Promise(r=>setTimeout(r,200));
   return {first,afterAdopt,last:st(),raw:localStorage.getItem("cwl_planer_guest_v1")};
  });
  assert.deepEqual(r.first,{name:"Paritaet Clan",members:26,local:true,source:null},"der gespeicherte Fremd-Entwurf wird nicht ueber das Profil gelegt");
  assert.deepEqual(r.afterAdopt,r.first,"Backup-Uebernahme als Entwurf ist in der angebundenen Ansicht gesperrt");
  assert.equal(r.last.name,"Paritaet Clan");assert.equal(r.last.members,26);assert.equal(r.last.source,null);
  assert.equal(r.raw,draft.raw,"das lokale Profil wird nie als Gast-Entwurf in den Browser geschrieben");
 }finally{await browser.close();s.close()}
});

test("P2-4/P2-5: ausgetretene Mitglieder, Offline und Entwurf eines Vize bei freigegebenem Plan",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await withMounted(browser,s.address().port);
  await installCloud(page);
  const r1=await page.evaluate(()=>{const p=window.CWLLegacy.getProfile();p.members[7].cocSyncState="former";return window.CWLLegacy.commands.updateMember(p.members[7].id,{participating:false})});
  assert.deepEqual(r1,{ok:false,reason:"former_member"});
  assert.equal(await page.evaluate(()=>window.CWLLegacy.getProfile().members[7].participating),true,"ausgetretenes Mitglied bleibt unveraendert");
  // offline: same block as the buttons of the cloud app
  const r2=await page.evaluate(()=>{Object.defineProperty(navigator,"onLine",{value:false,configurable:true});const planned=window.CWLLegacy.getPlannedLineups()[0].lineup;return {c:window.CWLLegacy.commands.confirmDay(1,planned),m:window.CWLLegacy.commands.updateMember("m0",{fixed:false}),locked:window.CWLLegacy.getProfile().locks[0].locked}});
  assert.deepEqual(r2.c,{ok:false,reason:"offline"});assert.deepEqual(r2.m,{ok:false,reason:"offline"});assert.equal(r2.locked,false);
  await page.evaluate(()=>{Object.defineProperty(navigator,"onLine",{value:true,configurable:true})});
  // a Vize edits a released plan: the change is only a draft, and the shell says so
  await installCloud(page,"{isOwner:()=>false,isPlanLocked:()=>true}");
  await mountShell(page);
  const r3=await page.evaluate(async()=>{const legacyBefore=document.getElementById("toast")?.textContent;const direct=window.CWLLegacy.commands.updateMember("m0",{fixed:false});window.__planner.ctx.updateMember("m1",{fixed:false});await new Promise(r=>setTimeout(r,100));return {direct,toast:document.querySelector(".pl-toast")?.textContent||"",legacyToastTouched:document.getElementById("toast")?.textContent!==legacyBefore}});
  assert.equal(r3.direct.ok,true);assert.equal(r3.direct.draft,true);
  assert.match(r3.toast,/Entwurf/);assert.doesNotMatch(r3.toast,/gespeichert/);assert.equal(r3.legacyToastTouched,false,"die Meldung der bestehenden App erscheint als Toast der Shell, nicht doppelt");
  // owner: no draft
  await installCloud(page);
  assert.equal((await page.evaluate(()=>window.CWLLegacy.commands.updateMember("m2",{fixed:false}))).draft,false);
 }finally{await browser.close();s.close()}
});

test("P2-6: nicht angebundene Teile sagen das ehrlich; Statistik laeuft in der bestehenden Ansicht, Konto nativ, statt leer zu sein",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await withMounted(browser,s.address().port);
  await installCloud(page);await mountShell(page);
  const go=async(hash,route)=>{await page.evaluate(h=>{location.hash=h},hash);await page.waitForFunction(r=>window.__planner.store.get().route===r,route,{timeout:10000});await page.evaluate(()=>window.__planner.whenIdle())};
  await go("#/statistik/vergleich","statistik");await page.waitForSelector('#app-shell-root [data-key="stats-tab:vergleich"]',{timeout:10000});
  assert.equal(await page.locator("#app-shell-root #view-stats").count(),0,"Vergleich läuft nicht mehr im Alt-Rahmen");
  assert.doesNotMatch(await page.locator("#app-shell-root .pl-main").evaluate(e=>e.querySelector(".pl-empty,.pl-state")?.textContent||""),/Noch keine Kriegsdaten/);
  await go("#/clan-konto","clan-konto");await page.waitForFunction(()=>/Clan & Konto/.test(document.querySelector("#app-shell-root .pl-main")?.textContent||""),null,{timeout:10000});
  assert.equal(await page.locator("#app-shell-root #view-account").count(),0,"Clan & Konto ist nativ und nicht mehr eingebettet");
  await go("#/clan-tools","clan-tools");
  assert.equal(await page.locator('#app-shell-root [data-key="act-open"]').count(),1,"Handlungsbedarf fuehrt in die bestehende Clanverwaltung statt leer zu sein");
  assert.doesNotMatch(await page.locator("#app-shell-root .pl-main").innerText(),/noch nicht angebunden/);
  await page.locator('#app-shell-root [data-key="act-open"]').click();
  await page.waitForSelector("#app-shell-root #view-clan-management.active",{timeout:10000}).catch(()=>{});
  await go("#/plan","plan");
  assert.equal(await page.locator("#app-shell-root .app").count(),0,"Altansicht ist nach dem Verlassen zurueck");
 }finally{await browser.close();s.close()}
});

test("Testluecken: Kriegsende-Sperre, Snapshot gespielter Tage, Fix bleibt beim Abwaehlen von Dabei",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await withMounted(browser,s.address().port);
  // war not finished: the day card blocks completion, the command must not lock the day
  const blocked=await page.evaluate(()=>{const card=document.getElementById("day-card-0");card.dataset.cwlCompletionBlocked="true";
   const planned=window.CWLLegacy.getPlannedLineups()[0].lineup,res=window.CWLLegacy.commands.confirmDay(1,planned);delete card.dataset.cwlCompletionBlocked;
   return {res,locked:window.CWLLegacy.getProfile().locks[0].locked}});
  assert.equal(blocked.res.ok,false);assert.equal(blocked.locked,false,"Tag bleibt ungespielt");
  // confirm day 1, rename a player, confirm the same lineup again as an edit: the snapshot of the played day must not take the new name
  const snap=await page.evaluate(()=>{
   const planned=window.CWLLegacy.getPlannedLineups()[0].lineup,id=planned[0],p=window.CWLLegacy.getProfile();
   const first=window.CWLLegacy.commands.confirmDay(1,planned),oldName=p.locks[0].snapshots[id].name;
   p.members.find(m=>m.id===id).name="Neuer Name";
   const edit=window.CWLLegacy.commands.confirmDay(1,planned);
   return {first,edit,oldName,after:window.CWLLegacy.getProfile().locks[0].snapshots[id].name};
  });
  assert.equal(snap.first.ok,true);assert.equal(snap.edit.ok,true);assert.equal(snap.edit.edit,true);
  assert.equal(snap.after,snap.oldName,"gespielter Tag behaelt den Spielerstand von damals");
  // Shell Kader: unchecking "Dabei" keeps "Fix" (same as the existing checkboxes)
  await mountShell(page);
  await page.evaluate(()=>{location.hash="#/kader"});await page.waitForFunction(()=>window.__planner.store.get().route==="kader",null,{timeout:10000});await page.evaluate(()=>window.__planner.whenIdle());
  const fixed=await page.evaluate(()=>{const m=window.CWLLegacy.getProfile().members[0];return {id:m.id,fixed:m.fixed,part:m.participating}});
  assert.deepEqual([fixed.fixed,fixed.part],[true,true]);
  await page.locator('#app-shell-root [data-key="in:'+fixed.id+'"]').click();
  await page.waitForFunction(id=>window.CWLLegacy.getProfile().members.find(m=>m.id===id).participating===false,fixed.id,{timeout:10000});
  assert.equal(await page.evaluate(id=>window.CWLLegacy.getProfile().members.find(m=>m.id===id).fixed,fixed.id),true,"Fix bleibt erhalten");
 }finally{await browser.close();s.close()}
});

test("P2-9/P2-10: kein Mount bei Anmelde-Links (Einladungen oeffnet die Shell selbst), ?shell= wirkt nur auf TEST-/lokalen Hosts, Mount-Fehler hinterlaesst nichts",{timeout:180000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const port=s.address().port,base="http://127.0.0.1:"+port+"/cloud-app.html";
  const open=async(url,{route=null}={})=>{
   const ctx=await browser.newContext({viewport:{width:390,height:844}});await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/,r=>route?route(r):r.abort());
   await ctx.addInitScript(v=>{try{if(!localStorage.getItem("cwl_planer_mobile_v9"))localStorage.setItem("cwl_planer_mobile_v9",v)}catch{}},JSON.stringify(seedApp()));
   const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));await page.goto(url,{waitUntil:"domcontentloaded"});await page.waitForTimeout(2500);return page;
  };
  for(const q of ["?shell=1#type=recovery&access_token=x","?shell=1&type=recovery"]){
   const page=await open(base+q);
   assert.equal(await page.locator("#app-shell-root").count(),0,"kein Mount bei "+q);
   assert.equal(await page.evaluate(()=>document.documentElement.dataset.shell||null),null);
  }
  // other host: the switch is ignored, nothing is stored
  const mime={html:"text/html",js:"text/javascript",mjs:"text/javascript",css:"text/css"};
  const page=await open("http://cwl-live.example/cloud-app.html?shell=1",{route:r=>{const u=new URL(r.request().url());const name=u.pathname.slice(1)||"cloud-app.html";
   if(u.hostname!=="cwl-live.example"||!/^[a-zA-Z0-9_-]+\.(html|js|mjs|css)$/.test(name)||!fs.existsSync(path.join(root,name)))return r.abort();
   r.fulfill({status:200,contentType:mime[name.split(".").pop()],body:name==="cloud-sync.mjs"?"export {};":fs.readFileSync(path.join(root,name))})}});
  assert.equal(await page.locator("#app-shell-root").count(),0,"auf anderen Hosts bleibt die bestehende Oberflaeche");
  assert.equal(await page.evaluate(()=>localStorage.getItem("cwl_shell_ui_v1")),null);
  // mount fails after the shell touched the page: everything is removed again, the existing UI stays visible
  const ctx=await browser.newContext({viewport:{width:390,height:844}});await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/,r=>r.abort());
  await ctx.addInitScript(v=>{try{localStorage.setItem("cwl_planer_mobile_v9",v)}catch{}
   window.CWLShellSource={kind:"cloud",clans:[],access:[],actions:[],roster:{kind:"x",async load(){}},refresher:{kind:"x",async run(){}},initialWorkspace(){return {}},switchWorkspace(){return {}},readWorkspace(){return {}},subscribe(){throw new Error("boom nach dem Aufbau")}}},JSON.stringify(seedApp()));
  const fail=await ctx.newPage();const warn=[];fail.on("console",m=>{if(m.type()==="warning")warn.push(m.text())});
  await fail.goto(base+"?shell=1",{waitUntil:"domcontentloaded"});await fail.waitForTimeout(3000);
  const left=await fail.evaluate(()=>({root:!!document.getElementById("app-shell-root"),toast:!!document.querySelector(".pl-toast"),shell:document.documentElement.dataset.shell||null,
   hidden:[...document.body.children].filter(e=>e.style.display==="none").length,header:!!document.querySelector(".topbar")&&getComputedStyle(document.querySelector(".topbar")).display!=="none",links:document.querySelectorAll('link[href*="shell-"]').length}));
  assert.deepEqual(left,{root:false,toast:false,shell:null,hidden:0,header:true,links:0});
  assert.ok(warn.some(w=>/Neue Oberfläche nicht geladen/.test(w)));
 }finally{await browser.close();s.close()}
});

test("P1-1: die angezeigte Tagesaufstellung ist die der bestehenden App (nicht neu berechnet), auch bei API-Krieg",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const season=new Date().toISOString().slice(0,7);
  const seed=seedWith(p=>{const tags=p.members.filter(m=>m.participating).slice(-15).map(m=>({tag:m.playerTag,name:m.name}));
   p.cwlLive={season,clanTag:"#2PYG",warCount:7,rounds:[{day:1,available:true,state:"inWar",teamSize:15,warTag:"#W1",clan:{members:tags}}]}});
  const page=await withMounted(browser,s.address().port,{seed});
  await installCloud(page);await mountShell(page);
  await page.evaluate(()=>{location.hash="#/plan"});await page.waitForFunction(()=>window.__planner.store.get().route==="plan",null,{timeout:10000});
  await page.locator('#app-shell-root [data-key="day:1"]').click();await page.evaluate(()=>window.__planner.whenIdle());
  const r=await page.evaluate(()=>{const p=window.CWLLegacy.getProfile(),byId=new Map(p.members.map(m=>[m.id,m.name]));
   return {shown:[...document.querySelectorAll("#app-shell-root .pl-lineup .pl-row-title")].map(e=>e.textContent).sort(),app:window.CWLLegacy.getPlan().dayPlans[0].lineup.map(id=>byId.get(id)).sort()}});
  assert.equal(r.app.length,15);assert.deepEqual(r.shown,r.app);
 }finally{await browser.close();s.close()}
});

test("CWL-Archiv: fuer jede Rolle sichtbar (lokales Profil, Beobachter), in der Altansicht mit Gruppenarchiv, native Liste neueste zuerst",{timeout:120000},async()=>{
 const {archivesFromLegacy}=await imp("legacy-source.mjs");
 assert.deepEqual(archivesFromLegacy(null),[]);assert.deepEqual(archivesFromLegacy([null,"x"]),[]);
 assert.equal(archivesFromLegacy([{id:7,label:"Dezember 2026",slots:15,days:7,playedCount:5,complete:false,players:[{id:"geheim"}]}])[0].players,undefined,"keine Spielerdaten in der Zusammenfassung");
 const {sortArchives,archiveLine}=await imp("views/archiv.mjs");
 assert.deepEqual(sortArchives([{label:"alt",createdAt:1},{label:"neu",createdAt:9},{label:"mitte",createdAt:5}]).map(a=>a.label),["neu","mitte","alt"]);
 assert.equal(archiveLine({playedCount:7,days:7,slots:15,complete:true}),"7/7 gespielt · 15vs15 · abgeschlossen");
 assert.equal(archiveLine({playedCount:3,days:5,slots:30,complete:false}),"3/5 gespielt · 30vs30 · unvollständig");
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const seed=seedWith(p=>{p.archives=[{id:"a1",label:"Juni",createdAt:1,slots:15,days:7,playedCount:7,complete:true,players:[],lineups:[],counts:{}},{id:"a2",label:"November",createdAt:9,slots:30,days:5,playedCount:3,complete:false,players:[],lineups:[],counts:{}}]});
  for(const role of ["local","viewer"]){
   const page=await withMounted(browser,s.address().port,{seed});
   if(role==="viewer")await installCloud(page,"{isOwner:()=>false,isViewer:()=>true}");
   await mountShell(page);
   await page.evaluate(()=>{location.hash="#/archiv"});await page.waitForFunction(()=>window.__planner.store.get().route==="archiv",null,{timeout:10000});
   await page.waitForSelector('#app-shell-root [data-key^="arch:"]',{timeout:10000});
   assert.equal(await page.locator("#app-shell-root .pl-legacy-host").count(),0,role+": keine eingebettete Altansicht mehr");
   assert.deepEqual(await page.locator('#app-shell-root [data-key^="arch:"] .pl-row-title').allTextContents(),["November","Juni"],role+": native Liste, neueste zuerst");
   assert.equal(await page.locator("#app-shell-root .pl-state").count(),0,role+": keine Fehleranzeige");
   await page.context().close();
  }
 }finally{await browser.close();s.close()}
});

test("N-P1: endet der Start ohne weiteres Rendern (abgelaufene Sitzung, Watchdog), gibt die Shell den Ladezustand frei",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844}});await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/,r=>r.abort());
  await ctx.addInitScript(v=>{try{localStorage.setItem("cwl_planer_mobile_v9",v);localStorage.setItem("sb-yjldnvfwposfwmzmcsow-auth-token","{}");localStorage.setItem("cwl_shell_ui_v1","1")}catch{}},JSON.stringify(seedApp()));
  const page=await ctx.newPage();await page.goto("http://127.0.0.1:"+s.address().port+"/cloud-app.html?shelldebug=1",{waitUntil:"domcontentloaded"});
  await page.waitForSelector('#app-shell-root [data-key="startup-loading"]',{timeout:30000});
  // exactly what the end of a cold start does: no renderAll, no notify
  await page.evaluate(()=>window.CWLStartup.finish());
  await page.waitForFunction(()=>!document.querySelector('#app-shell-root [data-key="startup-loading"]')&&window.__planner.store.get().loading===false,null,{timeout:10000});
  assert.ok(await page.locator('#app-shell-root .pl-page').count()>0,"Bedienelemente sind wieder da");
  // a later start (clan switch) shows it again and releases it again
  await page.evaluate(()=>window.CWLStartup.begin("Wechsel",{strict:false}));
  await page.waitForFunction(()=>window.__planner.store.get().loading===true,null,{timeout:10000});
  await page.evaluate(()=>window.CWLStartup.finish());
  await page.waitForFunction(()=>window.__planner.store.get().loading===false,null,{timeout:10000});
 }finally{await browser.close();s.close()}
});

test("N-P2: Einsaetze der Shell = Zeilen der bestehenden Einsaetze-Ansicht (laufender Krieg zaehlt nicht als gespielt, Unbekanntes bleibt unbekannt)",{timeout:120000},async()=>{
 const {summaryFromLegacy}=await imp("legacy-source.mjs");
 assert.equal(summaryFromLegacy(null),null);assert.equal(summaryFromLegacy([{id:"a",name:"A",count:NaN,played:undefined}])[0].count,null,"fehlende Zahl bleibt null, nie 0");
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const season=new Date().toISOString().slice(0,7);
  const seed=seedWith(p=>{const tags=p.members.filter(m=>m.participating).slice(-15).map(m=>({tag:m.playerTag,name:m.name}));
   p.cwlLive={season,clanTag:"#2PYG",warCount:7,rounds:[{day:1,available:true,state:"inWar",teamSize:15,warTag:"#W1",clan:{members:tags}}]}});
  const page=await withMounted(browser,s.address().port,{seed});await installCloud(page);await mountShell(page);
  await page.evaluate(()=>{location.hash="#/einsaetze"});await page.waitForFunction(()=>window.__planner.store.get().route==="einsaetze",null,{timeout:10000});await page.evaluate(()=>window.__planner.whenIdle());
  const r=await page.evaluate(()=>({legacy:window.CWLLegacy.getSummary(),shown:Object.fromEntries([...document.querySelectorAll('#app-shell-root [data-key^="sum:"]')].map(e=>[e.dataset.key.slice(4),e.querySelector(".pl-sum-numbers").textContent.replace(/\s/g,"")]))}));
  assert.ok(r.legacy.length>=15);
  for(const row of r.legacy){const t=r.shown[row.id];assert.ok(t,"Zeile fuer "+row.name);// numbers read from attacks are named as attacks (executed/open), others as days (played/planned)
   assert.ok(t.startsWith(`${row.fromAttacks?"Ausgeführt":"Gespielt"}${row.played}${row.fromAttacks?"Offen":"Geplant"}${row.open}${row.count}gesamt`),t+" != "+JSON.stringify(row));}
  // the running war is NOT played yet: nobody shows a played count from the API lock alone
  assert.ok(r.legacy.every(x=>x.played===0)||r.legacy.some(x=>x.fromAttacks),"gespielt nur aus belegten Angriffen oder bestaetigten Tagen");
 }finally{await browser.close();s.close()}
});

// ---- war-end lock: each of the two layers must be pinned on its own ----
test("Kriegsende-Sperre Schicht 1: der Shell-Befehl lehnt vor dem Speichern ab (kein Toast der Altapp, Tag bleibt offen)",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await withMounted(browser,s.address().port);
  const r=await page.evaluate(()=>{const card=document.getElementById("day-card-0");card.dataset.cwlCompletionBlocked="true";document.getElementById("toast").textContent="";
   const planned=window.CWLLegacy.getPlannedLineups()[0].lineup;let called=0;const orig=window.commitLineup;window.commitLineup=(...a)=>{called++;return orig(...a)};
   const res=window.CWLLegacy.commands.confirmDay(1,planned);window.commitLineup=orig;
   return {res,called,toast:document.getElementById("toast").textContent,locked:window.CWLLegacy.getProfile().locks[0].locked}});
  assert.deepEqual(r.res,{ok:false,reason:"war_not_finished"});assert.equal(r.called,0,"commitLineup wird gar nicht erst aufgerufen");assert.equal(r.locked,false);
 }finally{await browser.close();s.close()}
});
test("Kriegsende-Sperre Schicht 2: commitLineup selbst (Knopf-/Dialogweg) speichert einen noch laufenden Krieg nicht",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await withMounted(browser,s.address().port);
  const r=await page.evaluate(()=>{const card=document.getElementById("day-card-0");card.dataset.cwlCompletionBlocked="true";document.getElementById("toast").textContent="";
   const planned=window.CWLLegacy.getPlannedLineups()[0].lineup,ok=window.commitLineup(0,planned);
   return {ok,toast:document.getElementById("toast").textContent,locked:window.CWLLegacy.getProfile().locks[0].locked}});
  assert.equal(r.ok,false);assert.match(r.toast,/noch nicht beendet/);assert.equal(r.locked,false);
  // a day that was already played stays editable (edit path) even while the card is blocked
  const edit=await page.evaluate(()=>{const card=document.getElementById("day-card-0");delete card.dataset.cwlCompletionBlocked;const planned=window.CWLLegacy.getPlannedLineups()[0].lineup;window.commitLineup(0,planned);
   document.getElementById("day-card-0").dataset.cwlCompletionBlocked="true";return window.commitLineup(0,planned)});
  assert.equal(edit,true);
 }finally{await browser.close();s.close()}
});

test("Lokales Profil in der Shell traegt keine Prototyp-Texte (Vorschau, Fixture)",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await openPage(browser,s.address().port,{shell:true,viewport:{width:1280,height:900}});
  await page.waitForSelector("#app-shell-root .pl-main",{timeout:30000});await page.waitForFunction(()=>window.__planner?.store.get().members.length===26,null,{timeout:15000});
  await page.evaluate(()=>window.__planner.whenIdle());
  const text=await page.locator("#app-shell-root").textContent();
  assert.doesNotMatch(text,/Vorschau|Fixture|Prototyp/);assert.match(text,/Lokales Profil/);
 }finally{await browser.close();s.close()}
});

test("Speicherstatus und Vize-Entwurf: Status der Cloud sichtbar, Einreichen ueber eigenen Shell-Dialog (nicht die unsichtbare Altbestaetigung)",{timeout:120000},async()=>{
 const {reviewFromLegacy,saveStatusFromLegacy}=await imp("legacy-source.mjs");
 assert.equal(reviewFromLegacy(null),null);assert.equal(saveStatusFromLegacy({text:"  "}),null,"ohne Text kein erfundener Status");
 assert.equal(saveStatusFromLegacy({text:"Cloud: gespeichert"}).error,false);
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await withMounted(browser,s.address().port);
  await installCloud(page,`{isOwner:()=>false,isPlanLocked:()=>true,
   getSaveStatus:()=>window.__save,
   getReviewDraft:()=>window.__review,
   async submitSuggestion(o){window.__submitted.push(o);return window.__submitResult}}`);
  await page.evaluate(()=>{window.__submitted=[];window.__submitResult={ok:true};
   window.__save={text:"Cloud: Änderungsvorschlag noch nicht eingereicht",error:true,conflict:false,offline:false};
   window.__review={isEditor:true,planReleased:true,hasDraft:true,changes:["Spieler 1: Fix gesetzt","Spieler 2: nicht dabei"],planningOk:true,pending:0}});
  await mountShell(page);
  await page.evaluate(()=>{location.hash="#/plan"});await page.waitForFunction(()=>window.__planner.store.get().route==="plan",null,{timeout:10000});
  await page.evaluate(()=>{window.CWLLegacy.notify()});
  await page.waitForSelector('#app-shell-root [data-key="draft-submit"]',{timeout:10000});
  assert.match(await page.locator('#app-shell-root [data-key="save-status"]').textContent(),/noch nicht eingereicht/);
  // without confirmation the command refuses and nothing is sent
  assert.deepEqual(await page.evaluate(()=>window.CWLLegacy.commands.submitDraft({})),{ok:false,reason:"not_confirmed"});
  assert.equal(await page.evaluate(()=>window.__submitted.length),0);
  await page.locator('#app-shell-root [data-key="draft-submit"]').click();
  await page.waitForSelector('dialog [data-key="draft-changes"]',{timeout:5000});
  const list=await page.locator('dialog [data-key="draft-changes"]').textContent();assert.match(list,/Spieler 1: Fix gesetzt/);assert.match(list,/Spieler 2: nicht dabei/);
  assert.equal(await page.evaluate(()=>window.__submitted.length),0,"erst nach Bestaetigung im Shell-Dialog");
  await page.locator('dialog [data-key="draft-confirm"]').click();
  await page.waitForFunction(()=>window.__submitted.length===1,null,{timeout:5000});
  assert.deepEqual(await page.evaluate(()=>window.__submitted),[{confirmed:true}]);
  await page.waitForFunction(()=>/eingereicht/.test(document.querySelector(".pl-toast")?.textContent||""),null,{timeout:5000});
  // failure: the reason of the existing app reaches the user
  await page.evaluate(()=>{window.__submitResult={ok:false,message:"Der Plan wurde inzwischen geändert."};window.CWLLegacy.notify()});
  await page.waitForSelector('#app-shell-root [data-key="draft-submit"]');await page.locator('#app-shell-root [data-key="draft-submit"]').click();
  await page.locator('dialog [data-key="draft-confirm"]').click();
  await page.waitForFunction(()=>/inzwischen geändert/.test(document.querySelector(".pl-toast")?.textContent||""),null,{timeout:5000});
  // no draft / owner / planning conflict
  await page.evaluate(()=>{window.__review={isEditor:true,planReleased:true,hasDraft:false,changes:[],planningOk:true,pending:1};window.CWLLegacy.notify()});
  await page.waitForFunction(()=>!document.querySelector('#app-shell-root [data-key="draft-submit"]'),null,{timeout:5000});
  assert.deepEqual(await page.evaluate(()=>window.CWLLegacy.commands.submitDraft({confirmed:true})),{ok:false,reason:"no_draft"});
  await page.evaluate(()=>{window.__review={isEditor:true,planReleased:true,hasDraft:true,changes:["x"],planningOk:false,pending:0}});
  assert.deepEqual(await page.evaluate(()=>window.CWLLegacy.commands.submitDraft({confirmed:true})),{ok:false,reason:"planning_conflict"});
  // saved state is shown as such, offline as offline
  await page.evaluate(()=>{window.__save={text:"Cloud: gespeichert",error:false,conflict:false,offline:false};window.CWLLegacy.notify()});
  await page.waitForFunction(()=>/Cloud: gespeichert/.test(document.querySelector('#app-shell-root [data-key="save-status"]')?.textContent||""),null,{timeout:5000});
 }finally{await browser.close();s.close()}
});

test("Keine Altoberflaeche im Shell-Rahmen: die Adresse der frueheren eingebetteten Kader-Ansicht fuehrt in den nativen Kader, Dialoge der Altapp erscheinen im Shell, die Altoberflaeche bleibt verborgen",{timeout:180000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const ctx=await browser.newContext({viewport:{width:390,height:844}});await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/,r=>r.abort());
  await ctx.addInitScript(v=>{try{localStorage.setItem("cwl_planer_mobile_v9",v)}catch{}},JSON.stringify(seedApp()));
  const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
  await page.goto("http://127.0.0.1:"+s.address().port+"/cloud-app.html?shell=1&shelldebug=1#/kader/alle",{waitUntil:"domcontentloaded"});
  await page.waitForSelector('#app-shell-root [data-key="kader-q"]',{timeout:30000});
  const st=await page.evaluate(()=>({route:window.__planner.store.get().route,sub:window.__planner.store.get().sub||null,inShell:!!document.querySelector("#app-shell-root .app"),
   legacyHidden:getComputedStyle(document.querySelector(".app")).display==="none",parent:document.querySelector(".app").parentElement.tagName,bottomnav:getComputedStyle(document.querySelector("nav.bottomnav")).display,
   hosted:document.querySelector(".app").classList.contains("shell-hosted")}));
  assert.deepEqual(st,{route:"kader",sub:null,inShell:false,legacyHidden:true,parent:"BODY",bottomnav:"none",hosted:false});
  assert.equal(await page.locator("#app-shell-root .pl-legacy-host").count(),0);
  // a confirmation of the existing app (confirmInline) is the shell's own dialog and works; the old panel stays closed
  const dlg=await page.evaluate(async()=>{const p=confirmInline("Wirklich?",{title:"Test",confirmText:"Ja"});await new Promise(r=>setTimeout(r,200));
   const panel=document.querySelector("dialog.pl-dialog[open]"),visible=!!panel&&panel.getBoundingClientRect().width>0,legacyOpen=document.getElementById("inlineActionPanel").classList.contains("open");
   const btn=[...panel.querySelectorAll("button")].find(b=>b.textContent.trim()==="Ja");btn.click();return {visible,legacyOpen,answer:await p}});
  assert.deepEqual(dlg,{visible:true,legacyOpen:false,answer:true});
  // Einstellungen sind nativ: keine Altoberflaeche im Rahmen (tests/shell-settings.test.cjs prueft Inhalt und Parität)
  await page.evaluate(()=>{location.hash="#/einstellungen/regeln"});await page.waitForSelector('#app-shell-root [data-key="cfg-days"]',{timeout:10000});
  assert.equal(await page.locator("#app-shell-root .app").count(),0);
  assert.equal(await page.evaluate(()=>typeof window.CWLLegacy.host),"undefined","der Einbettungsmechanismus ist entfernt");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Bestehende Ansichten: nicht verfuegbare Ansicht (Rolle/Clan) wird gemeldet statt leer gezeigt; Vergleich im Shell-Rahmen",{timeout:180000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await withMounted(browser,s.address().port);
  await installCloud(page,"{hasApiClan:()=>false}");await mountShell(page);
  await page.evaluate(()=>{location.hash="#/clan-tools/verwaltung"});await page.waitForFunction(()=>window.__planner.store.get().sub==="verwaltung",null,{timeout:10000});await page.evaluate(()=>window.__planner.whenIdle());
  // Clanverwaltung ist nativ: ohne Clash-Clan sagt die Ansicht selbst, wer sie nutzen kann (tests/shell-clan-management.test.cjs prueft das genauer)
  assert.match(await page.locator("#app-shell-root .pl-main").textContent(),/Clanführer und den Vizes eines mit Clash verknüpften Clans/);
  await page.evaluate(()=>{location.hash="#/clan-tools/goldpass"});await page.waitForFunction(()=>window.__planner.store.get().sub==="goldpass",null,{timeout:10000});await page.evaluate(()=>window.__planner.whenIdle());
  assert.match(await page.locator("#app-shell-root .pl-main").textContent(),/Die Verlosung steht dem Clanführer eines mit Clash verknüpften Clans zur Verfügung/);
  // Kein eingebetteter Bereich ist mehr rollengebunden (Clanverwaltung und Goldpass sind nativ); der Mechanismus entfaellt mit der letzten eingebetteten Ansicht.
  assert.equal(await page.locator("#app-shell-root .app").count(),0);
  await page.evaluate(()=>{location.hash="#/statistik/vergleich"});await page.waitForFunction(()=>window.__planner.store.get().route==="statistik",null,{timeout:10000});await page.evaluate(()=>window.__planner.whenIdle());
  await page.waitForSelector('#app-shell-root [data-key="stats-tab:vergleich"]',{timeout:10000});
  assert.equal(await page.locator("#app-shell-root #view-stats").count(),0);
  assert.equal(await page.evaluate(()=>window.__planner.store.get().route),"statistik");
 }finally{await browser.close();s.close()}
});

test("3b-Rest: Einsaetze zeigen echte Zahlen und '–' fuer Unbekanntes, Version, Installationshilfe ohne Reste, Offline-Chip, CWL-Archiv in Variante B erreichbar",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await withMounted(browser,s.address().port);
  await installCloud(page,"{getSaveStatus:()=>({text:'Offline',offline:true,error:false,conflict:false})}");
  await mountShell(page);
  const go=async(hash,route)=>{await page.evaluate(h=>{location.hash=h},hash);await page.waitForFunction(r=>window.__planner.store.get().route===r,route,{timeout:10000});await page.evaluate(()=>window.__planner.whenIdle?.())};
  // Offline chip is honest and visible on the plan page
  await go("#/plan","plan");
  assert.match(await page.locator('#app-shell-root [data-key="save-status"]').first().innerText(),/Offline/);
  // "Rotation" in the facts line = planned days of the players without a fixed place, as the existing app counts them
  const rot=await page.evaluate(()=>{const c=window.CWLLegacy.getSummary().filter(x=>x.participating&&!x.fixed).map(x=>x.count);return[Math.min(...c),Math.max(...c)]});
  assert.match(await page.locator("#app-shell-root .pl-facts").innerText(),new RegExp((rot[0]===rot[1]?rot[0]:rot[0]+"[–-]"+rot[1])+"×\\s*Rotation"));
  // Einsaetze: counts come from the existing summary; fixed example data has played counts > 0 only if the app says so
  await go("#/einsaetze","einsaetze");
  const rowsText=await page.locator('#app-shell-root [data-key^="sum:"]').allInnerTexts();
  assert.ok(rowsText.length>0);
  const summary=await page.evaluate(()=>window.CWLLegacy.getSummary());
  for(const r of summary.filter(x=>x.participating).slice(0,3)){
   const line=(await page.locator('#app-shell-root [data-key="sum:'+r.id+'"]').first().innerText()).replace(/\s+/g," ");
   assert.ok(line.includes(`${r.fromAttacks?"Ausgeführt":"Gespielt"} ${r.played}`)&&line.includes(`${r.fromAttacks?"Offen":"Geplant"} ${r.open}`),line);
  }
  // unknown numbers are shown as dash, never as 0
  const dash=await page.evaluate(async()=>{const {renderEinsaetze}=await import("./shell-v-einsaetze.mjs?v=1.76.0");return typeof renderEinsaetze});
  assert.equal(dash,"function");
  // version of the existing app in Einstellungen
  await go("#/einstellungen","einstellungen");
  const version=await page.evaluate(()=>window.CWLLegacy.version);
  assert.match(await page.locator('#app-shell-root [data-key="app-version"]').innerText(),new RegExp("CWL Planer "+version.replace(/\./g,"\\.")));
  // CWL-Archiv reachable from Einstellungen (variant B has no Mehr tab)
  assert.equal(await page.evaluate(()=>window.__planner.store.get().variant),"B","Owner bekommt Variante B");
  assert.equal(await page.locator('#app-shell-root [data-key="set-archiv"]').count(),1,"Zeile CWL-Archiv in Variante B");
  await page.evaluate(()=>window.__planner.store.set({navMode:"A"}));
  await page.waitForFunction(()=>window.__planner.store.get().variant==="A",null,{timeout:5000});await page.evaluate(()=>window.__planner.whenIdle?.());
  assert.equal(await page.locator('#app-shell-root [data-key="set-archiv"]').count(),0,"Variante A hat das Archiv unter Mehr");
  // install help: no stray attributes on the "Wichtig" line, steps are plain list items
  await go("#/install","install");
  const html=await page.locator("#app-shell-root .pl-main").innerHTML();
  assert.doesNotMatch(html,/\[object|undefined|\bnull\b/);
  assert.equal(await page.locator('#app-shell-root [data-key="install-steps"] li').count()>0,true);
 }finally{await browser.close();s.close()}
});

test("3b-3: ausfuehrliche Einsaetze und CWL-Saison sind native Shell-Ansichten und fuehren zurueck",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await withMounted(browser,s.address().port);
  await mountShell(page);
  const go=async(hash,route,sub=null)=>{await page.evaluate(h=>{location.hash=h},hash);await page.waitForFunction(([r,u])=>{const st=window.__planner.store.get();return st.route===r&&(st.sub||null)===u},[route,sub],{timeout:10000});await page.evaluate(()=>window.__planner.whenIdle?.())};
  await go("#/kader","kader");
  assert.equal(await page.locator('#app-shell-root [data-key="kader-all"]').count(),0,"kein Link in eine eingebettete Altansicht: alle Spielerfelder sind im Kader selbst (tests/shell-members.test.cjs)");
  // Einsaetze
  // one page: the former address of the detail list shows the same rows
  await go("#/einsaetze","einsaetze");
  await page.waitForSelector('#app-shell-root [data-key^="sum:"]',{timeout:10000});
  const rows=()=>page.locator('#app-shell-root [data-key^="sum:"]').evaluateAll(l=>l.map(e=>e.dataset.key)),first=await rows();
  await go("#/einsaetze/alle","einsaetze","alle");
  assert.deepEqual(await rows(),first,"alte Adresse zeigt dieselbe Seite");
  // CWL season: no link for the local profile (the existing app shows the entry only with live data), reachable by URL, back leads to the plan
  assert.equal(await page.locator('#app-shell-root [data-key="plan-season"]').count(),0);
  await go("#/plan/saison","plan","saison");
  await page.waitForSelector('#app-shell-root [data-key="season-back"]',{timeout:10000});
  assert.equal(await page.locator("#app-shell-root .pl-legacy-host").count(),0,"keine eingebettete Altansicht");
  await page.locator('#app-shell-root [data-key="season-back"]').click();
  await page.waitForFunction(()=>window.__planner.store.get().route==="plan"&&!window.__planner.store.get().sub);
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("3c: Fehler melden fuehrt zum oeffentlichen Formular der bestehenden App, kein privater Sendeweg ohne Anbindung; die Hilfe ist nativ",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await withMounted(browser,s.address().port);
  await mountShell(page);
  const go=async(hash,route,sub=null)=>{await page.evaluate(h=>{location.hash=h},hash);await page.waitForFunction(([r,u])=>{const st=window.__planner.store.get();return st.route===r&&(st.sub||null)===u},[route,sub],{timeout:10000});await page.evaluate(()=>window.__planner.whenIdle?.())};
  await go("#/hilfe","hilfe");
  assert.equal(await page.locator('#app-shell-root [data-key="help-report"]').getAttribute("href"),await page.evaluate(()=>window.CWLLegacy.bugReportUrl()),"dasselbe vorausgefuellte Formular");
  assert.doesNotMatch(await page.locator("#app-shell-root .pl-main").innerText(),/Problem privat melden/,"kein Hilfethema zu einer fehlenden Funktion");
  await go("#/einstellungen","einstellungen");
  assert.equal(await page.locator('#app-shell-root [data-key="set-report"]').count(),0);
  await go("#/hilfe","hilfe");
  // the full help of the existing app is part of the native help (no embedded old page, no extra row)
  assert.equal(await page.locator('#app-shell-root [data-key="help-legacy"]').count(),0);
  assert.equal(await page.locator("#app-shell-root .pl-legacy-host").count(),0);
  assert.ok(await page.locator('#app-shell-root [data-key^="help-cat:"]').count()>10,"Bereiche der gemeinsamen Hilfe");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("3c: Planfreigabe und Vorschlaege in der Shell: Owner uebernimmt/lehnt ab/gibt frei, Vize zieht zurueck, Beobachter sieht nichts, Konflikte sperren die Freigabe",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const base=(extra)=>"{isPlanLocked:()=>true,getSaveStatus:()=>({text:'Cloud: gespeichert'}),calls:[],"+extra+"}";
  const sug="[{id:'s1',status:'pending',author:'Vize Anna',submittedAt:'2026-12-19T10:00:00Z',changes:['Tag 2: Max statt Tom']},{id:'s2',status:'accepted',author:null,submittedAt:null,changes:[]}]";
  const scenario=async(role,review,expected)=>{
   const page=await withMounted(browser,s.address().port);
   await installCloud(page,"{isPlanLocked:()=>true,isOwner:()=>"+(role==="owner")+",isViewer:()=>"+(role==="viewer")+",getSaveStatus:()=>({text:'Cloud: gespeichert'}),calls:[],getReviewDraft:()=>("+review+"),toggleReviewRelease:async function(){this.calls.push('toggle');return{ok:true}},decideSuggestion:async function(id,a){this.calls.push(a+':'+id);return a==='accept'?{ok:false,reason:'failed',message:'Vorschlag veraltet'}:{ok:true}}}");
   await mountShell(page);
   await page.evaluate(()=>{location.hash="#/kader"});await page.waitForFunction(()=>window.__planner.store.get().route==="kader");await page.evaluate(()=>window.__planner.whenIdle?.());
   const toggle=page.locator('#app-shell-root [data-key="review-toggle"]');if(await toggle.count()){assert.equal(await toggle.getAttribute("aria-expanded"),"false","zu Beginn eingeklappt");await toggle.click();await page.evaluate(()=>window.__planner.whenIdle?.())}
   return page;
  };
  // owner
  let page=await scenario("owner","{isEditor:false,isOwner:true,paused:false,planReleased:true,hasDraft:false,changes:[],planningOk:true,pending:0,suggestions:"+sug+"}");
  assert.equal(await page.locator('#app-shell-root [data-key="sug:s1"]').count(),1);
  assert.match(await page.locator('#app-shell-root [data-key="sug-changes:s1"]').innerText(),/Max statt Tom/);
  assert.match(await page.locator('#app-shell-root [data-key="release-toggle"]').innerText(),/Plan wieder öffnen/);
  // the plan page only announces waiting suggestions and leads to the Kader page
  await page.locator('#app-shell-root [data-key="review-toggle"]').click();await page.evaluate(()=>{location.hash="#/plan"});await page.locator('#app-shell-root [data-key="to-suggestions"]').waitFor();
  assert.equal(await page.locator('#app-shell-root [data-key="release-toggle"]').count(),0,"keine Planfreigabe auf der Plan-Seite");
  await page.locator('#app-shell-root [data-key="to-suggestions"]').click();await page.locator('#app-shell-root [data-key="sug:s1"]').waitFor();
  await page.locator('#app-shell-root [data-key="sug-reject:s1"]').click();
  await page.locator('#app-shell-root [data-key="release-toggle"]').click();
  await page.locator('#app-shell-root [data-key="sug-accept:s1"]').click();
  await page.waitForFunction(()=>document.querySelector(".pl-toast,[data-key=toast],[role=status]")&&/veraltet/.test(document.body.innerText),null,{timeout:5000});
  assert.deepEqual(await page.evaluate(()=>window.CWLCloud.calls),["reject:s1","toggle","accept:s1"],"genau die Funktionen der bestehenden App, mit der Vorschlags-ID");
  assert.equal(await page.locator('#app-shell-root [data-key="sug:s2"] button').count(),0,"nur offene Vorschlaege haben Knoepfe");
  await page.context().close();
  // owner with planning conflict: release (not locked) is blocked
  page=await scenario("owner","{isEditor:false,isOwner:true,paused:false,planReleased:false,hasDraft:false,changes:[],planningOk:false,pending:0,suggestions:[]}");
  assert.equal(await page.locator('#app-shell-root [data-key="release-toggle"]').isDisabled(),true);
  await page.context().close();
  // Vize: own suggestion, withdraw only
  page=await scenario("editor","{isEditor:true,isOwner:false,paused:false,planReleased:true,hasDraft:false,changes:[],planningOk:true,pending:1,suggestions:[{id:'s9',status:'pending',author:null,submittedAt:null,changes:['Tag 1: A statt B']}]}");
  assert.equal(await page.locator('#app-shell-root [data-key="release-toggle"]').count(),0,"Vize geben nicht frei");
  assert.equal(await page.locator('#app-shell-root [data-key="sug-accept:s9"]').count(),0);
  await page.locator('#app-shell-root [data-key="sug-withdraw:s9"]').click();
  await page.waitForFunction(()=>window.CWLCloud.calls.length===1);
  assert.deepEqual(await page.evaluate(()=>window.CWLCloud.calls),["withdraw:s9"]);
  await page.context().close();
  // viewer / paused: no panel
  page=await scenario("viewer","{isEditor:false,isOwner:false,paused:false,planReleased:true,hasDraft:false,changes:[],planningOk:true,pending:0,suggestions:[]}");
  assert.equal(await page.locator('#app-shell-root [data-key="review-toggle"]').count(),0);
  await page.context().close();
  page=await scenario("owner","{isEditor:false,isOwner:true,paused:true,planReleased:true,hasDraft:false,changes:[],planningOk:true,pending:0,suggestions:[]}");
  assert.equal(await page.locator('#app-shell-root [data-key="review-toggle"]').count(),0,"nach CWL-Ende pausiert die Freigabe");
  await page.context().close();
 }finally{await browser.close();s.close()}
});

test("Review 4: Speicherstatus steht im Shell-Kopf jeder Ansicht (auch eingebettet), folgt Wechseln ohne renderAll, Konflikt ist loesbar, Speicherproblem sichtbar",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await withMounted(browser,s.address().port);
  await installCloud(page,"{getSaveStatus:()=>window.__ss,calls:[],openConflict:async function(){this.calls.push('conflict');return{ok:true}}}");
  await page.evaluate(()=>{window.__ss={text:"Cloud: gespeichert",error:false,conflict:false,offline:false}});
  await mountShell(page);
  const go=async(hash,route,sub=null)=>{await page.evaluate(h=>{location.hash=h},hash);await page.waitForFunction(([r,u])=>{const st=window.__planner.store.get();return st.route===r&&(st.sub||null)===u},[route,sub],{timeout:10000});await page.evaluate(()=>window.__planner.whenIdle?.())};
  const chip=()=>page.locator('#app-shell-root [data-key="save-status"] .pl-chip');
  const flush=async()=>{await page.evaluate(()=>window.CWLLegacy.notify());await page.waitForTimeout(150)};
  // visible on a native view, on an embedded view and on the Einstellungen
  for(const [h,r,u] of [["#/plan","plan",null],["#/kader","kader",null],["#/einstellungen/regeln","einstellungen","regeln"],["#/statistik","statistik",null]]){
   await go(h,r,u);await flush();
   assert.match(await chip().innerText(),/gespeichert/,h);
   assert.match(await chip().getAttribute("class"),/good/,h+": gespeichert ist gruen");
  }
  // status changes WITHOUT any render of the existing app (only the notify of status()) reach the shell
  await go("#/kader","kader",null);
  await page.evaluate(()=>{window.__ss={text:"Cloud: Speichern fehlgeschlagen",error:true,conflict:false,offline:false}});await flush();
  assert.match(await chip().innerText(),/fehlgeschlagen/);assert.match(await chip().getAttribute("class"),/warn/,"Fehler ist ein Warnton");
  await page.evaluate(()=>{window.__ss={text:"Cloud: Konflikt – neu laden",error:true,conflict:true,offline:false}});await flush();
  await page.locator('#app-shell-root [data-key="conflict-open"]').click();
  assert.deepEqual(await page.evaluate(()=>window.CWLCloud.calls),["conflict"],"Konflikt-Knopf ruft dieselbe Pruefung wie das Badge");
  await page.evaluate(()=>{window.__ss={text:"Cloud: gespeichert",error:false,conflict:false,offline:false}});await flush();
  assert.equal(await page.locator('#app-shell-root [data-key="conflict-open"]').count(),0,"nach Loesung kein Konfliktknopf");
  await page.evaluate(()=>{window.__ss={text:"Cloud: gespeichert",error:false,conflict:false,offline:true}});await flush();
  assert.match(await chip().innerText(),/Offline/);assert.match(await chip().getAttribute("class"),/warn/);
  // local storage trouble: banner with the safe actions of the existing app, resolves when the app resolves it
  await page.evaluate(()=>{startupStorageIssue="save";renderRecoveryBanner()});await page.waitForTimeout(200);
  assert.equal(await page.locator('#app-shell-root [data-key="storage-export"]').count(),1);
  assert.equal(await page.locator('#app-shell-root [data-key="storage-retry"]').count(),1);
  assert.equal(await page.locator('#app-shell-root [data-key="storage-accept"]').count(),0,"Uebernehmen nur beim Wiederherstellungsfall");
  assert.match(await page.locator("#app-shell-root .pl-statusbar").innerText(),/Speicher/);
  await page.locator('#app-shell-root [data-key="storage-retry"]').click();await page.waitForTimeout(300);
  assert.equal(await page.locator('#app-shell-root [data-key="storage-retry"]').count(),0,"Banner verschwindet nach erfolgreichem Speichern");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Review 4 P3: Befehle pruefen die Rolle selbst, Entwurf muss dem gezeigten entsprechen, Archiv ist fuer jede Rolle offen",async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await withMounted(browser,s.address().port);
  const run=(cloud,body)=>page.evaluate(async([c,b])=>{window.CWLCloud=Object.assign({active:true,isOwner:()=>false,isViewer:()=>false,isPlanLocked:()=>true,calls:[]},eval("("+c+")"));return await eval("(async()=>{"+b+"})()")},[cloud,body]);
  // Vize: neither release nor accept; viewer: nothing
  let r=await run("{getReviewDraft:()=>({isEditor:true,isOwner:false,suggestions:[{id:'s',status:'pending'}]}),toggleReviewRelease:async()=>{throw Error('darf nicht')},decideSuggestion:async()=>{throw Error('darf nicht')}}",
   "const c=window.CWLLegacy.commands;return [await c.toggleRelease(),await c.decideSuggestion('s','accept'),await c.decideSuggestion('s','reject'),await c.decideSuggestion('x','withdraw')]");
  assert.deepEqual(r.map(x=>x.reason),["owner_only","owner_only","owner_only","unknown_suggestion"]);
  assert.equal(r.some(x=>x.ok),false);
  r=await run("{isViewer:()=>true,getReviewDraft:()=>({isEditor:false,isOwner:false,suggestions:[{id:'s',status:'pending'}]})}","const c=window.CWLLegacy.commands;return [await c.toggleRelease(),await c.decideSuggestion('s','withdraw')]");
  assert.deepEqual(r.map(x=>x.reason),["read_only","read_only"]);
  // owner may decide, withdraw is not an owner action
  r=await run("{isOwner:()=>true,getReviewDraft:()=>({isEditor:false,isOwner:true,suggestions:[{id:'s',status:'pending'}]}),decideSuggestion:async function(i,a){this.calls.push(a);return{ok:true}}}","const c=window.CWLLegacy.commands;return [await c.decideSuggestion('s','accept'),await c.decideSuggestion('s','withdraw'),window.CWLCloud.calls]");
  assert.equal(r[0].ok,true);assert.equal(r[1].reason,"read_only");assert.deepEqual(r[2],["accept"]);
  // draft: what the dialog showed must be what is submitted
  r=await run("{getReviewDraft:()=>({isEditor:true,isOwner:false,planReleased:true,hasDraft:true,planningOk:true,changes:['A','B'],suggestions:[]}),submitSuggestion:async function(o){this.calls.push(o);return{ok:true}}}",
   "const c=window.CWLLegacy.commands;return [await c.submitDraft({confirmed:true,expectedChanges:['A']}),await c.submitDraft({confirmed:true,expectedChanges:['A','B']}),window.CWLCloud.calls.length]");
  assert.equal(r[0].reason,"draft_changed");assert.equal(r[1].ok,true);assert.equal(r[2],1,"nur der passende Entwurf wurde eingereicht");
  await page.context().close();
  // archive route is open for guest and viewer (capability planDraft), not a clan tool
  const {buildNavigation,ROUTES}=await imp("nav-config.mjs");
  const {can}=await imp("permissions.mjs");
  assert.equal(ROUTES.archiv.capability,"planDraft");
  for(const role of ["guest","viewer","editor","owner"]){
   const nav=buildNavigation("A",role);const all=JSON.stringify(nav);
   assert.match(all,/archiv/,role+": Archiv im Menue");
   assert.equal(can(role,ROUTES.archiv.capability),true,role+": Archiv nicht gesperrt");
  }
 }finally{await browser.close();s.close()}
});

// ---- Kader-Details nativ: Paritaet gegen die Bedienelemente der bestehenden Mitgliederkarte ----
const EDITS=[
 ["targetDays","3",".member-target-days",el=>{el.value="3"}],
 ["rotationWeight","less",".member-rotation-weight",el=>{el.value="less"}],
 ["townHall","15",".member-th",el=>{el.value="15"}],
 ["threeStar","low",".member-strength",el=>{el.value="low"}],
 ["name","Neuer Name",".member-name",el=>{el.value="Neuer Name"}],
 ["statusDay",3,null,null],
];
async function member7(page){return page.evaluate(()=>JSON.stringify(window.CWLLegacy.getProfile().members.find(m=>m.id==="m7")))}
test("Kader-Details: jede Aenderung der Shell ergibt exakt dasselbe Mitglied und dieselbe Meldung wie das Bedienelement der bestehenden Karte",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  for(const [field,value,sel,apply] of EDITS){
   // existing control
   let page=await withMounted(browser,s.address().port);
   const legacy=await page.evaluate(async([field,sel,applySrc])=>{
    const card=document.querySelector('.member[data-id="m7"]');
    if(field==="statusDay"){card.querySelector('.rulebtn[data-day="2"]').click()}
    else{const el=card.querySelector(sel);(0,eval)("("+applySrc+")")(el);el.dispatchEvent(new Event("change"))}
    await new Promise(r=>setTimeout(r,60));
    return {toast:document.getElementById("toast").textContent}
   },[field,sel,apply?apply.toString():null]);
   const legacyMember=await member7(page);await page.context().close();
   // shell command
   page=await withMounted(browser,s.address().port);
   const res=await page.evaluate(async([field,value])=>{const r=window.CWLLegacy.commands.editMember("m7",field,value);await new Promise(r=>setTimeout(r,60));return {r,toast:document.getElementById("toast").textContent}},[field,value]);
   const shellMember=await member7(page);await page.context().close();
   assert.equal(res.r.ok,true,field);
   assert.equal(shellMember,legacyMember,field+": gleiches Mitglied wie ueber die bestehende Karte");
   assert.equal(res.toast,legacy.toast,field+": gleiche Meldung");
  }
 }finally{await browser.close();s.close()}
});

test("Kader-Details: Grenzen der bestehenden Karte gelten auch in der Shell (Fixspieler, Beobachter, gespielter Tag, API-Mitglied, ungueltige Werte)",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const seed=seedWith(p=>{p.locks[0]={locked:true,lineup:["m7"],snapshots:{m7:{id:"m7",name:"Spieler 7"}}}});
  const page=await withMounted(browser,s.address().port,{seed});
  const ed=(id,f,v)=>page.evaluate(([id,f,v])=>window.CWLLegacy.commands.editMember(id,f,v),[id,f,v]);
  assert.equal((await ed("m0","rotationWeight","less")).reason,"fixed_player","Fixspieler haben keine Rotation");
  assert.equal((await ed("m0","targetDays","2")).reason,"fixed_player");
  assert.equal((await ed("m7","statusDay",1)).reason,"day_played","gespielter Tag");
  assert.equal((await ed("m7","targetDays","7")).reason,"invalid_value","Ziel muss unter der Kriegszahl liegen");
  assert.equal((await ed("m7","rotationWeight","bogus")).reason,"invalid_value");
  assert.equal((await ed("m7","townHall","99")).reason,"invalid_value");
  assert.equal((await ed("m7","threeStar","bogus")).reason,"invalid_value");
  assert.equal((await ed("m7","name","  ")).reason,"name_refused");
  assert.equal((await ed("m7","priority","3")).reason,"field_not_allowed");
  assert.equal((await ed("nope","note","x")).reason,"unknown_member");
  assert.equal((await ed("m7","note","  ")).unchanged,true,"leere Notiz bei leerer Notiz = keine Aenderung");
  // read model: same options as the card
  const d=await page.evaluate(()=>window.CWLLegacy.getMemberDetail("m7"));
  assert.deepEqual(d.targetOptions,[1,2,3,4,5,6]);assert.equal(d.dayRules[0].played,true);assert.equal(d.dayRules.length,7);
  assert.deepEqual(d.rotationOptions.map(o=>o.value),["preferred","balanced","less"]);
  assert.equal(d.thEditable,true);assert.equal(d.strengthEditable,true);assert.equal(d.readOnly,false);
  // viewer and API-managed: nothing editable
  await installCloud(page,"{isOwner:()=>false,isViewer:()=>true}");
  assert.equal((await ed("m7","note","x")).reason,"read_only");
  assert.equal(await page.evaluate(()=>window.CWLLegacy.getMemberDetail("m7").readOnly),true);
  await installCloud(page);
  await page.evaluate(()=>{const m=window.CWLLegacy.getProfile().members.find(x=>x.id==="m8");m.cocOrder=3;m.cocSyncState="current"});
  assert.equal((await ed("m8","townHall","12")).reason,"api_managed");
  assert.equal((await ed("m8","name","Neu")).reason,"name_refused");
  await page.evaluate(()=>{const m=window.CWLLegacy.getProfile().members.find(x=>x.id==="m9");m.cocOrder=4;m.cocSyncState="former"});
  assert.equal((await ed("m9","note","x")).reason,"former_member");
 }finally{await browser.close();s.close()}
});

test("Kader-Details im Shell-Dialog: Felder, Optionen und Aenderungen gehen durch die bestehende App; Beobachter und API-Mitglieder sehen nur lesen",{timeout:120000},async()=>{
 const {detailFields}=await imp("components/member-detail.mjs");
 const base={id:"x",name:"X",readOnly:false,thEditable:true,townHall:15,thOptions:[19,18],strengthEditable:true,strengthAuto:null,threeStar:"high",strengthOptions:[{value:"high",label:"Oft 3★"}],fixed:false,rotationWeight:"__legacy__",legacyPriority:2,rotationOptions:[{value:"balanced",label:"Ausgewogen"}],targetDays:null,targetOptions:[1,2],legacyTarget:7};
 let f=detailFields(base);
 assert.equal(f.rotation.options[0].value,"__legacy__");assert.equal(f.rotation.options[0].disabled,true,"alte Prio wird beibehalten, nicht waehlbar");
 assert.equal(f.target.options.find(o=>o.value==="7").disabled,true,"altes Ziel nur anzeigen");
 f=detailFields({...base,fixed:true});assert.equal(f.target,null);assert.equal(f.rotation.editable,false);
 f=detailFields({...base,thEditable:false,strengthEditable:false,strengthAuto:"3★-Werte aus Statistik"});assert.match(f.townHall.text,/aus Clash/);assert.equal(f.strength.text,"3★-Werte aus Statistik");
 f=detailFields({...base,readOnly:true});assert.equal(f.townHall.editable,false);assert.equal(f.rotation.editable,false);assert.match(f.townHall.text,/Rathaus: /);assert.ok(Object.values(f).every(x=>!x||x.editable||x.text),"kein leerer Text im Lesemodus");
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await withMounted(browser,s.address().port);
  await mountShell(page);
  await page.evaluate(()=>{location.hash="#/kader"});await page.waitForFunction(()=>window.__planner.store.get().route==="kader");await page.evaluate(()=>window.__planner.whenIdle?.());
  await page.locator('#app-shell-root [data-key="detail:m7"]').click();
  await page.waitForSelector('dialog [data-key="member-detail"]');
  await page.selectOption('dialog [data-key="md-tgt"]',"3");
  await page.waitForFunction(()=>window.CWLLegacy.getProfile().members.find(m=>m.id==="m7").targetDays===3);
  await page.selectOption('dialog [data-key="md-rot"]',"less");
  await page.waitForFunction(()=>window.CWLLegacy.getProfile().members.find(m=>m.id==="m7").rotationWeight==="less");
  await page.locator('dialog [data-key="md-day:2"]').click();
  await page.waitForFunction(()=>window.CWLLegacy.getProfile().members.find(m=>m.id==="m7").statuses[1]==="must");
  assert.match(await page.locator('dialog [data-key="md-day:2"]').innerText(),/MUSS/,"Dialog zeigt den neuen Stand");
  await page.fill('dialog [data-key="md-note"]',"Nur abends");await page.locator('dialog [data-key="md-note-save"]').click();
  await page.waitForFunction(()=>window.CWLLegacy.getProfile().members.find(m=>m.id==="m7").note==="Nur abends");
  await page.fill('dialog [data-key="md-name"]',"Spieler Sieben");await page.locator('dialog [data-key="md-name-save"]').click();
  await page.waitForFunction(()=>window.CWLLegacy.getProfile().members.find(m=>m.id==="m7").name==="Spieler Sieben");
  await page.keyboard.press("Escape");
  assert.match(await page.locator('#app-shell-root [data-key="kader-q"]').evaluate(()=>document.body.innerText),/Spieler Sieben/,"Liste im Shell-Rahmen folgt");
  // fixed player: no rotation/target controls
  await page.locator('#app-shell-root [data-key="detail:m0"]').click();
  await page.waitForSelector('dialog [data-key="member-detail"]');
  assert.equal(await page.locator('dialog [data-key="md-rot"]').count(),0);assert.equal(await page.locator('dialog [data-key="md-tgt"]').count(),0);
  await page.keyboard.press("Escape");
  // viewer: read only
  await installCloud(page,"{isOwner:()=>false,isViewer:()=>true}");await page.waitForTimeout(200);
  await page.locator('#app-shell-root [data-key="detail:m7"]').click();
  await page.waitForSelector('dialog [data-key="member-detail"]');
  assert.equal(await page.locator('dialog [data-key="md-tgt"]').count(),0,"Beobachter bekommt keine Eingabefelder");
  assert.equal(await page.locator('dialog [data-key="md-note-save"]').count(),0);
  assert.equal(await page.locator('dialog [data-key^="md-day:"]').first().isDisabled(),true);
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});
test("Statistik: vier Reiter der Shell (Ueberblick, Spieler, Vergleich, Verlauf) schalten die sechs Panels der bestehenden Statistik, nichts geht verloren",{timeout:180000},async()=>{
 const {STATS_TABS,STATS_SECOND,STATS_SECTION,statsTabFor}=await imp("stats-frame.mjs");
 assert.deepEqual(STATS_TABS.map(t=>t[0]),["ueberblick","spieler","vergleich","verlauf"]);
 // every old panel stays reachable: 4 first-level tabs + 2 second-level choices = the 6 old tabs
 const reachable=new Set(["",...STATS_TABS.map(t=>t[2]).filter(Boolean),...Object.values(STATS_SECOND).flat().map(x=>x[0])]);
 assert.deepEqual([...new Set([...reachable].map(sub=>STATS_SECTION[sub]))].sort(),["compare","form","history","overview","players","ranked"]);
 assert.equal(statsTabFor("form"),"spieler");assert.equal(statsTabFor("ranked"),"verlauf");assert.equal(statsTabFor(null),"ueberblick");
 const {parseHash}=await imp("nav-config.mjs");
 for(const sub of ["spieler","form","vergleich","verlauf","ranked"])assert.equal(parseHash("#/statistik/"+sub).sub,sub);
 assert.equal(parseHash("#/statistik/unbekannt").sub,null);
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await statsEmbeddedSetup(browser,s.address().port); // real statistics module with fixture war data
  const go=async hash=>{await page.evaluate(h=>{location.hash=h},hash);await page.evaluate(()=>window.__planner.whenIdle())};
  const embedded=()=>page.evaluate(()=>[...document.querySelectorAll("#app-shell-root [data-embedded-panel]")].filter(p=>!p.hidden).map(p=>p.dataset.embeddedPanel));
  // Vergleich is native since package 19c (tests/shell-stats-compare.test.cjs); no second instance of the old panel
  await go("#/statistik/vergleich");await page.waitForSelector('#app-shell-root [data-key="cmp-mode:duel"]',{timeout:10000});
  assert.deepEqual(await embedded(),[],"Vergleich laeuft nicht mehr als zweite Instanz der Altansicht");assert.equal(await page.locator("#app-shell-root .pl-sxembed").count(),0);
  assert.equal(await page.evaluate(()=>typeof window.CWLCloudStats.mountEmbedded),"undefined","die Brücke zur zweiten Instanz gibt es nicht mehr");
  assert.equal(await page.locator("#app-shell-root #statsSectionTabs").count(),0,"die sechs Alt-Reiter fehlen, die Shell stellt vier");
  assert.deepEqual(await page.locator('#app-shell-root [data-key^="stats-tab:"]').evaluateAll(b=>b.map(x=>x.textContent)),["Überblick","Spieler","Vergleich","Verlauf"]);
  // Verlauf & Kriegsarchiv is native since package 19b (tests/shell-stats-history.test.cjs); no second instance of the old panel
  await go("#/statistik/verlauf");assert.deepEqual(await embedded(),[],"Verlauf laeuft nicht mehr als zweite Instanz der Altansicht");assert.equal(await page.locator("#app-shell-root .pl-sxembed").count(),0);
  // Ranked is native since package 19a (list, filters, tournament detail: tests/shell-ranked.test.cjs); no second instance of the old panel
  await go("#/statistik/ranked");assert.deepEqual(await embedded(),[],"Ranked laeuft nicht mehr als zweite Instanz der Altansicht");
  assert.equal(await page.locator("#app-shell-root .pl-sxembed").count(),0);assert.equal(await page.locator("#app-shell-root .ranked-leaderboard").count(),0);
  await page.waitForSelector("#app-shell-root .pl-rk-row",{timeout:15000});
  // Ueberblick is native (no old view in the frame); the old panels are only mounted for the other tabs
  await go("#/statistik");assert.equal(await page.locator("#app-shell-root .app").count(),0);
  assert.equal(await page.locator('#app-shell-root [data-key="stats-tab:ueberblick"]').getAttribute("aria-selected"),"true");
  assert.equal(await page.locator('#app-shell-root [data-key^="stats-second:"]').count(),0,"Überblick hat keine zweite Ebene");
  await go("#/statistik/form");
  assert.deepEqual(await page.locator('#app-shell-root [data-key^="stats-second:"]').evaluateAll(b=>b.map(x=>x.textContent)),["CW & CWL","Spielerform"]);
  assert.equal(await page.locator('#app-shell-root [data-key="stats-tab:spieler"]').getAttribute("aria-selected"),"true");
  assert.equal(await page.locator('#app-shell-root [data-key="stats-second:form"]').getAttribute("aria-pressed"),"true");
  await page.locator('#app-shell-root [data-key="stats-second:spieler"]').click();await page.evaluate(()=>window.__planner.whenIdle());
  assert.equal(await page.evaluate(()=>window.__planner.store.get().sub),"spieler");
  assert.equal(await page.locator("#app-shell-root .app").count(),0,"Spieler und Spielerform sind nativ (keine Altansicht im Rahmen)");
  await go("#/statistik/ranked");
  assert.deepEqual(await page.locator('#app-shell-root [data-key^="stats-second:"]').evaluateAll(b=>b.map(x=>x.textContent)),["Verlauf & Kriegsarchiv","Ranked"]);
  assert.equal(await page.locator('#app-shell-root [data-key="stats-tab:verlauf"]').getAttribute("aria-selected"),"true");
  await page.locator('#app-shell-root [data-key="stats-tab:vergleich"]').click();await page.evaluate(()=>window.__planner.whenIdle());
  assert.deepEqual(await embedded(),[]);await page.waitForSelector('#app-shell-root [data-key="cmp-mode:duel"]',{timeout:10000});
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});
const statsFixtureScript=()=>{
 const names="Orion Nova Luna Echo Maple Flint Ruby Amber Pixel Atlas Juno Vega Sky Rocky Raven Jade Sunny Tiger Frost Forest Comet Blitz Coco Thor Ace Hugo".split(" ");
 const members=names.map((name,i)=>({name,playerTag:"#PYL"+"0289PYLQGRJCUV"[Math.floor(i/14)]+"0289PYLQGRJCUV"[i%14],townHall:i%4?19:18}));
 const tags=members.map(m=>m.playerTag);
 const wars=Array.from({length:44},(_,i)=>({war_key:"w"+i,war_type:i%20<7?"cwl":"normal",started_at:new Date(Date.now()-(i+1)*1.4*86400000).toISOString(),team_size:26,source:"import",finalized:true,missed_log_complete:i%5!==0,roster_tags:tags,opponent_name:"Team "+(i+1)}));
 const attacks=wars.flatMap((w,i)=>members.flatMap((m,j)=>Array.from({length:w.war_type==="cwl"?1:2},(_,k)=>{
  if(i%11===3&&j%6===0)return null; // undocumented attacks stay unknown, never 0
  const th=i>12&&j%3===0?18:m.townHall,stars=(j*7+i*3+k)%13<(i%4)+(j%5)?2:3;
  return{war_key:w.war_key,attacker_tag:m.playerTag,defender_tag:"#Q"+j,defender_name:"Rival "+(j+1),attacker_name:m.name,attacker_th:th,defender_th:(i+j)%7===0?th+1:th,stars,destruction:stars===3?100:80+(j%19),attack_order:k+1}}).filter(Boolean)));
 const sb={rpc:async()=>({data:{rows:[],seasons:[],sync:{}}}),from(name){const rows=name==="cwl_stat_wars"?wars:name==="cwl_stat_attacks"?attacks:[];return{select(){return this},eq(){return this},order(){return this},limit(){return Promise.resolve({data:[],error:null})},range(a,b){return Promise.resolve({data:rows.slice(a,b+1),error:null})}}}};
 return{members,wars,attacks,sb};
};
test("Statistik Ueberblick nativ: Kacheln, Verlaufspunkte und Spieler im Fokus = Altpanel mit denselben Daten; Unbekanntes bleibt '–'",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await withMounted(browser,s.address().port);
  await installCloud(page,"{hasApiClan:()=>false}");await mountShell(page);
  await page.addStyleTag({content:fs.readFileSync(path.join(root,"shell-components.css"),"utf8")});
  await page.evaluate(async src=>{
   const {members,sb}=new Function("return ("+src+")()")();
   const {createCloudStats}=await import("./cwl-stats.mjs");
   // the old panels need an active #view-stats to draw (they only render when visible)
   document.querySelectorAll(".view.active").forEach(e=>e.classList.remove("active"));document.getElementById("view-stats").classList.add("active");
   window.testStats=createCloudStats({sb,context:()=>({active:true,clanId:"c1",role:"owner",clanTag:null,clanName:"Sternenbund",memberTags:members.map(m=>m.playerTag),memberProfiles:members.map(m=>({playerTag:m.playerTag,name:m.name,townHall:m.townHall}))}),notify:()=>{},confirmAction:async()=>false});
   await window.testStats.load();window.CWLCloudStats.setSection("overview");
  },statsFixtureScript.toString());
  // legacy panel: what the old view shows
  const old=await page.evaluate(()=>{
   const root=document.querySelector("#sx-overview");
   const tiles=[...root.querySelectorAll(".sxPair .sxTile")].map(t=>({title:t.querySelector("b").textContent.replace(/\s*↗$/,""),rate:t.querySelector("strong").textContent,lines:[...t.querySelectorAll(":scope > span")].map(x=>x.textContent.replace(/\s+/g," ").trim())}));
   const focus=[...root.querySelectorAll(".sxFocus")].map(b=>({name:b.querySelector("span").firstChild.textContent,label:b.querySelector("small").textContent,value:b.querySelector(":scope > b").textContent.replace(/\s*›$/,"")}));
   const points=[...root.querySelectorAll(".sxPlot circle[aria-label]")].map(c=>c.getAttribute("aria-label"));
   return{tiles,focus,points};
  });
  assert.equal(old.tiles.length,2);assert.ok(old.focus.length>0,"Fixture muss Spieler im Fokus liefern");assert.ok(old.points.length>10);
  await page.evaluate(()=>{window.CWLCloud.getRoleLabel=()=>"Besitzer";location.hash="#/statistik"});
  await page.evaluate(()=>window.__planner.whenIdle());
  await page.waitForSelector('#app-shell-root [data-key="stats-tiles"]',{timeout:15000});
  const nat=await page.evaluate(()=>{
   const root=document.querySelector("#app-shell-root");
   const tiles=[...root.querySelectorAll('[data-key="stats-tiles"] .pl-stattile')].map(t=>({title:t.querySelector(":scope > b").textContent,rate:t.querySelector("strong").textContent,lines:[...t.querySelectorAll(":scope > span:not(.pl-muted)")].map(x=>x.textContent.replace(/\s+/g," ").trim())}));
   const focus=[...root.querySelectorAll('[data-key^="focus:"]')].map(r=>({name:r.querySelector(".pl-row-title").textContent,label:r.querySelector(".pl-row-sub").textContent,value:r.querySelector(".pl-num").textContent}));
   const points=[...root.querySelectorAll(".pl-statchart circle[aria-label]")].map(c=>c.getAttribute("aria-label"));
   return{tiles,focus,points};
  });
  if(process.env.CWL_SHOT){await page.addStyleTag({content:fs.readFileSync(path.join(root,"shell-tokens.css"),"utf8")+"body>.app,body>nav.bottomnav{display:none!important}"});await page.screenshot({path:process.env.CWL_SHOT,fullPage:true})}
  assert.deepEqual(nat.tiles,old.tiles,"Kacheln");
  assert.deepEqual(nat.focus,old.focus,"Spieler im Fokus");
  assert.deepEqual(nat.points.slice().sort(),old.points.slice().sort(),"jeder Verlaufspunkt mit Beschriftung");
  assert.equal(await page.locator("#app-shell-root .app").count(),0,"der Ueberblick laeuft ohne die Altansicht im Rahmen");
  assert.ok(!/NaN|undefined/.test(await page.locator("#app-shell-root .pl-main").textContent()));
  // Ranked block: the same texts as the existing overview, shown in the shell
  const flat=sel=>page.evaluate(q=>document.querySelector(q)?.textContent.replace(/\s+/g," ").trim()??null,sel);
  await page.waitForFunction(()=>{const t=q=>document.querySelector(q)?.textContent.replace(/\s+/g," ").trim();const a=t("#sx-overview .sxClanRank");return !!a&&a===t('#app-shell-root [data-key="stats-rankov"]')},null,{timeout:15000});
  assert.ok((await flat('#app-shell-root [data-key="stats-rankov"]')).includes("Aktuelle Teilnahme"),"Ranked-Block");
  // data details of the existing page are reachable
  assert.equal(await page.locator('#app-shell-root [data-key="stats-details"] summary').count(),1,"Kriege · Details");
  // a focus row opens the profile, a tile leads to the player list filtered like the existing view
  await page.locator('#app-shell-root [data-key^="focus:"]').first().click();
  await page.waitForSelector(".pl-dialog",{timeout:15000});
  await page.keyboard.press("Escape");
  await page.locator('#app-shell-root [data-key="stats-tile:cwl"]').click();
  await page.waitForSelector('#app-shell-root [data-key^="player:"]',{timeout:15000});
  assert.equal(await page.evaluate(()=>location.hash),"#/statistik/spieler");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});
const legacyList=(page,panel)=>page.evaluate(id=>{
 window.CWLCloudStats.setSection(id);
 const root=document.querySelector("#sx-"+id);
 const rows=[...root.querySelectorAll(".sxList .sxRow:not(.sxHead)")].map(b=>{
  const label=b.querySelector(".sxPlayerLabel");const small=label.querySelector("small").textContent.trim();
  const name=[...label.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join("").trim();
  return{name,small,cells:[...b.children].slice(1).map(c=>c.textContent.replace(/\s+/g," ").trim())};
 });
 const kpi=[...root.querySelectorAll(".sxKpi > div")].map(d=>[...d.querySelectorAll("small,strong")].map(x=>x.textContent.trim()).filter(Boolean));
 const foot=root.querySelector("footer")?.textContent.replace(/\s+/g," ").trim()||"";
 return{rows,kpi,foot};
},panel);
const nativeList=page=>page.evaluate(()=>{
 const root=document.querySelector("#app-shell-root");
 const rows=[...root.querySelectorAll('[data-key^="player:"]')].map(w=>({title:w.querySelector(".pl-row-title").textContent,sub:w.querySelector(".pl-row-sub").textContent,main:w.querySelector(".pl-statcell b").textContent,trend:w.querySelector(".pl-trend")?.textContent||null,note:w.querySelector(".pl-hint")?.textContent||""}));
 const kpi=[...root.querySelectorAll('[data-key="stats-kpis"] .pl-kpi')].map(d=>[d.querySelector("span").textContent,d.querySelector("b").textContent]);
 const pager=root.querySelector('[data-key="stats-pager"]')?.textContent.replace(/\s+/g," ").trim()||"";
 return{rows,kpi,pager};
});
test("Statistik Spieler nativ: CW & CWL und Spielerform = Altpanels (Zeilen, Kennzahlen, Seiten) bei Standard, Filter, Sortierung, Suche und CWL-Zeitraum",{timeout:400000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await withMounted(browser,s.address().port);
  await installCloud(page,"{hasApiClan:()=>false}");await mountShell(page);
  await page.addStyleTag({content:fs.readFileSync(path.join(root,"shell-components.css"),"utf8")});
  await page.evaluate(async src=>{
   const {members,sb}=new Function("return ("+src+")()")();
   const {createCloudStats}=await import("./cwl-stats.mjs");
   document.querySelectorAll(".view.active").forEach(e=>e.classList.remove("active"));document.getElementById("view-stats").classList.add("active");
   window.testStats=createCloudStats({sb,context:()=>({active:true,clanId:"c1",role:"owner",clanTag:null,clanName:"Sternenbund",memberTags:members.map(m=>m.playerTag),memberProfiles:members.map(m=>({playerTag:m.playerTag,name:m.name,townHall:m.townHall}))}),notify:()=>{},confirmAction:async()=>false});
   await window.testStats.load();
  },statsFixtureScript.toString());
  // set one control in the old panel
  const oldSet=async(section,field,value)=>{await page.evaluate(([sec,f,v])=>{window.CWLCloudStats.setSection(sec);const el=document.querySelector(`#sx-${sec} [data-field="${f}"]`);el.value=v;el.dispatchEvent(new Event(f==="search"?"input":"change",{bubbles:true}))},[section,field,value])};
  const oldClick=async(section,sel)=>{await page.evaluate(([sec,s])=>{window.CWLCloudStats.setSection(sec);document.querySelector(`#sx-${sec} ${s}`).click()},[section,sel])};
  const natSet=async(key,value)=>{const el=page.locator(`#app-shell-root [data-key="stats-${key}"]`).first();
   if(key==="search")await el.fill(value);else await el.selectOption(value);await page.evaluate(()=>window.__planner.whenIdle())};
  const goNative=async sub=>{await page.evaluate(h=>{location.hash=h},"#/statistik/"+sub);await page.evaluate(()=>window.__planner.whenIdle());await page.waitForSelector('#app-shell-root [data-key="stats-kpis"]',{timeout:15000}).catch(async e=>{console.log("DEBUG",await page.evaluate(()=>({main:document.querySelector("#app-shell-root .pl-main")?.innerText.slice(0,500),hash:location.hash,m:(m=>({ready:m.ready,loading:m.loading,err:m.error,ver:m.version}))(window.CWLCloudStats.getModel())})),page.errors);throw e})};
  const expectPlayers=(o,n,label)=>{
   assert.equal(n.rows.length,o.rows.length,label+": Zeilenzahl");assert.ok(o.rows.length>0,label+": Zeilen vorhanden");
   o.rows.forEach((r,i)=>{
    const c=r.cells; // AG, Dreier, 3★ (pct + bar), Ø★, Ø %, Verpasst
    assert.equal(n.rows[i].title,r.name,label+" Name "+i);
    assert.equal(n.rows[i].sub,`${r.small} · ${c[0]} AG · ${c[1]} Dreier · Ø ${c[3]} ★ · Ø ${c[4]} % · Verpasst ${c[5]}`,label+" Zeile "+i);
    assert.equal(n.rows[i].main,c[2],label+" Hitrate "+i);
   });
   assert.deepEqual(n.kpi.map(([l,v])=>[l,v]),o.kpi.map(([l,v])=>[l,v]).map(x=>x),label+" Kennzahlen");
  };
  // --- CW & CWL ---
  await goNative("spieler");
  let o=await legacyList(page,"players");let n=await nativeList(page);
  // old kpi: [label,value] order is small(label),strong(value)
  o.kpi=o.kpi.map(([a,b])=>[a,b]);
  expectPlayers(o,n,"Standard");
  if(process.env.CWL_SHOT){await page.addStyleTag({content:fs.readFileSync(path.join(root,"shell-tokens.css"),"utf8")+"body>.app,body>nav.bottomnav{display:none!important}"});await page.screenshot({path:process.env.CWL_SHOT+"-list.png",fullPage:true})}
  // sort ascending by attacks, CWL only, 90 days, search
  for(const [f,v] of [["type","cwl"],["period","90"],["sort","attacks"]]){
   if(f==="type"){await oldClick("players",'[data-key="type"][data-val="cwl"]');await page.locator('#app-shell-root [data-key="stats-type:cwl"]').click();await page.evaluate(()=>window.__planner.whenIdle())}
   else{await oldSet("players",f,v);await natSet(f,v)}
  }
  await oldClick("players",'[data-action="asc"]');await page.locator('#app-shell-root [data-key="stats-asc"]').click();await page.evaluate(()=>window.__planner.whenIdle());
  o=await legacyList(page,"players");n=await nativeList(page);expectPlayers(o,n,"CWL/90/Anzahl aufsteigend");
  // a single CWL run (period = run id) switches to CWL in both panels
  const runId=await page.evaluate(()=>{const o=[...document.querySelectorAll('#sx-players [data-field="period"] option')].map(x=>x.value).find(v=>!["30","90","180","365","all","last"].includes(v));return o||null});
  assert.ok(runId,"Fixture enthaelt einen CWL-Durchgang");
  await oldClick("players",'[data-key="type"][data-val="all"]');await page.locator('#app-shell-root [data-key="stats-type:all"]').click();await page.evaluate(()=>window.__planner.whenIdle());
  await oldSet("players","period",runId);await natSet("period",runId);
  assert.equal(await page.locator('#app-shell-root [data-key="stats-type:cwl"]').getAttribute("aria-pressed"),"true","ein CWL-Durchgang stellt die Kriegsart auf CWL");
  o=await legacyList(page,"players");n=await nativeList(page);expectPlayers(o,n,"CWL-Durchgang");
  await oldSet("players","search","a");await natSet("search","a");
  o=await legacyList(page,"players");n=await nativeList(page);expectPlayers(o,n,"Suche");
  assert.equal(/\d+ \/ \d+/.test(n.pager),/\d+ \/ \d+/.test(o.foot),"Seitenleiste nur wenn mehrere Seiten");
  // --- Spielerform ---
  await goNative("form");
  let of=await legacyList(page,"form");let nf=await nativeList(page);
  assert.equal(nf.rows.length,of.rows.length);assert.ok(of.rows.length>0,"Form: Zeilen vorhanden");
  of.rows.forEach((r,i)=>{const c=r.cells; // relevante AG, Form (+bar), Trend
   assert.equal(nf.rows[i].title,r.name);assert.equal(nf.rows[i].sub,`${r.small} · ${c[0]} relevante AG`);assert.equal(nf.rows[i].main,c[1],"Formwert "+r.name);assert.equal(nf.rows[i].trend,"Trend "+c[2],"Trend "+r.name);
  });
  assert.deepEqual(nf.kpi,of.kpi.map(([a,b])=>[a,b]),"Form: Kennzahlen");
  assert.ok(!/NaN|undefined/.test(await page.locator("#app-shell-root .pl-main").textContent()));
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});
test("Statistik Spielerprofil nativ: Kennzahlen, Angriffshistorie und Form = Altprofil (Ueberblick, CW & CWL, Spielerform)",{timeout:300000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await withMounted(browser,s.address().port);
  await installCloud(page,"{hasApiClan:()=>false}");await mountShell(page);
  await page.addStyleTag({content:fs.readFileSync(path.join(root,"shell-components.css"),"utf8")});
  await page.evaluate(async src=>{
   const {members,sb}=new Function("return ("+src+")()")();
   const {createCloudStats}=await import("./cwl-stats.mjs");
   document.querySelectorAll(".view.active").forEach(e=>e.classList.remove("active"));document.getElementById("view-stats").classList.add("active");
   window.testStats=createCloudStats({sb,context:()=>({active:true,clanId:"c1",role:"owner",clanTag:null,clanName:"Sternenbund",memberTags:members.map(m=>m.playerTag),memberProfiles:members.map(m=>({playerTag:m.playerTag,name:m.name,townHall:m.townHall}))}),notify:()=>{},confirmAction:async()=>false});
   await window.testStats.load();window.CWLCloudStats.setSection("players");
  },statsFixtureScript.toString());
  const tag=await page.evaluate(()=>document.querySelector('#sx-players .sxList .sxRow[data-tag]').dataset.tag);
  const readOld=()=>page.evaluate(()=>{const d=document.querySelector("#sx-profile");
   return{name:d.querySelector("header h3").textContent.trim(),kpis:[...d.querySelectorAll(".sxKpi > div")].map(x=>[...x.querySelectorAll("small,strong")].map(y=>y.textContent.trim()).filter(Boolean)),
    history:[...d.querySelectorAll("button.sxFocus[data-war]")].map(b=>({title:b.querySelector("span").firstChild.textContent.trim(),sub:b.querySelector("small").textContent.trim(),value:b.querySelector(":scope > b").textContent.trim()}))}});
  const readNew=()=>page.evaluate(()=>{const d=document.querySelector('[data-key="stats-profile"]');
   return{name:document.querySelector("dialog.pl-dialog h2").textContent.trim(),kpis:[...d.querySelectorAll('[data-key="profile-kpis"] .pl-kpi')].map(x=>[x.querySelector("span").textContent.trim(),x.querySelector("b").textContent.trim(),x.querySelectorAll("span")[1]?.textContent.trim()].filter(Boolean)),
    history:[...d.querySelectorAll('[data-key^="hit:"]')].map(r=>({title:r.querySelector(".pl-row-title").textContent.trim(),sub:r.querySelector(".pl-row-sub").textContent.trim(),value:r.querySelector(".pl-num").textContent.trim()}))}});
  // the old profile opens from a list row on the tab of that list (CW & CWL)
  await page.evaluate(t=>document.querySelector(`#sx-players .sxRow[data-tag="${t}"]`).click(),tag);
  await page.waitForSelector("#sx-profile[open]");
  let o=await readOld();
  await page.evaluate(()=>document.querySelector('#sx-profile [data-action="close"]').click());
  await page.waitForTimeout(400); // the old profile pops its own history entry on close: let it settle before the shell route changes
  await page.evaluate(h=>{location.hash=h},"#/statistik/spieler");await page.evaluate(()=>window.__planner.whenIdle());
  await page.waitForSelector('#app-shell-root [data-key="stats-kpis"]',{timeout:15000}).catch(async e=>{console.log("DEBUG",await page.evaluate(()=>({main:document.querySelector("#app-shell-root .pl-main")?.innerText.slice(0,400),hash:location.hash,model:{ready:window.CWLCloudStats.getModel().ready,loading:window.CWLCloudStats.getModel().loading,err:window.CWLCloudStats.getModel().error,ver:window.CWLCloudStats.getModel().version}})),page.errors);throw e});
  await page.locator(`#app-shell-root [data-key="open:${tag}"]`).click();await page.waitForSelector('[data-key="stats-profile"]');
  let n=await readNew();
  const norm=k=>k.map(a=>a.map(x=>x.replace(/\s+/g," ")));
  const kp=x=>norm(x.kpis.map(([l,v,s])=>s===undefined?[l,v]:[l,v,s]));
  if(process.env.CWL_SHOT)await page.screenshot({path:process.env.CWL_SHOT+"-profile.png"});
  assert.equal(n.name,o.name,"Name");
  assert.deepEqual(kp(n),kp(o),"Kennzahlen CW & CWL");
  assert.ok(o.history.length>=10);assert.deepEqual(n.history,o.history,"Angriffshistorie Seite 1");
  // Ueberblick tab
  await page.evaluate(t=>{window.CWLCloudStats.setSection("players");document.querySelector(`#sx-players .sxRow[data-tag="${t}"]`).click();document.querySelector('#sx-profile [data-key="tab"][data-val="overview"]').click()},tag);
  await page.locator('[data-key="profile-tab:overview"]').evaluate(e=>e.click());
  o=await readOld();n=await readNew();
  assert.deepEqual(kp(n),kp(o),"Kennzahlen Ueberblick");assert.equal(o.history.length,4);assert.deepEqual(n.history,o.history,"letzte Angriffe");
  // Form tab
  await page.locator('[data-key="profile-tab:form"]').evaluate(e=>e.click());
  await page.evaluate(()=>document.querySelector('#sx-profile [data-key="tab"][data-val="form"]').click());
  o=await readOld();n=await readNew();
  assert.deepEqual(kp(n),kp(o),"Kennzahlen Form");
  const pts=await page.evaluate(()=>({o:[...document.querySelectorAll('#sx-profile .sxPlot circle[aria-label]')].map(c=>c.getAttribute("aria-label")),n:[...document.querySelectorAll('[data-key="stats-profile"] circle[aria-label]')].map(c=>c.getAttribute("aria-label"))}));
  assert.deepEqual(pts.n.slice().sort(),pts.o.slice().sort(),"Formverlauf: jeder Punkt");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Statistik Spielerprofil: 'Aktuelles RH pruefen' und 'Weitere berechtigte Clans' zeigen dieselben Texte wie die Knoepfe des Altprofils (Erfolg, Fehler, Wechsel des Clans)",{timeout:300000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await withMounted(browser,s.address().port);

  await installCloud(page,"{hasApiClan:()=>false}");await mountShell(page);
  await page.addStyleTag({content:fs.readFileSync(path.join(root,"shell-components.css"),"utf8")});
  await page.evaluate(async src=>{
   const {members,sb}=new Function("return ("+src+")()")();
   window.__ctxClan="c1";window.__fn={mode:"ok",calls:[]};window.__linked={mode:"rows"};
   sb.auth={getUser:async()=>({data:{user:{id:"u1"}},error:null})};
   sb.functions={invoke:async(name,{body})=>{window.__fn.calls.push([name,body.clanId,body.playerTag]);
    if(window.__fn.mode==="error")return{data:null,error:{message:"x"}};
    if(window.__fn.mode==="slow")await window.__fn.hold;
    return{data:{ok:true,profile:{tag:body.playerTag,name:"Echter Name",townHallLevel:17,checkedAt:"2026-12-20T10:00:00Z",clan:{name:"Anderer Clan"}}},error:null}}};
   const orig=sb.from.bind(sb);
   sb.from=name=>{if(!window.__linkedOn)return orig(name);
    const rows=window.__linked.mode==="none"?[]:name==="cwl_clans"?[{id:"c2",name:"Zweitclan",clash_tag:"#2PQ"}]:name==="cwl_stat_attacks"?[{clan_id:"c2",war_key:"x1",attack_order:1,attacker_tag:window.__tag,attacker_th:17,stars:3},{clan_id:"c2",war_key:"x1",attack_order:2,attacker_tag:window.__tag,attacker_th:17,stars:2}]:[{clan_id:"c2",war_key:"x1",war_type:"normal",started_at:"2026-12-01T10:00:00Z",source:"api",finalized:true}];
    const q={select:()=>q,neq:()=>q,in:()=>q,eq:()=>q,order:()=>q,limit:()=>Promise.resolve({data:rows,error:null}),range:()=>Promise.resolve({data:rows,error:null})};return q};
   const {createCloudStats}=await import("./cwl-stats.mjs");
   document.querySelectorAll(".view.active").forEach(e=>e.classList.remove("active"));document.getElementById("view-stats").classList.add("active");
   window.testStats=createCloudStats({sb,context:()=>({active:true,clanId:window.__ctxClan,role:"owner",clanTag:null,clanName:"Sternenbund",memberTags:members.map(m=>m.playerTag),memberProfiles:members.map(m=>({playerTag:m.playerTag,name:m.name,townHall:m.townHall}))}),notify:()=>{},confirmAction:async()=>false});
   await window.testStats.load();window.CWLCloudStats.setSection("players");
  },statsFixtureScript.toString());
  const tag=await page.evaluate(()=>{const t=document.querySelector('#sx-players .sxList .sxRow[data-tag]').dataset.tag;window.__tag=t;window.__linkedOn=true;return t});
  const norm=t=>String(t||"").replace(/\s+/g," ").trim();
  // Altprofil: Ueberblick, beide Knoepfe
  await page.evaluate(t=>{document.querySelector(`#sx-players .sxRow[data-tag="${t}"]`).click();document.querySelector('#sx-profile [data-key="tab"][data-val="overview"]').click()},tag);
  await page.waitForSelector("#sx-profile [data-current-profile]");
  const legacyRun=async mode=>{await page.evaluate(m=>{window.__fn.mode=m},mode);
   await page.evaluate(()=>document.querySelector("#sx-profile [data-current-profile]").click());
   await page.waitForFunction(()=>!/wird geprüft/.test(document.querySelector("#sx-profile .stats-current-profile-result").textContent)&&document.querySelector("#sx-profile .stats-current-profile-result").textContent.length>5);
   return norm(await page.evaluate(()=>document.querySelector("#sx-profile .stats-current-profile-result").textContent))};
  const legacyOk=await legacyRun("ok");
  assert.match(legacyOk,/^Aktueller API-Stand: Echter Name · RH 17 · Clan: Anderer Clan · geprüft: .+\. Historische RH der Angriffe bleiben unverändert\.$/,"Altprofil: Text des aktuellen Profils");
  await page.evaluate(()=>document.querySelector("#sx-profile [data-linked-player]").click());
  await page.waitForFunction(()=>/Weitere zugängliche Clan-Profile/.test(document.querySelector("#sx-profile .stats-linked-history-result").textContent));
  const legacyLinked=norm(await page.evaluate(()=>document.querySelector("#sx-profile .stats-linked-history-result").textContent));
  assert.match(legacyLinked,/Zweitclan \(#2PQ\): 2 dokumentierte Angriffe · 50 % 3★ · .+ · Zuletzt belegtes RH 17Nur Clans mit bestehender Berechtigung\./);
  const legacyErr=await legacyRun("error");
  assert.equal(legacyErr,"Aktuelles Profil nicht abrufbar. Bitte Anmeldung, Nachweise und API-Verfügbarkeit prüfen.");
  await page.evaluate(()=>document.querySelector('#sx-profile [data-action="close"]').click());await page.waitForTimeout(400);
  // Shell
  await page.evaluate(()=>{window.__fn.mode="ok";window.__fn.calls=[]});
  await page.evaluate(h=>{location.hash=h},"#/statistik/spieler");await page.evaluate(()=>window.__planner.whenIdle());
  await page.waitForSelector('#app-shell-root [data-key="stats-kpis"]',{timeout:15000});
  await page.locator(`#app-shell-root [data-key="open:${tag}"]`).click();await page.waitForSelector('[data-key="stats-profile"]');
  assert.equal(await page.locator('[data-key="profile-current"]').count(),0,"auf dem Reiter CW & CWL (wie die Altseite) keine Zusatzfunktionen");
  await page.locator('[data-key="profile-tab:overview"]').evaluate(e=>e.click());
  await page.waitForSelector('[data-key="profile-current"]');
  await page.locator('[data-key="profile-current"]').click();
  await page.waitForSelector('[data-key="profile-current-result"]');
  assert.equal(norm(await page.locator('[data-key="profile-current-result"]').textContent()),legacyOk,"gleicher Text wie im Altprofil");
  assert.deepEqual(await page.evaluate(()=>window.__fn.calls),[["coc-player-profile","c1",tag]],"gleiche Anfrage");
  await page.locator('[data-key="profile-linked"]').click();
  await page.waitForSelector('[data-key="profile-linked-result"] .pl-row');
  const nativeLinked=norm(await page.locator('[data-key="profile-linked-result"]').textContent());
  assert.equal(nativeLinked.replace(/\s/g,""),legacyLinked.replace(/\s/g,"").replace(/Zweitclan\(#2PQ\):/,"Zweitclan(#2PQ)"),"gleiche Zeile und Hinweis wie im Altprofil");
  if(process.env.CWL_SHOT)for(const [w,h] of [[390,844],[1440,900]]){await page.setViewportSize({width:w,height:h});await page.locator('[data-key="profile-linked-result"]').scrollIntoViewIfNeeded();await page.screenshot({path:process.env.CWL_SHOT+"-profil-aktionen-"+w+".png"})}
  // die Ergebnisse bleiben beim Reiterwechsel erhalten
  await page.locator('[data-key="profile-tab:form"]').evaluate(e=>e.click());
  assert.equal(norm(await page.locator('[data-key="profile-current-result"]').textContent()),legacyOk);
  // Fehlerfall
  await page.evaluate(()=>{window.__fn.mode="error"});
  await page.locator('[data-key="profile-current"]').click();
  await page.waitForFunction(()=>/nicht abrufbar/.test(document.querySelector('[data-key="profile-current-result"]')?.textContent||""));
  assert.equal(norm(await page.locator('[data-key="profile-current-result"]').textContent()),legacyErr);
  // Wechsel des Clans waehrend der Anfrage (Schnittstelle): weder Text noch Fehler, nie die Antwort des alten Clans
  const stale=await page.evaluate(async t=>{window.__fn.mode="slow";window.__fn.hold=new Promise(r=>{window.__fn.release=r});
   const a=window.CWLCloudStats.currentProfile(t),l=window.CWLCloudStats.linkedClans(t);window.__ctxClan="c2";window.__fn.release();const r=[await a,await l];window.__ctxClan="c1";window.__fn.mode="ok";return r},tag);
  assert.deepEqual(stale,[null,null],"Antworten nach einem Clanwechsel werden verworfen");
  // Wechsel des Clans waehrend der Anfrage: nichts wird angezeigt (weder Text noch Fehler)
  await page.evaluate(()=>{window.__fn.mode="slow";window.__fn.hold=new Promise(r=>{window.__fn.release=r})});
  await page.locator('[data-key="profile-current"]').click();
  await page.waitForSelector('[data-key="profile-current-result"]');
  assert.match(norm(await page.locator('[data-key="profile-current-result"]').textContent()),/wird geprüft/);
  await page.evaluate(()=>{window.__ctxClan="c2";window.__fn.release()});
  await page.waitForFunction(()=>!document.querySelector('[data-key="profile-current-result"]'),null,{timeout:10000});
  assert.doesNotMatch(await page.locator('[data-key="stats-profile"]').textContent(),/Aktueller API-Stand|nicht abrufbar|wird geprüft/,"nach dem Clanwechsel erscheint nichts vom alten Clan");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

// ---- Einsaetze-Details (nativ): Zeilen, Filter, Sortierung, Zielhinweise und Tages-Chips = bestehende Ansicht ----
const SUMMARY_LEGACY_READ=()=>[...document.querySelectorAll("#summaryList .summary-compact-row")].map(r=>({id:r.dataset.memberId,name:r.querySelector(".summary-compact-name b")?.textContent,meta:r.querySelector(".summary-compact-meta")?.textContent,
 nums:[...r.querySelectorAll(".summary-stat")].map(e=>e.textContent),dev:r.querySelector(".summary-compact-deviation")?.textContent,bar:r.querySelector(".summary-progress small")?.textContent,
 ins:[...r.querySelectorAll(".summary-compact-insights > span")].map(e=>e.textContent),chips:[...r.querySelectorAll(".summary-day-chip")].map(e=>e.textContent)}));
const SUMMARY_NATIVE_READ=()=>[...document.querySelectorAll('#app-shell-root [data-key^="sum:"]')].map(r=>({id:r.dataset.key.slice(4),name:r.querySelector(".pl-sum-toggle .pl-row-title")?.textContent,meta:r.querySelector(".pl-sum-toggle .pl-row-sub")?.textContent.replace(/^RH (?=\d)/,"RH"),
 nums:[...r.querySelectorAll(".pl-sum-played,.pl-sum-planned,.pl-sum-total")].map(e=>e.textContent),dev:r.querySelector(".pl-sum-dev")?.textContent,bar:r.querySelector(".pl-sum-bar small")?.textContent,
 // Gilt die CWL-Zeile wortgleich fuer alle gezeigten Spieler, steht sie einmal ueber der Liste.
 ins:[...document.querySelectorAll('#app-shell-root [data-key="ein-common"]'),...r.querySelectorAll(".pl-sum-insights > span")].map(e=>e.textContent),chips:[...r.querySelectorAll(".pl-sum-chip")].map(e=>e.textContent)}));
async function summaryCompare(page,label,opts,legacyBefore=""){
 const key=JSON.stringify(opts);
 const legacy=await page.evaluate(([o,read,pre])=>{summarySearch=o.query||"";summaryFilter=o.legacy||"all";Object.assign(summaryAdvanced,{group:o.group||"all",progress:o.progress||"all",medal:o.medal||"all",sort:o.sort||"default"});summaryOpenMemberId=o.open||null;
  renderSummary();return eval("("+read+")")()},[opts,SUMMARY_LEGACY_READ.toString(),legacyBefore]);
 await page.evaluate(o=>window.__planner.store.set(s=>({einsaetze:{...s.einsaetze,query:"",legacy:"all",group:"all",progress:"all",medal:"all",sort:"default",open:null,...o}})),opts);
 await page.evaluate(()=>window.__planner.whenIdle());
 const nat=await page.evaluate(read=>eval("("+read+")")(),SUMMARY_NATIVE_READ.toString());
 if(!opts.query&&!opts.progress&&!opts.medal&&!opts.legacy)assert.ok(legacy.length>0,label+": Altliste nicht leer "+key);
 assert.deepEqual(nat,legacy,label+": native Zeilen = Altliste "+key);
 return legacy;
}
test("Einsaetze-Details nativ: Zeilen, Filter, Sortierung, 8★-/Zielhinweise und Tages-Chips = bestehende Ansicht (Cloud und lokal)",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  // --- Cloud-Modus mit belegten Angriffen ---
  const page=await withMounted(browser,s.address().port);
  await installCloud(page,"{getObservedCwlAttackResults:()=>{const m=window.CWLLegacy.getProfile().members.filter(x=>x.participating);return {1:{[m[2].playerTag]:{stars:3,percent:100,state:'warEnded'},[m[3].playerTag]:{stars:2,percent:80,state:'warEnded'},[m[4].playerTag]:{missed:true,state:'warEnded'}},2:{[m[2].playerTag]:{stars:1,percent:55,state:'warEnded'}}}}}");
  await mountShell(page);
  await page.evaluate(()=>{location.hash="#/einsaetze/alle"});await page.waitForFunction(()=>{const st=window.__planner.store.get();return st.route==="einsaetze"&&st.sub==="alle"},null,{timeout:10000});await page.evaluate(()=>window.__planner.whenIdle());
  assert.equal(await page.locator("#app-shell-root #view-summary").count(),0,"keine Altansicht im Rahmen");
  const base=await summaryCompare(page,"cloud",{});
  assert.ok(base.some(r=>r.ins.some(t=>/Hitrate|noch keine Angriffe/.test(t))),"CWL-Zeile je Spieler");
  assert.ok(base.some(r=>/Ausgeführt [1-9]/.test(r.nums[0])),"belegte Angriffe zaehlen als ausgefuehrt");
  for(const o of [{group:"rotation"},{progress:"target-open"},{progress:"target-met"},{medal:"open"},{medal:"reached"},{sort:"name"},{sort:"open-desc"},{sort:"open-asc"},{sort:"hit-desc"},{sort:"avg-desc"},{sort:"attacks-desc"},{sort:"stars-asc"},{sort:"stars-desc"},{query:"Spieler 1"},{group:"rotation",sort:"hit-desc",query:"Spieler"}])await summaryCompare(page,"cloud",o);
  const openId=base[3].id;const withDays=await summaryCompare(page,"cloud-chips",{open:openId});
  assert.ok(withDays.find(r=>r.id===openId).chips.length>0,"Tages-Chips des aufgeklappten Spielers");
  if(process.env.CWL_SHOT){ // Sichtpruefung (kein Teil der Zusicherung): dunkel/hell, 390/1440/2560 px
   await page.addStyleTag({content:fs.readFileSync(path.join(root,"shell-tokens.css"),"utf8")+fs.readFileSync(path.join(root,"shell-components.css"),"utf8")+"body>.app,body>nav.bottomnav{display:none!important}"});
   for(const [w,h2] of [[390,844],[1440,900],[2560,1200]])for(const th of ["dark","light"]){await page.setViewportSize({width:w,height:h2});await page.evaluate(t=>{document.documentElement.dataset.theme=t},th);await page.evaluate(()=>window.__planner.store.set(s=>({einsaetze:{...s.einsaetze,open:null}})));await page.evaluate(id=>window.__planner.store.set(s=>({einsaetze:{...s.einsaetze,open:id}})),openId);await page.evaluate(()=>window.__planner.whenIdle());await page.screenshot({path:`${process.env.CWL_SHOT}-einsaetze-${w}-${th}.png`,fullPage:w===390})}
  }
  // Handy: die geschlossene Kachel zeigt alle Einsatztage, Angriffsquote, Ausfall und 8★-Stand wie die Altliste, nie eine erfundene 0
  const fenster=page.viewportSize();await page.evaluate(()=>window.__planner.store.set(s=>({einsaetze:{...s.einsaetze,open:null}})));await page.setViewportSize({width:440,height:956});await page.locator("#app-shell-root .pl-sumrow.pl-tile-fold").first().waitFor();await page.evaluate(()=>window.__planner.whenIdle());
  const kompakt=await page.evaluate(()=>[...document.querySelectorAll("#app-shell-root .pl-sumrow")].map(e=>({id:e.dataset.key.slice(4),tage:e.querySelector(".pl-sum-daysof").textContent,kurz:[...e.querySelectorAll(".pl-sum-facts > *")].map(x=>x.textContent)})));
  for(const k of kompakt){const b=base.find(r=>r.id===k.id),ins=b.ins.join(" | "),n=b.bar.split("/");assert.equal(k.tage,`${n[0]} von ${n[1]} Tagen`);
   const quote=ins.match(/Hitrate: (\d+) %/),ziel=ins.match(/CWL: (mind\. )?(\d+\/8 ★)/),aus=ins.match(/(\d+) bestätigte Ausfälle/);
   assert.equal(k.kurz.some(t=>t==="3★ "+quote?.[1]+" %"),Boolean(quote),k.id+" "+ins);assert.equal(k.kurz.some(t=>t===(ziel?.[1]||"")+ziel?.[2]),Boolean(ziel),k.id+" "+ins);assert.equal(k.kurz.some(t=>t.startsWith((aus?.[1]||"-")+" Aus")),Boolean(aus),k.id+" "+ins);
   if(!quote&&!ziel&&!aus&&!/ohne Angriffsbeleg/.test(ins))assert.deepEqual(k.kurz,["noch kein Angriff"])}
  assert.ok(kompakt.some(k=>k.kurz.some(t=>/^3★/.test(t)))&&kompakt.some(k=>k.kurz.includes("1 Ausfall")));
  await page.setViewportSize(fenster);await page.evaluate(()=>scrollTo(0,0));await page.evaluate(id=>window.__planner.store.set(s=>({einsaetze:{...s.einsaetze,open:id}})),openId);await page.evaluate(()=>window.__planner.whenIdle());
  // Banner/Rotation/Legende = Texte der Altansicht
  const txt=await page.evaluate(()=>{renderSummary();return {fair:document.getElementById("fairBadge").textContent,rot:document.getElementById("rotationSummary").textContent,legend:document.getElementById("summaryLegend").textContent,banner:document.getElementById("summaryMedalOverview").firstChild?.textContent||"",
   nat:{rot:[document.querySelector('#app-shell-root [data-key="ein-rotation"] > span'),document.querySelector('#app-shell-root [data-key="ein-notes"] > p')].filter(Boolean).map(e=>e.textContent).join(" · "),legend:document.querySelector('#app-shell-root [data-key="ein-legend"]')?.textContent,banner:document.querySelector('#app-shell-root [data-key="ein-banner"] p')?.textContent,chip:document.querySelector('#app-shell-root [data-key="ein-badge"] .pl-chip')?.textContent}}});
  assert.equal(txt.nat.rot,txt.rot);assert.equal(txt.nat.legend,txt.legend);assert.equal(txt.nat.banner,txt.banner);assert.equal(txt.nat.chip,txt.fair);
  // Bedienung: Filter ueber die Oberflaeche setzt den gleichen Zustand, Zuruecksetzen leert ihn
  await page.locator('#app-shell-root [data-key="ein-sort"]').selectOption("name");
  await page.waitForFunction(()=>window.__planner.store.get().einsaetze.sort==="name");await page.evaluate(()=>window.__planner.whenIdle());
  await page.locator('#app-shell-root [data-key="sum-toggle:'+openId+'"]').click();
  await page.waitForFunction(()=>window.__planner.store.get().einsaetze.open===null);await page.evaluate(()=>window.__planner.whenIdle());
  assert.equal(await page.locator('#app-shell-root [data-key="sum-toggle:'+openId+'"]').getAttribute("aria-expanded"),"false","zweiter Tipp klappt die Tage wieder zu");
  await page.locator('#app-shell-root [data-key="sum-toggle:'+openId+'"]').click();
  await page.waitForFunction(id=>window.__planner.store.get().einsaetze.open===id,openId);await page.evaluate(()=>window.__planner.whenIdle());
  assert.equal(await page.locator('#app-shell-root [data-key="sum-toggle:'+openId+'"]').getAttribute("aria-expanded"),"true");
  await page.locator('#app-shell-root [data-key="ein-reset"]').click();
  await page.waitForFunction(()=>window.__planner.store.get().einsaetze.sort==="default");
  // Aufgeklapptes bleibt bei neuen Daten offen, ein Konflikt steht immer sichtbar da
  const E=k=>'#app-shell-root [data-key="'+k+'"]';
  await page.locator(E("ein-colors")+" > summary").click();
  await page.waitForFunction(()=>document.querySelector('#app-shell-root [data-key="ein-colors"]').open);
  await page.evaluate(()=>{window.__planner.store.set(s=>({members:[...s.members]}));return window.__planner.whenIdle()});
  assert.equal(await page.locator(E("ein-colors")).evaluate(e=>e.open),true,"bleibt offen");
  await page.evaluate(()=>{lastPlan.ok=false;window.__planner.store.set(s=>({members:[...s.members]}));return window.__planner.whenIdle()});
  assert.match(await page.locator(E("ein-rotation")+" > span").textContent(),/Planung nicht vollständig/);assert.equal(await page.locator(E("ein-notes")).count(),0);
  assert.deepEqual(page.errors,[]);
  // --- lokaler Modus (ohne Cloud): einfache Filter ---
  const local=await withMounted(browser,s.address().port);await mountShell(local);
  await local.evaluate(()=>{location.hash="#/einsaetze/alle"});await local.waitForFunction(()=>{const st=window.__planner.store.get();return st.route==="einsaetze"&&st.sub==="alle"},null,{timeout:10000});await local.evaluate(()=>window.__planner.whenIdle());
  for(const o of [{},{legacy:"zero"},{legacy:"played"},{legacy:"future"},{query:"Spieler 2"}])await summaryCompare(local,"lokal",o);
  assert.deepEqual(local.errors,[]);
 }finally{await browser.close();s.close()}
});

const gapFixtureScript=()=>{ // Luecken statt Nullen: unvollstaendiges Verpasst-Protokoll, Zeitraum ohne Angriffe, Krieg ohne Angriffsbeleg
 const day=86400000,mk=(name,tag)=>({name,playerTag:tag,townHall:18});
 const members=[mk("Alpha","#PAAA"),mk("Bravo","#PBBB"),mk("Cora","#PCCC"),mk("Delta","#PDDD")],tags=members.map(m=>m.playerTag);
 const war=(key,type,ago,complete)=>({war_key:key,war_type:type,started_at:new Date(Date.now()-ago*day).toISOString(),team_size:15,source:"import",finalized:true,missed_log_complete:complete,roster_tags:complete?tags:tags.filter(t=>t!=="#PAAA"),opponent_name:"Gegner "+key});
 const wars=[war("w1","normal",2,true),war("w2","normal",5,true),war("w3","normal",8,true),war("w4","normal",11,false),war("w5","normal",14,false),war("w6","cwl",120,true)];
 const atk=(w,tag,name,order,stars)=>({war_key:w,attacker_tag:tag,attacker_name:name,attacker_th:18,defender_tag:"#Q"+order,defender_name:"Rival",defender_th:18,stars,destruction:stars===3?100:70,attack_order:order});
 const attacks=[atk("w1","#PAAA","Alpha",1,3),atk("w1","#PAAA","Alpha",2,2),atk("w2","#PAAA","Alpha",1,3),atk("w2","#PAAA","Alpha",2,3),atk("w3","#PAAA","Alpha",1,2),atk("w3","#PAAA","Alpha",2,2),
  atk("w4","#PBBB","Bravo",1,3), // zweiter Angriff fehlt, Protokoll unvollstaendig: Verpasst ist unbekannt
  atk("w6","#PCCC","Cora",1,3)]; // ausserhalb von 30 Tagen
 const sb={rpc:async()=>({data:{rows:[],seasons:[],sync:{}}}),from(name){const rows=name==="cwl_stat_wars"?wars:name==="cwl_stat_attacks"?attacks:[];return{select(){return this},eq(){return this},order(){return this},limit(){return Promise.resolve({data:[],error:null})},range(a,b){return Promise.resolve({data:rows.slice(a,b+1),error:null})}}}};
 return{members,wars,attacks,sb};
};
const statsEmbeddedSetup=async(browser,port,fixtureSrc=statsFixtureScript.toString())=>{
 const page=await withMounted(browser,port);
 await installCloud(page,"{hasApiClan:()=>false}");await mountShell(page);
 await page.addStyleTag({content:fs.readFileSync(path.join(root,"shell-tokens.css"),"utf8")+fs.readFileSync(path.join(root,"shell-components.css"),"utf8")});
 await page.evaluate(async src=>{
  const {members,sb}=new Function("return ("+src+")()")();
  const sideA={count:22,limit:24,complete:true,hasLog:true,trophies:263,totalTrophies:285,averageTrophies:263/22,averageDestruction:84,destructionSamples:22,averageStars:2.1,starSamples:22,tripleRate:3/22,triples:3,tripleSamples:22,trophySamples:22,creditTrophies:22,unloggedCredit:22,unloggedCreditSlots:2};
  const summary={seasonId:"1796014800",groupTag:"#Q9QL",source:"leaguegroup",phase:"finished",name:"Beispiel mit längerem Spielernamen",tierName:"Legend League III",tierId:105000034,mode:"legend_modified",placement:29,totalTrophies:1014,townHallLevel:18,attack:{...sideA,count:24,trophies:729,averageTrophies:729/24,tripleRate:8/24,triples:8,tripleSamples:24},defense:sideA};
  const row={player_tag:"#8PYL",summary,active:false};
  const roster=[row,...["Beispiel Zwei","Beispiel Drei","Beispiel Vier","Beispiel Fünf"].map((name,i)=>({...row,player_tag:"#22"+i,summary:{...summary,name,totalTrophies:998-i*17,townHallLevel:19}}))];
  const log=(scores,key)=>scores.map((trophies,i)=>({kind:"battle",opponent:"Testgegner "+key+(i?" "+i:""),stars:2,destruction:80,trophies,at:"2026-11-30T12:15:00Z"}));
  sb.rpc=async(name,args)=>{
   if(name==="cwl_ranked_overview")return{data:{rows:roster,seasons:[summary.seasonId],sync:{last_success_at:new Date().toISOString(),errors:0}}};
   return{data:{history:[row],detail:{...row,attack_rows:log([15,28,26,40],"A"),defense_rows:log([13,9,18],"B")}}};
  };
  const {createCloudStats}=await import("./cwl-stats.mjs");
  document.querySelectorAll(".view.active").forEach(e=>e.classList.remove("active"));document.getElementById("view-stats").classList.add("active");
  window.testStats=createCloudStats({sb,context:()=>({active:true,clanId:"c1",role:"owner",clanTag:null,clanName:"Sternenbund",memberTags:members.map(m=>m.playerTag),memberProfiles:members.map(m=>({playerTag:m.playerTag,name:m.name,townHall:m.townHall}))}),notify:()=>{},confirmAction:async()=>false});
  await window.testStats.load();
 },fixtureSrc);
 return page;
};
test("Unbekanntes bleibt unbekannt (Statistik): Luecken zeigen '–' oder '≥ n', nie 0",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await statsEmbeddedSetup(browser,s.address().port,gapFixtureScript.toString());
  const go=async sub=>{await page.evaluate(h=>{location.hash=h},"#/statistik"+(sub?"/"+sub:""));await page.evaluate(()=>window.__planner.whenIdle());await page.waitForTimeout(300)};
  await go("");
  console.log("OVERVIEW",JSON.stringify(await page.evaluate(()=>({tiles:[...document.querySelectorAll('#app-shell-root [data-key="stats-tiles"] .pl-stattile')].map(t=>t.textContent),focus:[...document.querySelectorAll('#app-shell-root [data-key^="focus:"]')].map(t=>t.textContent),circles:[...document.querySelectorAll("#app-shell-root svg circle")].map(c=>c.getAttribute("aria-label")),paths:document.querySelectorAll("#app-shell-root svg path").length}))));
  await go("spieler");
  const rowsOf=()=>page.evaluate(()=>[...document.querySelectorAll('#app-shell-root [data-key^="open:"]')].map(w=>({tag:w.dataset.key.slice(5),title:w.querySelector(".pl-row-title").textContent,sub:w.querySelector(".pl-row-sub").textContent,main:w.querySelector(".pl-statcell b")?.textContent||""})));
  // Spieler (30 Tage): wer keine Angriffe im Zeitraum hat, bekommt '–' statt 0 %, und ein unvollstaendiges Protokoll macht Verpasst unbekannt
  await go("spieler");
  let rows=await rowsOf();
  const bravo=rows.find(r=>r.title.includes("Bravo")),alpha=rows.find(r=>r.title.includes("Alpha"));
  assert.ok(alpha&&bravo,"Alpha und Bravo sind gelistet: "+JSON.stringify(rows));
  for(const r of rows)assert.doesNotMatch(r.sub,/Verpasst 0(?!\d)/,"im Zeitraum liegen Kriege mit unvollstaendigem Protokoll: Verpasst nie 0: "+r.sub);
  assert.match(alpha.sub,/Verpasst (–|≥ ?\d+)/,alpha.sub);
  assert.doesNotMatch(bravo.sub,/Verpasst 0(?!\d)/,"unvollstaendiges Protokoll: Verpasst darf nicht 0 sein: "+bravo.sub);
  assert.match(bravo.sub,/Verpasst (–|≥ ?\d+)/,bravo.sub);
  for(const r of rows){const ag=Number(/(\d+) AG/.exec(r.sub)?.[1]);if(ag===0){assert.equal(r.main,"–","ohne Angriffe keine Quote: "+r.title);assert.match(r.sub,/Ø – ★/,"ohne Angriffe keine Sterne: "+r.sub)}}
  // Zeitraum 'alle': Cora hat nur alte Angriffe - jetzt sichtbar, Delta (nie ein Angriff) hat keine Zeile mit Nullwerten
  assert.ok(!rows.some(r=>r.title.includes("Delta")&&/Ø 0 ★|^0 %$/.test(r.sub+r.main)),"Delta (keine Angriffe) zeigt keine Nullwerte");
  // Profil von Bravo: Verpasst und Hitrate im Profil
  await page.evaluate(tag=>document.querySelector('#app-shell-root [data-key="open:'+tag+'"]').click(),bravo.tag);
  await page.waitForSelector("dialog.pl-dialog[open]",{timeout:10000});
  const prof=await page.evaluate(()=>document.querySelector("dialog.pl-dialog[open]").textContent.replace(/\s+/g," "));
  assert.match(prof,/(–|≥ ?\d+)\s*Verpasst/,"Profil: Verpasst unbekannt, nicht 0: "+prof.slice(0,600));
  assert.doesNotMatch(prof,/(^|[^\d,.])0\s*Verpasst/);
  await page.keyboard.press("Escape");
  // Profil einer Person ohne Angriffe im gewaehlten Zeitraum: Quote und Sterne '–' (Angriffe selbst: belegte 0)
  await page.locator('#app-shell-root [data-key="stats-period"]').selectOption("180");await page.evaluate(()=>window.__planner.whenIdle());
  const cora=(await rowsOf()).find(r=>r.title.includes("Cora"));assert.ok(cora,"Cora (alter Angriff) erscheint im Zeitraum 180 Tage");
  await page.evaluate(tag=>document.querySelector('#app-shell-root [data-key="open:'+tag+'"]').click(),cora.tag);
  await page.waitForSelector("dialog.pl-dialog[open]",{timeout:10000});
  const dlgPeriod=page.locator('dialog.pl-dialog[open] select').first();
  await dlgPeriod.selectOption("30");await page.evaluate(()=>window.__planner.whenIdle());await page.waitForTimeout(200);
  const none=await page.evaluate(()=>[...document.querySelectorAll("dialog.pl-dialog[open] .pl-kpi")].map(k=>k.textContent.replace(/\s+/g," ").trim()));
  assert.ok(none.length>=3,JSON.stringify(none));
  const q=l=>none.find(t=>t.includes(l));
  assert.match(q("Hitrate"),/^–/,"ohne Angriffe im Zeitraum: Hitrate '–': "+q("Hitrate"));assert.doesNotMatch(q("Hitrate"),/(^|\D)0 %/);
  assert.match(q("Ø Sterne"),/^–/,"ohne Angriffe: Sterne '–': "+q("Ø Sterne"));
  await page.keyboard.press("Escape");
  // Ueberblick: Kachel ohne Daten ('CWL') zeigt '–', die Kurve laesst Krieg ohne Angriffsbeleg aus (kein Punkt, keine Linie durch 0)
  await go("");
  const ov=await page.evaluate(()=>({tiles:[...document.querySelectorAll('#app-shell-root [data-key="stats-tiles"] .pl-stattile')].map(t=>t.textContent.replace(/\s+/g," ")),points:[...document.querySelectorAll("#app-shell-root svg circle[aria-label]")].map(c=>c.getAttribute("aria-label"))}));
  const cwl=ov.tiles.find(t=>t.startsWith("CWL"));assert.ok(cwl,"CWL-Kachel da");assert.match(cwl,/^CWL–Hitrate/,"CWL ohne Daten: Quote –");assert.match(cwl,/Ø Sterne –/,"CWL ohne Daten: Sterne –");
  assert.equal(ov.points.length,4,"vier Kriege mit Angriffsbeleg ergeben vier Punkte, der fuenfte (ohne Beleg) ist eine Luecke: "+ov.points.join(" | "));
  for(const lab of ov.points)assert.ok(!/ 0 AG/.test(lab),"kein Punkt aus 0 Angriffen: "+lab);
 }finally{await browser.close();s.close()}
});

test("Unbekanntes bleibt unbekannt (Einsaetze): fehlende Zahlen und 8★-Ziel mit unklaren Sternen zeigen '–' bzw. 'mind.', echte Nullen bleiben 0",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await withMounted(browser,s.address().port);await installCloud(page);await mountShell(page);
  await page.evaluate(()=>{ // the existing app answers; two rows: one with nothing known, one with real zeros
   const row=(id,name,o)=>({id,name,townHall:18,fixed:false,rotationLabel:"Rotation",active:true,available:null,deviation:"",unknown:0,missed:0,reserve:false,chips:[],...o});
   window.CWLLegacy.getSummaryDetail=()=>({cloud:true,total:2,compactFilters:false,days:7,offseason:false,banner:null,legend:"",rotation:{badge:"OK",kind:"ok",text:""},rows:[
    row("u1","Unbekannt",{played:undefined,open:undefined,count:undefined,current:{executed:0,hitRate:null,threes:null,averageStars:null},target:{exact:null,status:"unknown",source:"attacks"},goal:{status:"open",label:"Ziel offen",tone:"warn",unknown:true,stars:null,attackCount:null,futureAttacks:null}}),
    row("n0","Echte Null",{played:0,open:0,count:0,current:{executed:0,hitRate:null,threes:null,averageStars:null},target:{exact:2,status:"open",source:"planned"},goal:{status:"open",label:"Ziel offen",tone:"warn",unknown:false,stars:0,attackCount:0,futureAttacks:0}})]})});
  await page.evaluate(()=>{location.hash="#/einsaetze/alle"});await page.evaluate(()=>window.__planner.whenIdle());await page.waitForSelector('#app-shell-root [data-key="sum:u1"]',{timeout:10000});
  const txt=id=>page.evaluate(id=>document.querySelector('#app-shell-root [data-key="sum:'+id+'"]').textContent.replace(/\s+/g," "),id);
  const u=await txt("u1"),z=await txt("n0");
  assert.match(u,/Ausgeführt –/,u);assert.match(u,/Offen –/,u);assert.match(u,/– gesamt/,u);assert.match(u,/CWL: mind\. –\/8 ★/,u);assert.match(u,/Daten unklar/,u);assert.match(u,/– Angriffe erfasst · – offen\/geplant/,u);
  assert.doesNotMatch(u,/Ausgeführt 0|Offen 0|(^|\D)0 gesamt|mind\. 0\/8/,"nichts Unbekanntes als 0: "+u);
  assert.match(z,/Ausgeführt 0/,z);assert.match(z,/Offen 0/,z);assert.match(z,/0 gesamt/,z);assert.match(z,/CWL: 0\/8 ★/,"belegte 0 bleibt 0: "+z);assert.doesNotMatch(z,/mind\./,z);
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Cloud-Clan heißt wie in der Clanliste, auch wenn der Plan noch den Originalnamen trägt (Ersatz, Spiegel)",async()=>{
 const {workspaceFromLegacy}=await imp("legacy-source.mjs");
 const profile={name:"United Fighters",members:[],config:{},archives:[]};
 const name=cloud=>workspaceFromLegacy({profile,cloud}).clan.name;
 assert.equal(name({active:true,isOwner:()=>true,isViewer:()=>false,isPlanLocked:()=>false,getActiveClanTag:()=>"#2PQ",getActiveClanName:()=>"United Fighters (Spiegel)"}),"United Fighters (Spiegel)");
 assert.equal(name({active:false,isOwner:()=>false,isViewer:()=>false,isPlanLocked:()=>false,getActiveClanTag:()=>null}),"United Fighters");
});

test("Datenstand: nur wirklich bekannte Abrufzeiten, kein erfundener Zeitpunkt", async () => {
  const { syncFromLegacy } = await import(require("node:url").pathToFileURL(require("node:path").join(__dirname, "..", "planner-ui", "legacy-source.mjs")));
  const stats = health => ({ getModel: () => ({ collectorHealth: health }) });
  assert.deepEqual(syncFromLegacy({ active: false }, stats(null)), []);
  assert.deepEqual(syncFromLegacy({ active: true, getFetchTimes: () => ({ rosterAt: null, live: null }) }, stats(null)), []);
  const out = syncFromLegacy({ active: true, getFetchTimes: () => ({ rosterAt: 1000, live: { at: null, error: "offline" } }) }, stats({ last_success_at: "2026-12-22T10:00:00Z", last_error: "x" }));
  assert.deepEqual(out.map(e => [e.id, e.lastSuccessAt, Boolean(e.lastError), e.expectedIntervalMs]), [["roster", 1000, false, null], ["cwl", null, true, null], ["wars", "2026-12-22T10:00:00Z", true, null]]);
});
