"use strict";
// Plan-Werkzeuge im Rahmen der Shell vs. bestehende Plan-Seite: Planung zuruecksetzen / neue CWL, Wechseltext, Leistungsanzeige, Tagesansicht,
// Aufstellung einklappen, CWL-Daten, "Auswahl erklaert" mit Was-waere-wenn. Dieselben Funktionen, Texte und Folgen. Serverantworten sind feste Testdaten (fake-supabase).
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const http=require("node:http");
const {chromium}=require("playwright");
const fake=require("./helpers/fake-supabase.cjs");
const root=path.join(__dirname,"..");

function serve(){
 return http.createServer((req,res)=>{
  const name=new URL(req.url||"/","http://x").pathname.slice(1)||"cloud-app.html";
  if(/^[a-zA-Z0-9_-]+\.(html|js|mjs|css|json)$/.test(name)&&fs.existsSync(path.join(root,name))){
   res.writeHead(200,{"content-type":name.endsWith(".html")?"text/html":name.endsWith(".css")?"text/css":name.endsWith(".json")?"application/json":"text/javascript"});res.end(fs.readFileSync(path.join(root,name)));return}
  res.writeHead(404);res.end("");
 });
}
const css=["shell-tokens.css","shell-components.css"].map(f=>fs.readFileSync(path.join(root,f),"utf8")).join("\n");
const OWN="#8GQ2P";
const member=(i,extra={})=>({id:"m"+i,name:"Spieler "+i,townHall:15,participating:true,fixed:false,statuses:Array(7).fill("auto"),threeStar:"unknown",priority:0,...extra});
const profile=()=>({id:"p1",name:"Testclan",config:{slots:4,days:7},members:[1,2,3,4,5,6].map(i=>member(i,{playerTag:"#PYL"+"QGRJCUV"[i]})),archives:[],locks:Array.from({length:7},()=>({locked:false,lineup:[]}))});
const world=(role="owner",tag=null)=>({
 session:{user:{id:"u1",email:"u1@example.invalid"}},users:[{id:"u1",email:"u1@example.invalid",password:"geheim123"}],
 db:{cwl_clans:[{id:"c1",name:"Testclan",clash_tag:tag,owner_user_id:"u9"}],
  cwl_clan_memberships:[{clan_id:"c1",user_id:"u1",role,display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"},{clan_id:"c1",user_id:"u9",role:"owner",display_name:"Chef",joined_at:"2026-01-01T00:00:00Z"}],
  cwl_cloud_profiles:[{clan_id:"c1",revision:3,profile_json:profile()}],cwl_profile_snapshots:[],
  cwl_group_archives:[],cwl_own_lineup_archives:[],cwl_change_events:[],cwl_plan_review_state:[],cwl_plan_suggestions:[],cwl_clan_presence:[],cwl_clan_invites:[],cwl_access_blocks:[]}
});
async function newPage(browser,port,w,vp={width:1280,height:900}){
 const ctx=await browser.newContext({viewport:vp,acceptDownloads:true});
 const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
 await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());
 await fake.install(page,w);
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
 return page;
}
const openCloud=async(browser,port,w)=>{const page=await newPage(browser,port,w);
 await page.waitForFunction(()=>window.CWLCloud?.active===true&&window.CWLLegacy?.getProfile?.()?.members?.length>0,null,{timeout:30000});return page};
const openLocal=async(browser,port)=>{const page=await newPage(browser,port,{session:null,users:[],db:{}});
 await page.waitForFunction(()=>window.CWLLegacy?.getProfile?.()&&document.getElementById("newProfileBtn")?.onclick&&typeof addMemberByName==="function",null,{timeout:30000});return page};
const mountShell=async page=>{await page.addStyleTag({content:css});await page.evaluate(async()=>{
 const m=await import("./shell-app.mjs?v="+(window.CWLLegacy?.version||"1.74.0")),{createLegacySource}=await import("./shell-legacy-source.mjs?v="+(window.CWLLegacy?.version||"1.74.0"));
 const r=document.createElement("div");r.id="app-shell-root";document.body.append(r);
 window.__planner=await m.mountPlanner(r,{source:createLegacySource(window),expose:true})});
 await page.addStyleTag({content:"body>.app,body>nav.bottomnav{display:none!important}"})};
const idle=page=>page.evaluate(()=>window.__planner.whenIdle());
const go=async(page,hash,sel)=>{await page.evaluate(h=>{location.hash=h},hash);await page.waitForSelector("#app-shell-root "+sel,{timeout:15000});await idle(page)};
const norm=t=>String(t||"").replace(/\s+/g," ").trim();
const S='#app-shell-root ';
const key=k=>S+'[data-key="'+k+'"]';
const bare=k=>'[data-key="'+k+'"]';
const ask=async(page,button,input)=>{await page.waitForSelector('[data-key="ask:'+button+'"]',{timeout:10000});if(input!==undefined)await page.locator('[data-key="ask-input"]').fill(input);await page.locator('[data-key="ask:'+button+'"]').click();await idle(page)};
/** Antwort auf die Dialoge der bestehenden Seite ohne Bedienung (derselbe Haken, den die Shell nutzt). */
const autoAnswer=(page,value)=>page.evaluate(value=>{window.__asked=[];window.CWLShellDialogs={ask:async o=>{window.__asked.push({title:o.title,message:o.message,buttons:(o.buttons||[]).map(b=>b.text)});return{value,input:o.inputValue??""}}}},value);
const pickFile=async(page,name,buf)=>{const fc=page.waitForEvent("filechooser");await page.locator(key("m-import")).click();await (await fc).setFiles({name,mimeType:"text/csv",buffer:Buffer.from(buf)})};
const seed=(page,specs)=>page.evaluate(specs=>{
 state.members=specs.map(s=>({...freshMember(s.name),...s}));state.archivedMembers=[];state.config.memberSort="manual";
 state.locks=Array.from({length:7},()=>({locked:false,lineup:[]}));
 if(window.__lock){state.locks[0]={locked:true,lineup:window.__lock,snapshots:{}}}
 renderAll()},specs);
const snap=page=>page.evaluate(()=>({members:state.members.map(({id,...m})=>m),archived:state.archivedMembers.map(({id,...m})=>m),sort:state.config.memberSort}));
const names=page=>page.locator(S+".pl-member .pl-row-title").allTextContents();

const IDS=[1,2,3,4,5,6].map(i=>"m"+i);
const seedLocal=page=>page.evaluate(()=>{
 state.members=[1,2,3,4,5,6].map(i=>({...freshMember("Spieler "+i),id:"m"+i,townHall:15,participating:true,threeStar:i===2?"high":"unknown"}));state.archivedMembers=[];state.config.slots=4;
 state.locks=Array.from({length:7},()=>({locked:false,lineup:[]}));renderAll()});
const lockDay1=page=>page.evaluate(()=>{const ids=lastPlan.dayPlans[0].lineup.slice();state.locks[0]={locked:true,lineup:ids,snapshots:Object.fromEntries(state.members.filter(m=>ids.includes(m.id)).map(m=>[m.id,{name:m.name}]))};renderAll()});
const clip=page=>page.evaluate(()=>{window.__copied=null;Object.defineProperty(navigator,"clipboard",{value:{writeText:async t=>{window.__copied=String(t)}},configurable:true})});
const plain=t=>norm(t).replace(/^[^\p{L}\p{N}]+/u,"");
const gotoPlan=async page=>{await go(page,"#/plan",bare("day:1"))};
const worldC=(role="owner",tag=OWN)=>{const w=world(role,tag);return w};

test("Planung zuruecksetzen / neue CWL starten: gleiche Beschriftung, Bestaetigung und Folgen wie der Knopf der bestehenden Seite",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port,legacy=await openLocal(browser,port),shell=await openLocal(browser,port);
  for(const p of [legacy,shell])await seedLocal(p);
  await mountShell(shell);await gotoPlan(shell);
  const label=async p=>p.evaluate(()=>document.getElementById("manageCwlBtn").textContent);
  assert.equal(plain(await shell.locator(key("plan-manage")).textContent()),plain(await label(legacy)),"ohne gespielten Tag: Planung zuruecksetzen");
  assert.match(await label(legacy),/Planung zurücksetzen/);
  // Planung zuruecksetzen (ohne gespielten Tag): Rueckfrage ist Pflicht, Abbrechen aendert nichts, Bestaetigen setzt die Tagesregeln zurueck
  for(const p of [legacy,shell])await p.evaluate(()=>{state.members[0].statuses[1]="must";renderAll()});
  const rules=p=>p.evaluate(()=>state.members.map(m=>m.statuses.join()));
  await autoAnswer(shell,"cancel");await shell.locator(key("plan-manage")).click();await idle(shell);
  const askedReset=await shell.evaluate(()=>window.__asked);
  assert.equal(askedReset.length,1,"genau eine Rueckfrage vor dem Zuruecksetzen");assert.equal(askedReset[0].title,"Planung zurücksetzen?");assert.match(askedReset[0].message,/^Tagesregeln werden zurückgesetzt\. Mitglieder, Dabei\/Fix, Prio, RH und 3★-Stärke bleiben erhalten\./);
  assert.equal((await rules(shell))[0],"auto,must,auto,auto,auto,auto,auto","abgebrochen: Tagesregel bleibt");
  assert.deepEqual(await shell.evaluate(()=>window.CWLLegacy.commands.plan.manage()),{ok:false,reason:"cancelled"});
  await autoAnswer(shell,"confirm");await autoAnswer(legacy,"confirm");
  await legacy.evaluate(()=>document.getElementById("manageCwlBtn").click());await legacy.waitForFunction(()=>state.members[0].statuses[1]==="auto");
  await shell.locator(key("plan-manage")).click();await shell.waitForFunction(()=>state.members[0].statuses[1]==="auto");await idle(shell);
  assert.deepEqual(await rules(shell),await rules(legacy),"gleicher Zustand wie nach dem Altknopf");assert.deepEqual((await rules(shell))[0],"auto,auto,auto,auto,auto,auto,auto");
  assert.equal((await shell.evaluate(()=>window.__asked))[0].title,(await legacy.evaluate(()=>window.__asked))[0].title,"gleiche Rueckfrage");
  // Abbrechen aendert nichts
  await autoAnswer(shell,"cancel");const before=await shell.evaluate(()=>JSON.stringify([state.locks,state.archives.length]));
  await lockDay1(legacy);await lockDay1(shell);await idle(shell);
  assert.equal(plain(await shell.locator(key("plan-manage")).textContent()),plain(await label(legacy)),"mit gespieltem Tag: Neue CWL starten");
  assert.match(await label(legacy),/Neue CWL starten/);
  await autoAnswer(shell,"cancel");await shell.locator(key("plan-manage")).click();await idle(shell);
  assert.equal(await shell.evaluate(()=>state.locks[0].locked),true,"abgebrochen: Tag bleibt gespielt");
  assert.equal(await shell.evaluate(()=>state.archives.length),0,"abgebrochen: kein Archiv");
  // Bestaetigen: dieselbe Folge wie der Altknopf
  await autoAnswer(legacy,"confirm");await autoAnswer(shell,"confirm");
  await legacy.evaluate(()=>document.getElementById("manageCwlBtn").click());await legacy.waitForFunction(()=>state.archives.length===1);
  await shell.locator(key("plan-manage")).click();await shell.waitForFunction(()=>state.archives.length===1);await idle(shell);
  const res=p=>p.evaluate(()=>({locks:state.locks.map(l=>l.locked),archives:JSON.parse(JSON.stringify(state.archives.map(({id,createdAt,...a})=>a),(k,v)=>k==='capturedAt'?undefined:v)),members:state.members.length}));
  assert.deepEqual(await res(shell),await res(legacy),"gleicher Zustand nach Neustart");
  assert.deepEqual((await res(shell)).locks,Array(7).fill(false));
  assert.equal((await shell.evaluate(()=>window.__asked.map(a=>a.title)))[0],(await legacy.evaluate(()=>window.__asked.map(a=>a.title)))[0],"gleiche Rueckfrage");
  assert.match(plain(await shell.locator(key("plan-manage")).textContent()),/Planung zurücksetzen/,"Beschriftung folgt dem neuen Stand");
  // Befehl direkt: Antwort ok nach Bestaetigung, abgebrochen nach Abbruch
  await lockDay1(shell);await autoAnswer(shell,"cancel");
  assert.deepEqual(await shell.evaluate(()=>window.CWLLegacy.commands.plan.manage()),{ok:false,reason:"cancelled"});
  await autoAnswer(shell,"confirm");
  assert.deepEqual(await shell.evaluate(()=>window.CWLLegacy.commands.plan.manage()),{ok:true,draft:false});
  for(const p of [legacy,shell])assert.deepEqual(p.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Wechseltext, Tagesansicht und Einklappen: gleicher Text wie der Knopf der Altseite, Einstellung wird gespeichert",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port,page=await openLocal(browser,port);
  await seedLocal(page);await clip(page);await mountShell(page);await gotoPlan(page);
  assert.equal(await page.locator(S+".pl-lineup").count(),1,"Einzeltag ist die Voreinstellung (ohne gespeicherte Wahl)");
  assert.equal(await page.evaluate(()=>localStorage.getItem(UI_SETTINGS_KEY)),null,"nichts gespeichert");
  assert.equal(await page.locator(key("copy-changes:1")).count(),0,"Tag 1 hat keinen Wechsel");
  await page.locator(key("day:2")).click();await idle(page);
  assert.match(plain(await page.locator(key("copy-changes:2")).textContent()),/^Wechseltext kopieren$/);
  await page.evaluate(()=>document.querySelector('.copy-changes[data-day="1"]').click());const legacyText=await page.evaluate(()=>window.__copied);
  await page.evaluate(()=>{window.__copied=null});
  await page.locator(key("copy-changes:2")).click();await page.waitForFunction(()=>window.__copied);
  assert.equal(await page.evaluate(()=>window.__copied),legacyText);assert.match(legacyText,/^Tag 2 · theoretische Plan-Rotation \(ohne Clash-Abgleich\)\n🔴 Raus: .+\n🟢 Rein: .+/);
  // Leistungsanzeige lokal: Staerke wie die Altseite
  const strength=await page.locator(S+'[data-perf-id="m2"]').first().textContent();assert.equal(norm(strength),"3★ hoch".replace("3★ hoch",norm(await page.evaluate(()=>STRENGTH_SHORT.high))));
  // Tagesansicht
  await page.locator(key("dayview:all")).click();await idle(page);
  assert.equal(await page.locator(S+".pl-lineup").count(),7,"alle sieben Tage");
  assert.equal(await page.evaluate(()=>uiSettings.dayViewMode),"all");assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem(UI_SETTINGS_KEY)).dayViewMode),"all","gespeichert wie in der Altseite");
  assert.equal(await page.evaluate(()=>document.getElementById("allDaysMode").classList.contains("active")),true,"Altseite zeigt denselben Modus");
  await page.locator(key("day:3")).click();await idle(page);
  assert.equal(await page.locator(S+".pl-lineup").count(),1,"Tagesknopf wechselt wie in der Altseite zur Einzelansicht");assert.equal(await page.evaluate(()=>uiSettings.dayViewMode),"single");
  // Gesamtplan: exakt derselbe Text wie der Knopf der Altseite
  const copied=()=>page.evaluate(async()=>{const seen=[];const real=navigator.clipboard.writeText.bind(navigator.clipboard);navigator.clipboard.writeText=async t=>{seen.push(t)};window.__seen=seen;window.__restore=()=>{navigator.clipboard.writeText=real}});
  await copied();
  await page.evaluate(()=>document.getElementById("copyFullPlanBtn").click());
  await page.locator(key("copy")).click();await idle(page);
  const texts=await page.evaluate(()=>window.__seen);await page.evaluate(()=>window.__restore());
  assert.equal(texts.length,2);assert.equal(texts[1],texts[0],"neue Oberfläche kopiert denselben Gesamtplan");assert.match(texts[1],/^CWL-Gesamtplan · /);
  // Einklappen
  assert.equal(await page.locator(S+".pl-lineup:not([hidden])").count(),1);
  await page.locator(key("lineup-toggle:3")).click();await idle(page);
  assert.equal(await page.locator(S+".pl-lineup:not([hidden])").count(),0);assert.equal(await page.locator(key("lineup-toggle:3")).getAttribute("aria-expanded"),"false");
  assert.equal(await page.locator(S+".pl-lineup li").first().isVisible(),false,"eingeklappt ist auch wirklich unsichtbar (nicht nur das Attribut)");
  await page.locator(key("lineup-toggle:3")).click();await idle(page);assert.equal(await page.locator(S+".pl-lineup:not([hidden])").count(),1);
  assert.equal(await page.locator(S+".pl-lineup li").first().isVisible(),true);
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Clash-Clan: kein manueller Neustart, Plan-Rotation (ohne Clash), Leistungsanzeige und CWL-Daten wie die bestehende Seite",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port,page=await openCloud(browser,port,worldC("owner",OWN));
  await clip(page);await mountShell(page);await gotoPlan(page);
  assert.equal(await page.locator(key("plan-manage")).count(),0,"Altseite verbirgt den Knopf im Clash-Clan");assert.equal(await page.evaluate(()=>document.getElementById("manageCwlBtn").hidden),true);
  assert.deepEqual(await page.evaluate(()=>window.CWLLegacy.commands.plan.manage()),{ok:false,reason:"managed_by_clash"});
  await page.locator(key("day:2")).click();await idle(page);
  assert.match(plain(await page.locator(key("copy-changes:2")).textContent()),/^Plan-Rotation kopieren \(ohne Clash\)$/);
  assert.equal(await page.locator(key("rotation:2")).count(),1,"Rotation steht im aufklappbaren Bereich");
  assert.match(norm(await page.locator(key("rotation:2")).locator("summary").textContent()),/^Geplante Rotation \(ohne Clash\) anzeigen$/);
  await page.evaluate(()=>document.querySelector('.copy-changes[data-day="1"]').click());const legacyText=await page.evaluate(()=>window.__copied);await page.evaluate(()=>{window.__copied=null});
  await page.locator(key("copy-changes:2")).click();await page.waitForFunction(()=>window.__copied);assert.equal(await page.evaluate(()=>window.__copied),legacyText);
  // Leistungsanzeige: Zeilen je Spieler wie die Karten der Altseite, in beiden Einstellungen
  const first=await page.evaluate(()=>lastPlan.dayPlans[1].lineup[0]);
  const lines=async(metric)=>{await page.locator(key("plan-metric")).selectOption(metric);await idle(page);
   assert.equal(await page.evaluate(()=>CWLCloud.getPlanMetricPreference()),metric,"Einstellung gespeichert wie in der Altseite");
   assert.equal(await page.evaluate(()=>document.getElementById("planMetricSelect").value),metric,"Altseite zeigt dieselbe Auswahl");
   // a "no data" line that is the same for everybody stands once above the lineup; with the player's own lines it is the legacy card again
   const common=norm(await page.locator(S+'[data-key="perf-common:2"]').allTextContents().then(x=>x.join(""))).replace(/^Für alle Spieler dieses Tages: /,"");
   // where there is no value the shell names it in words ("Keine Kombi-Form"), the old card keeps its empty value
   const LEER={"Keine Kombi-Form":"Kombi-Form: –","Keine CW-Form":"CW-Form: –","Keine CWL-Form":"CWL-Form: –","Keine Hitrate":"Hitrate: –","CWL aktuell: noch kein Angriff":"CWL aktuell: Hitrate – · noch kein belegter AG"};
   const shellLines=[...(common?common.split(/ · (?=CWL aktuell:)/):[]),...(await page.locator(S+`[data-perf-id="${first}"] .pl-perf-line`).allTextContents()).map(norm)];
   const legacyLines=await page.evaluate(id=>[...document.querySelectorAll(`#planDays .day-card:nth-child(2) .plan-performance-value[data-plan-performance-id="${id}"] span`)].map(n=>n.textContent.replace(/\s+/g," ").trim()),first);
   assert.deepEqual(shellLines.map(l=>LEER[l]||l),legacyLines);return legacyLines};
  for(const [metric,name] of [["cw","CW-Form"],["cwl","CWL-Form"],["hitrate","Hitrate"]]){const l=await lines(metric);assert.equal(l.length,3,metric);assert.ok(l[0].startsWith(name+": "),l[0])}
  const combined=await lines("combined"),current=await lines("current-cwl");
  assert.equal(combined.length,3,"Kombi-Form, CWL aktuell, Einsaetze");assert.equal(current.length,2,"CWL aktuell, Einsaetze");assert.match(combined[0],/^Kombi-Form: /);assert.match(current[0],/^CWL aktuell: /);
  assert.deepEqual(await page.evaluate(()=>window.CWLLegacy.commands.plan.setMetric("form")),{ok:false,reason:"invalid_value"});
  // "Keine Kombi-Form" erklaert ueber das i den Grund; Escape schliesst
  await lines("combined");const info=page.locator(S+".pl-info").first();assert.match(await info.getAttribute("aria-label"),/^Keine Kombi-Form: Warum\?$/);
  await info.click();const box=page.locator(".pl-info-body");await box.waitFor();assert.match(norm(await box.textContent()),/^Keine Kombi-Form.*(Angriff|Statistik|Spieler-Tag)/);
  await page.keyboard.press("Escape");await box.waitFor({state:"detached"});
  // Handy: kompakte Kacheln, alle Spieler auf einer Seite; Antippen oeffnet genau eine Kachel. Am Computer gibt es den Schalter nicht.
  const tiles=page.locator(S+".pl-lineup .pl-tile"),toggles=page.locator(S+".pl-tile-toggle"),n=await tiles.count();assert.equal(await toggles.count(),0);
  await page.setViewportSize({width:440,height:956});await toggles.first().waitFor();assert.equal(await tiles.count(),n);assert.equal(await toggles.count(),n);
  const spalten=()=>page.evaluate(sel=>getComputedStyle(document.querySelector(sel)).gridTemplateColumns.split(" ").length,S+".pl-lineup");assert.equal(await spalten(),3,"grosses Handy: drei nebeneinander");
  await toggles.nth(0).click();await idle(page);await toggles.nth(1).click();await idle(page);
  assert.deepEqual(await toggles.evaluateAll(l=>l.map(b=>b.getAttribute("aria-expanded")).slice(0,2)),["false","true"]);
  await page.setViewportSize({width:390,height:844});await idle(page);assert.equal(await spalten(),2,"normales Handy: zwei nebeneinander");
  await page.setViewportSize({width:1280,height:900});await page.waitForFunction(sel=>!document.querySelector(sel),S+".pl-tile-toggle");
  // CWL-Daten aktualisieren (nur mit Clash-Verknuepfung)
  assert.equal(await page.locator(key("live-refresh")).count(),1);
  assert.equal(await page.evaluate(()=>document.getElementById("cwlLiveRefresh")?.textContent),"↻ CWL-Daten","Altseite hat denselben Knopf");
  const status=()=>page.evaluate(()=>window.__FAKE.invokes.filter(i=>i.name==="coc-cwl-status").length);
  await page.waitForTimeout(1200);const n0=await status();
  await page.locator(key("live-refresh")).click();await page.waitForFunction(n=>window.__FAKE.invokes.filter(i=>i.name==="coc-cwl-status").length>n,n0);await idle(page);
  assert.equal(await page.locator(key("live-refresh")).isEnabled(),true,"Knopf ist nach dem Laden wieder frei");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

// Review 19: verpasste und ungeklaerte Angriffe gehoeren in die Kachel, nicht daneben; Unklares heisst "Daten unklar"; doppelte Namen sind unterscheidbar.
test("Handy-Kacheln: drei und vier Marken, Pause, fehlender Tag und doppelte Namen bleiben in der Kachel und auf der Seite",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const w=worldC("owner",OWN),p=w.db.cwl_cloud_profiles[0].profile_json;
  p.members[2].name=p.members[3].name="Alma";p.members[4].playerTag="";p.members[5].participating=false;
  p.locks[0]={locked:true,lineup:["m1","m2","m3","m6"],snapshots:{}};p.locks[1]={locked:true,lineup:["m1","m2","m3","m4"],snapshots:{}};
  const page=await openCloud(browser,s.address().port,w);
  await page.waitForFunction(()=>window.CWLCloudStats?.getRecentPlayerStats);
  await page.evaluate(()=>{window.CWLCloudStats.getRecentPlayerStats=()=>({attacks:3,hitRate:67});const t=i=>state.members[i].playerTag,hit={stars:3,percent:100,state:"warEnded"},r={1:{[t(0)]:{missed:true,state:"warEnded"},[t(1)]:hit,[t(5)]:hit},2:{[t(1)]:hit}};
   Object.defineProperty(CWLCloud,"getObservedCwlAttackResults",{value:()=>r,configurable:true,writable:true});renderAll()});
  await mountShell(page);await gotoPlan(page);
  const breit=()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  const raus=sel=>page.evaluate(sel=>[...document.querySelectorAll(sel)].flatMap(t=>{const b=t.getBoundingClientRect();return[...t.querySelectorAll(".pl-pill,.pl-sum-facts > *,.pl-sum-dev:not(.pl-sr)")].filter(e=>{const r=e.getBoundingClientRect();return r.width&&(r.right>b.right+.5||r.left<b.left-.5||r.bottom>b.bottom+.5)}).map(e=>e.textContent)}),sel);
  let marken=new Set();
  for(const width of [320,360,390,430,480,599]){await page.setViewportSize({width,height:844});await page.locator(S+".pl-tile-toggle").first().waitFor();
   for(const tag of [1,2,3]){await page.locator(key("day:"+tag)).click();await idle(page);
    for(const n of await page.locator(S+".pl-lineup .pl-tile").evaluateAll(l=>l.map(e=>[...e.querySelectorAll(".pl-pill")].map(x=>x.textContent).join("|"))))marken.add(n);
    assert.deepEqual(await raus("#app-shell-root .pl-lineup .pl-tile"),[],width+" px, Tag "+tag);assert.equal(await breit(),0,width+" px, Tag "+tag+": Seite nicht seitlich verschiebbar")}}
  assert.ok([...marken].some(m=>/ohne Angriff/.test(m)&&/ungeklärt/.test(m)),"verpasster Angriff und ungeklaerter Einsatz in einer Kachel: "+[...marken]);
  // doppelte Namen tragen wie in der bisherigen Ansicht den Tag
  await page.locator(key("dayview:all")).click();await idle(page);
  const kacheln=await page.locator(S+".pl-lineup .pl-row-title").allTextContents(),alt=await page.evaluate(()=>[...new Set([...document.querySelectorAll("#planDays .player-chip")].map(e=>e.firstChild.textContent.trim()))].sort());
  assert.deepEqual([...new Set(kacheln.map(norm))].sort(),alt);assert.equal(alt.filter(n=>/^Alma \(#/.test(n)).length,2);
  // Erklaerung hinter dem i: ganz im Bild, auch weit unten; per Tab zum Knopf und zurueck
  await page.setViewportSize({width:390,height:844});await idle(page);
  const I=S+'.pl-info:not([data-key="gap:m5"])',info=page.locator(I).last();await info.evaluate(e=>{e.scrollIntoView({block:"end"});scrollBy(0,90)});await info.press("Enter");
  const box=page.locator(".pl-info-body");await box.waitFor();
  const lage=await page.evaluate(()=>{const b=document.querySelector(".pl-pop").getBoundingClientRect(),n=document.querySelector(".pl-bottomnav").getBoundingClientRect();return{oben:b.top,unten:b.bottom,ende:n.height?n.top:innerHeight}});
  assert.ok(lage.oben>=0&&lage.unten<=lage.ende+1,JSON.stringify(lage));
  // Einsaetze: "Daten unklar" statt "noch kein Angriff" ohne Zuordnung, PAUSE verdeckt die Tage nicht
  const fokus=()=>page.evaluate(()=>document.activeElement?.dataset?.key||document.activeElement?.className);
  await page.keyboard.press("Tab");assert.equal(await fokus(),"gap-hitrate");await page.keyboard.press("Tab");await box.waitFor({state:"detached"});assert.match(await fokus(),/^gap:/);
  await go(page,"#/einsaetze",".pl-sumrow");
  for(const width of [320,390,430,599]){await page.setViewportSize({width,height:844});await idle(page);
   assert.deepEqual(await raus("#app-shell-root .pl-sumrow"),[],width+" px Einsaetze");assert.equal(await breit(),0,width+" px Einsaetze");
   const z=await page.evaluate(()=>Object.fromEntries([...document.querySelectorAll("#app-shell-root .pl-sumrow")].map(r=>{const d=r.querySelector(".pl-sum-dev").getBoundingClientRect(),t=r.querySelector(".pl-sum-daysof").getBoundingClientRect();
    return[r.dataset.key.slice(4),{marke:r.querySelector(".pl-sum-dev").textContent,fakten:[...r.querySelectorAll(".pl-sum-facts > *")].map(e=>e.textContent),deckt:d.width>0&&d.right>t.left&&d.left<t.right&&d.bottom>t.top&&d.top<t.bottom}]})));
   assert.deepEqual(z.m5.fakten,["Daten unklar"]);assert.equal(z.m6.marke,"PAUSE");assert.equal(z.m6.deckt,false,width+" px: PAUSE neben den Tagen");assert.ok(z.m1.fakten.includes("1 Ausfall"))}
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Rollen: Beobachter sieht Anzeige-Einstellungen, aber keinen Neustart; Cloud-Clan ohne Clash hat Neustart wie die Altseite",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port;
  const viewer=await openCloud(browser,port,worldC("viewer",OWN));await mountShell(viewer);await gotoPlan(viewer);
  assert.equal(await viewer.locator(key("plan-manage")).count(),0);assert.equal(await viewer.locator(key("plan-metric")).count(),1);assert.equal(await viewer.locator(key("dayview:all")).count(),1);
  assert.deepEqual(await viewer.evaluate(()=>window.CWLLegacy.commands.plan.manage()),{ok:false,reason:"read_only"});
  assert.deepEqual(await viewer.evaluate(()=>window.CWLLegacy.commands.plan.setMetric("current-cwl")),{ok:true},"persoenliche Anzeige darf jeder");
  assert.equal(await viewer.locator(key("why:1")).count(),1,"Erklaerung ist reine Ansicht");
  const noClash=await openCloud(browser,port,worldC("owner",null));await mountShell(noClash);await gotoPlan(noClash);
  assert.equal(await noClash.evaluate(()=>document.getElementById("manageCwlBtn").hidden),false,"Altseite zeigt den Knopf im Cloud-Clan ohne Clash");
  assert.equal(await noClash.locator(key("plan-manage")).count(),1);assert.equal(await noClash.locator(key("live-refresh")).count(),0,"CWL-Daten brauchen die Clash-Verknuepfung");
  assert.equal(await noClash.locator(key("plan-metric")).count(),1,"Leistungsanzeige gibt es in jedem Cloud-Clan");
  const local=await openLocal(browser,port);await seedLocal(local);await mountShell(local);await gotoPlan(local);
  assert.equal(await local.locator(key("plan-metric")).count(),0,"lokal: keine Leistungsanzeige (Altseite zeigt nur die Staerke)");
  assert.deepEqual(await local.evaluate(()=>window.CWLLegacy.commands.plan.setMetric("combined")),{ok:false,reason:"not_cloud"});
  for(const p of [viewer,noClash,local])assert.deepEqual(p.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Auswahl erklaert: gleiche Zeilen, Texte und Was-waere-wenn-Ergebnis wie das Fenster der bestehenden Seite",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port,page=await openLocal(browser,port);
  await seedLocal(page);await mountShell(page);await gotoPlan(page);
  await page.locator(key("day:2")).click();await idle(page);
  // Altseite: Fenster und beide Simulationen zuerst lesen
  await page.evaluate(()=>document.querySelector('.why-day-btn[data-day="1"]').click());
  const legacy=await page.evaluate(()=>({title:document.getElementById("whyTitle").textContent,expl:document.getElementById("whyExplanation").textContent,
   rows:[...document.querySelectorAll("#whyRoster .why-row")].map(r=>[r.querySelector("b").textContent,r.querySelector(".statusline").textContent,r.querySelector(".badge").textContent].map(t=>t.replace(/\s+/g," ").trim())),
   whatIfVisible:!document.getElementById("whyWhatIf").hidden,options:[...document.getElementById("whyWhatIfStatus").options].map(o=>o.textContent),intro:document.querySelector("#whyWhatIf .why-whatif-inner > p").textContent.replace(/\s+/g," ").trim(),runLabel:document.getElementById("whyWhatIfRun").textContent,ruleLabel:document.querySelector('label[for="whyWhatIfStatus"]').firstChild.textContent.trim(),summary:document.querySelector("#whyWhatIf summary").textContent.replace(/\s+/g," ").trim(),player:document.getElementById("whyWhatIfPlayer").value,rule:document.getElementById("whyWhatIfStatus").value}));
  const refs={};
  for(const [who,rule] of [["m1","out"],["m6","must"],["m1","auto"]]){
   refs[who+rule]=await page.evaluate(({who,rule})=>{const p=document.getElementById("whyWhatIfPlayer"),r=document.getElementById("whyWhatIfStatus");p.value=who;r.value=rule;document.getElementById("whyWhatIfRun").click();
    return [...document.getElementById("whyWhatIfResult").children].map(n=>n.tagName+":"+n.textContent.replace(/\s+/g," ").trim())},{who,rule});
  }
  await page.evaluate(()=>closeModalById("whyModal"));
  await page.locator(key("why:2")).click();await page.waitForSelector(bare("why-explanation"));
  const D='dialog.pl-dialog ';
  assert.equal(norm(await page.locator(D+"h2").textContent()),legacy.title);
  assert.equal(norm(await page.locator(D+bare("why-explanation")).textContent()),norm(legacy.expl));
  assert.match(legacy.expl,/^So rechnet der Planer: Zuerst berücksichtigt er alle bereits gespielten Tage/);
  const shellRows=await page.locator(D+".pl-why-row").evaluateAll(rs=>rs.map(r=>[r.querySelector("b").textContent,r.querySelector(".pl-muted").textContent,r.querySelector(".pl-chip").textContent].map(t=>t.replace(/\s+/g," ").trim())));
  assert.ok(shellRows.length>=6);assert.deepEqual(shellRows,legacy.rows);
  assert.equal(await page.locator(D+bare("whatif")).count(),legacy.whatIfVisible?1:0);
  assert.equal(await page.locator(D+bare("whatif-player")).inputValue(),legacy.player,"gleiche Vorauswahl");assert.equal(await page.locator(D+bare("whatif-rule")).inputValue(),legacy.rule);
  assert.equal(norm(await page.locator(D+bare("whatif")+" summary").textContent()),legacy.summary);
  await page.locator(D+bare("whatif")+" summary").click();
  assert.deepEqual(await page.locator(D+bare("whatif-rule")+" option").allTextContents(),legacy.options,"gleiche Tagesregeln inkl. AUTO");assert.deepEqual(legacy.options,["AUTO · Planer entscheidet","MUSS · einsetzen","RAUS · aussetzen"]);
  assert.equal(norm(await page.locator(D+bare("whatif")+" .pl-stack > p.pl-hint").first().textContent()),legacy.intro);assert.match(legacy.intro,/^Die Vorschau rechnet den gesamten CWL-Plan/);
  assert.equal(norm(await page.locator(D+bare("whatif-run")).textContent()),legacy.runLabel);assert.equal(legacy.runLabel,"Auswirkungen berechnen");
  assert.equal(norm(await page.locator(D+'label[for="whatif-rule"]').textContent()),legacy.ruleLabel);assert.equal(legacy.ruleLabel,"Tagesregel");
  for(const [who,rule] of [["m1","out"],["m6","must"],["m1","auto"]]){
   await page.locator(D+bare("whatif-player")).selectOption(who);await page.locator(D+bare("whatif-rule")).selectOption(rule);
   await page.locator(D+bare("whatif-run")).click();
   const got=await page.locator(D+bare("whatif-result")+" > *").evaluateAll(ns=>ns.map(n=>n.textContent.replace(/\s+/g," ").trim()));
   assert.ok(got.length>=(rule==="auto"?1:3),"Ergebnis vorhanden: "+got.length);assert.deepEqual(got,refs[who+rule].map(x=>x.replace(/^[A-Z0-9]+:/,"")),who+" "+rule);
   if(rule!=="auto")assert.match(got.at(-1),/^Nur Simulation\. Es wurde nichts geändert oder gespeichert\./);else assert.ok(!/nicht verfügbar/.test(got.join(" ")),"AUTO wird simuliert, nicht abgelehnt");
  }
  assert.notDeepEqual(refs.m1out,refs.m6must,"die beiden Simulationen unterscheiden sich");
  await page.keyboard.press("Escape");await idle(page);
  // Nichts wurde veraendert
  assert.deepEqual(await page.evaluate(()=>state.members.map(m=>m.statuses.join())),Array(6).fill("auto,auto,auto,auto,auto,auto,auto"));
  // Gespielter Tag: keine Simulation, andere Erklaerung (wie die Altseite)
  await lockDay1(page);await page.locator(key("day:1")).click();await idle(page);
  await page.evaluate(()=>document.querySelector('.why-day-btn[data-day="0"]').click());
  const lockedExpl=await page.evaluate(()=>[document.getElementById("whyExplanation").textContent,document.getElementById("whyWhatIf").hidden]);await page.evaluate(()=>closeModalById("whyModal"));
  await page.locator(key("why:1")).click();await page.waitForSelector(bare("why-explanation"));
  assert.equal(norm(await page.locator(D+bare("why-explanation")).textContent()),norm(lockedExpl[0]));assert.equal(lockedExpl[1],true);assert.match(lockedExpl[0],/^Dieser Kriegstag ist abgeschlossen\./);assert.equal(await page.locator(D+bare("whatif")).count(),0);
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Bilder: Plan-Werkzeuge im Rahmen der Shell",{timeout:420000,skip:!process.env.CWL_SHOT},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const dir=process.env.CWL_SHOT;fs.mkdirSync(dir,{recursive:true});
  const shoot=async(page,name)=>{for(const [w,h] of [[390,844],[1440,900],[2560,1200]])for(const th of ["dark","light"]){await page.setViewportSize({width:w,height:h});await page.evaluate(t=>{document.documentElement.dataset.theme=t},th);await page.waitForTimeout(150);await page.screenshot({path:path.join(dir,`${name}-${w}-${th}.png`),type:"png"})}};
  const page=await openCloud(browser,s.address().port,worldC("owner",OWN));await mountShell(page);await gotoPlan(page);
  await page.locator(key("day:2")).click();await idle(page);await shoot(page,"plan-clash");
  await page.locator(key("dayview:all")).click();await idle(page);await shoot(page,"plan-alle-tage");
  await page.locator(key("day:2")).click();await idle(page);
  await page.locator(key("why:2")).click();await page.waitForSelector(bare("why-explanation"));
  await page.locator('dialog.pl-dialog '+bare("whatif")+" summary").click();await page.locator('dialog.pl-dialog '+bare("whatif-run")).click();await shoot(page,"auswahl-erklaert");
  await page.keyboard.press("Escape");
  const local=await openLocal(browser,s.address().port);await seedLocal(local);await mountShell(local);await gotoPlan(local);await local.locator(key("day:2")).click();await idle(local);await shoot(local,"plan-lokal");
 }finally{await browser.close();s.close()}
});

test("Plan nicht berechenbar: Tagesleiste, Bestaetigen, Zuruecksetzen und Kopieren bleiben wie in der Altseite",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port,legacy=await openLocal(browser,port),shell=await openLocal(browser,port);
  for(const p of [legacy,shell])await p.evaluate(()=>{state.members=[1,2].map(i=>({...freshMember("S"+i),id:"m"+i,townHall:15,participating:true}));state.config.slots=15;state.locks=Array.from({length:7},()=>({locked:false,lineup:[]}));renderAll()});
  assert.equal(await legacy.evaluate(()=>lastPlan.ok),false,"Altseite: Plan nicht berechenbar");
  const conflict=await legacy.evaluate(()=>lastPlan.conflicts[0]);assert.match(conflict,/^Tag 1: Nur 2 von 15 benötigten Spielern verfügbar\./);
  await clip(shell);await mountShell(shell);await gotoPlan(shell);
  assert.match(norm(await shell.locator(S+".pl-banner").filter({hasText:"Plan nicht berechenbar"}).first().textContent()),new RegExp("Plan nicht berechenbar.*Tag 1–7: "+conflict.replace(/^Tag 1: /,"").slice(0,20)));
  // Gleicher Konflikt an mehreren Tagen steht einmal mit den Tagen, nicht je Tag wiederholt.
  const {condenseDays}=await import("../planner-ui/views/plan.mjs");
  assert.deepEqual(condenseDays(["Tag 2: A. Tag 3: A.","Tag 1: B.","Tag 5: A.","Sonstiges","Sonstiges"].map(m=>m)),["Tag 2 und 3, 5: A.","Tag 1: B.","Sonstiges"]);
  for(const k of ["day:1","day:7","plan-manage","dayview:all","lock","why:1","copy"])assert.equal(await shell.locator(key(k)).count(),1,"vorhanden: "+k);
  const legacyButtons=await legacy.evaluate(()=>[...document.querySelectorAll("#view-plan button")].filter(b=>b.offsetParent).map(b=>b.textContent.replace(/\s+/g," ").trim()));
  for(const label of ["Gesamtplan kopieren","↻ Planung zurücksetzen","Manuell als gespielt bestätigen"])assert.ok(legacyButtons.includes(label),"Altseite bietet: "+label);
  assert.equal(plain(await shell.locator(key("plan-manage")).textContent()),"Planung zurücksetzen");
  // Zuruecksetzen mit Rueckfrage funktioniert auch hier
  await autoAnswer(shell,"cancel");await shell.locator(key("plan-manage")).click();await idle(shell);
  assert.equal((await shell.evaluate(()=>window.__asked))[0].title,"Planung zurücksetzen?");
  // Bestaetigen oeffnet den Editor fuer den Tag wie in der Altseite
  await shell.locator(key("lock")).click();await shell.waitForSelector("dialog.pl-dialog",{timeout:10000});
  await shell.keyboard.press("Escape");await idle(shell);
  // Plan kopieren erzeugt Text ohne Fehler
  await shell.locator(key("copy")).click();await idle(shell);
  assert.deepEqual(shell.errors,[]);
 }finally{await browser.close();s.close()}
});
