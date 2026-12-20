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

const gotoPlan=async page=>{await go(page,"#/plan",bare("day:1"))};
const alpha="0289PYLQGRJCUV";
const ownTag=i=>"#PYL"+"QGRJCUV"[i];            // same tags as the profile members m1..m6
const enemyTag=i=>"#2P"+alpha[i]+"Q";
const mem=(tag,name,th,attacks=[])=>({tag,name,townHallLevel:th,attacks});
const att=(a,d,stars,pct)=>({attackerTag:a,defenderTag:d,stars,destructionPercentage:pct});
function status(o={}){
 const season=new Date().toISOString().slice(0,7);
 const own=n=>[1,2,3,4].map(i=>mem(ownTag(i),"Spieler "+i,15+(i%2),[]));
 const enemy=[1,2,3,4].map(i=>mem(enemyTag(i),"Gegner "+i,17-(i%3),[]));
 const round=(day,state,o={})=>({day,available:true,warTag:"#PQ"+alpha[day]+"Y",teamSize:4,state,startTime:"2026120"+day+"T080000.000Z",
  clan:{tag:OWN,name:"Testclan",stars:o.ownStars??0,destructionPercentage:o.ownPct??0,members:o.own||own()},
  opponent:{tag:"#9"+alpha[day]+"PQ",name:"Gegner-Clan "+day,stars:o.enStars??0,destructionPercentage:o.enPct??0,members:o.enemy||enemy.map(m=>({...m}))}});
 const ownDone=[1,2,3,4].map((i,k)=>mem(ownTag(i),"Spieler "+i,15+(i%2),k<3?[att(ownTag(i),enemyTag(k+1),[3,2,1][k],[100,81.5,55][k])]:[]));
 const enemyDone=[1,2,3,4].map((i,k)=>mem(enemyTag(i),"Gegner "+i,17-(i%3),k<2?[att(enemyTag(i),ownTag(k+1),[2,1][k],[77,40][k])]:[]));
 const live=[1,2,3,4].map((i,k)=>mem(ownTag(i),"Spieler "+i,15+(i%2),k<2?[att(ownTag(i),k===1?"#2PPP":enemyTag(k+1),3,100)]:[]));
 return {ok:true,active:true,season,clanTag:OWN,warCount:7,detailsStatus:"complete",rounds:[
  round(1,"warEnded",{own:ownDone,enemy:enemyDone,ownStars:6,ownPct:78.5,enStars:3,enPct:41}),
  round(2,"inWar",{own:live,ownStars:6,ownPct:50,enStars:0,enPct:0}),
  round(3,"preparation",o.day3?{own:o.day3.map(i=>mem(ownTag(i),"Spieler "+i,15+(i%2),[]))}:{}),
  {day:4,available:false},{day:5,available:false},{day:6,available:false},{day:7,available:false}]};
}
const worldLive=(role="owner")=>{const w=world(role,OWN);return w};
async function openLive(browser,port,role="owner",st=status()){
 const page=await newPage(browser,port,worldLive(role));
 await page.evaluate(s=>{window.__STATUS=s;const t=setInterval(()=>{if(window.__FAKE){window.__FAKE.fn={"coc-cwl-status":()=>window.__STATUS};clearInterval(t)}},2)},st);
 await page.waitForFunction(()=>window.CWLCloud?.active===true&&window.CWLLegacy?.getProfile?.()?.members?.length>0,null,{timeout:30000});
 await page.waitForFunction(()=>window.__FAKE?.fn?.["coc-cwl-status"]);await page.evaluate(()=>window.CWLCloud.refreshLive());
 // wait for the live refresh of the existing app (the section appears on the day cards)
 await page.waitForFunction(()=>document.querySelector("#day-card-0 .cwl-live-day"),null,{timeout:30000});
 return page;
}

const legacyDay=(page,day,view)=>page.evaluate(({day,view})=>{
 const card=document.getElementById("day-card-"+(day-1)),sec=card.querySelector(".cwl-live-day"),t=n=>n?n.textContent.replace(/\s+/g," ").trim():null;
 const out={title:t(sec.querySelector(".cwl-live-header .cwl-live-label")),state:t(sec.querySelector(".cwl-live-header .badge")),
  names:[...sec.querySelectorAll(".cwl-live-clan-name")].map(t),sides:[...sec.querySelectorAll(".cwl-live-side-label")].map(t),
  score:t(sec.querySelector(".cwl-live-score")),caption:t(sec.querySelector(".cwl-live-score-caption")),detail:t(sec.querySelector(".cwl-live-score-detail")),
  halls:[...sec.querySelectorAll(".cwl-live-th")].map(t),status:[...sec.querySelectorAll(".statusline")].map(t).pop(),
  review:t(sec.querySelector(".cwl-prep-review")),swapOut:t(sec.querySelector(".cwl-prep-out")),swapIn:t(sec.querySelector(".cwl-prep-in")),copy:t(sec.querySelector(".cwl-copy-live-swaps")),
  tabs:[...sec.querySelectorAll("[data-attack-view]")].map(b=>b.textContent.trim()),counts:t(sec.querySelector(".cwl-attack-workspace-counts"))||null};
 if(view){const b=sec.querySelector('[data-attack-view="'+view+'"]');b.click();
  out.note=t(sec.querySelector(".cwl-attack-workspace-note"));
  const grid=sec.querySelector(".cwl-live-team-grid");out.gridHidden=grid.hidden;
  const side=view==="enemy"?".cwl-live-team-enemy":".cwl-live-team-own";
  out.rows=view==="plan"?[]:[...grid.querySelectorAll(side+" .cwl-live-attack:not([hidden]), "+side+" .cwl-roster-member")].map(t);
  out.summary=t(grid.querySelector(side+" summary"));if(view==="plan")out.summary=null;
  const empty=sec.querySelector(".cwl-attack-workspace-empty");out.empty=empty&&!empty.hidden?t(empty):null;
  const emptyIn=grid.querySelector(side+" .cwl-live-attack-empty");out.emptyIn=view==="plan"?null:t(emptyIn)}
 return out},{day,view});
const shellDay=async(page,day,view)=>{
 await page.locator(key("day:"+day)).click();await idle(page);
 const sec=page.locator(S+".pl-live-day");const t=async(sel)=>{const l=sec.locator(sel);return await l.count()?norm(await l.first().textContent()):null};
 const all=async sel=>(await sec.locator(sel).allTextContents()).map(norm);
 const out={title:await t(".pl-live-head .pl-eyebrow"),state:await t(".pl-live-head .pl-chip"),names:await all(".pl-live-clan"),sides:await all(".pl-live-side-label"),
  score:await t(".pl-live-score"),caption:await t(".pl-live-mid .pl-hint"),detail:await t(".pl-live-destruction"),halls:await all(".pl-live-hall"),status:await t(".pl-live-status"),
  review:await t(".pl-live-review"),swapOut:await t(".pl-live-out"),swapIn:await t(".pl-live-in"),copy:await t(".pl-live-review .pl-btn"),
  tabs:await all(".pl-live-tabs button"),counts:await t(".pl-live-counts")};
 if(view){await sec.locator('[data-live-view="'+view+'"]').click();await idle(page);
  out.note=await t(".pl-live-note");out.gridHidden=view==="plan";
  out.rows=view==="plan"?[]:await all(".pl-live-list > li");
  out.summary=view==="own"||view==="enemy"?await t(".pl-live-team-head"):null;
  out.empty=view==="open"?await t(".pl-live-empty"):null;out.emptyIn=view==="own"||view==="enemy"?await t(".pl-live-empty"):null;}
 return out};
const ASK=["swapOut","swapIn","copy","review","title","state","names","sides","score","caption","detail","halls","status","tabs","counts"];

test("Live-Kriegstag: Vergleich Altseite/Shell fuer beendet, laufend und Vorbereitung im Szenario CWL mitten drin",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port,page=await openLive(browser,port);
  await mountShell(page);await gotoPlan(page);
  const day=async(d,views)=>{
   const out={};
   for(const v of views){const L=await legacyDay(page,d,v),Sh=await shellDay(page,d,v);out[v]={L,Sh};
    for(const k of ASK)assert.deepEqual(Sh[k],L[k],`Tag ${d} ${v}: ${k}`);
    assert.equal(Sh.note,L.note,`Tag ${d} ${v}: Hinweis`);assert.deepEqual(Sh.rows,L.rows,`Tag ${d} ${v}: Zeilen`);
    if(v==="own"||v==="enemy"){assert.equal(Sh.summary.includes(L.summary.replace(/^Unser Team|^Gegnerteam/,"").trim()),true,`Tag ${d} ${v}: Zusammenfassung`);assert.equal(Sh.emptyIn,L.emptyIn===null?null:L.emptyIn)}
    if(v==="open")assert.equal(Sh.empty,L.empty,`Tag ${d}: nichts offen`);}
   return out};
  // beendet: Tag 1
  const d1=await day(1,["own","enemy","plan"]);
  assert.match(d1.own.L.title,/Tag 1/);assert.equal(d1.own.L.state,"Beendet");assert.equal(d1.own.L.score,"6:3");assert.match(d1.own.L.detail,/78,5 % : 41 %/);
  assert.equal(d1.own.L.rows.length,4);assert.match(d1.own.L.rows[1],/★★☆81,5 %/);assert.match(d1.own.L.rows[3],/Kein Angriff erfasst/);
  // laufend: Tag 2 mit offenen Angriffen
  const d2=await day(2,["open","own","enemy","plan"]);
  assert.equal(d2.open.L.state,"Krieg läuft");assert.equal(d2.open.L.rows.length,2,"zwei Angriffe offen");assert.match(d2.open.L.rows[0],/Angriff offen/);
  assert.ok(d2.own.L.rows.some(r=>/vsRH\?Ziel unbekannt/.test(r)),"Angriff auf unbekanntes Ziel bleibt erkennbar");assert.match(d2.open.L.tabs[0],/^Offen · 2$/);
  // Vorbereitung: Tag 3 (Aufstellung und Abgleich)
  const d3=await day(3,["plan","own","enemy"]);
  assert.equal(d3.plan.L.state,"Vorbereitung");assert.equal(d3.plan.L.score,"–:–");assert.equal(d3.plan.L.caption,"Vorbereitung");assert.equal(d3.own.L.rows.length,4,"Aufstellung in Clash");
  assert.match(d3.plan.L.review,/Wechsel nötig · 1 raus, 1 rein.*Raus: Spieler 1.*Rein: Spieler 6.*Aufstellungswechsel kopieren/,"Clash-Abgleich vorhanden");assert.equal(d3.plan.L.copy,"Aufstellungswechsel kopieren");
  // Tag 4 noch nicht freigegeben
  await page.locator(key("day:4")).click();await idle(page);
  assert.equal(norm(await page.locator(S+".pl-live-wait").textContent()),"CWL-Gegner Noch nicht von Clash freigegeben");
  assert.equal(await page.evaluate(()=>document.querySelector("#day-card-3 .cwl-live-day").textContent.replace(/\s+/g," ").trim()),"⚔️ CWL-Gegner Noch nicht von Clash freigegeben");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

const clipCapture=page=>page.evaluate(()=>{window.__copied=null;Object.defineProperty(navigator,"clipboard",{value:{writeText:async t=>{window.__copied=String(t)}},configurable:true})});
const copied=async page=>{await page.waitForFunction(()=>window.__copied);const t=await page.evaluate(()=>window.__copied);await page.evaluate(()=>{window.__copied=null});return t};

test("Wechseltext des Clash-Abgleichs: Aufstellungswechsel und bereits erfolgte Wechsel kopieren denselben Text wie der Knopf der Altseite",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port;
  for(const [name,st,label,expectText] of [["Wechsel noetig",status(),"Aufstellungswechsel kopieren",/^Tag 3/],["bereits in Clash",status({day3:[2,3,4,6]}),"Wechseltext kopieren",/^Tag 3/]]){
   const page=await openLive(browser,port,"owner",st);await clipCapture(page);await mountShell(page);await gotoPlan(page);
   await page.locator(key("day:3")).click();await idle(page);
   assert.equal(norm(await page.locator(key("live-copy:3")).textContent()),label,name);
   await page.evaluate(()=>document.querySelector("#day-card-2 .cwl-copy-live-swaps").click());const legacyText=await copied(page);
   assert.match(legacyText,expectText);assert.match(legacyText,/Rein/);
   await page.locator(key("live-copy:3")).click();assert.equal(await copied(page),legacyText,name+": gleicher Text");
   if(name==="bereits in Clash"){assert.match(norm(await page.locator(S+".pl-live-completed").textContent()),/^Seit Tag 2: 1 raus · 1 rein \(bereits in Clash\)$/);
    assert.equal(norm(await page.evaluate(()=>document.querySelector("#day-card-2 .cwl-prep-completed").textContent)),"Seit Tag 2: 1 raus · 1 rein (bereits in Clash)");
    assert.equal(await page.locator(S+".pl-live-out").count(),0,"kein Wechsel noetig: keine Raus/Rein-Zeilen")}
   assert.deepEqual(page.errors,[]);await page.close();
  }
 }finally{await browser.close();s.close()}
});

test("Tagesansicht: Auswahl bleibt bei neuen Clash-Daten, Aufstellung tritt zurueck, Beobachter sieht dasselbe",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port,page=await openLive(browser,port,"viewer");
  await mountShell(page);await gotoPlan(page);await page.locator(key("day:2")).click();await idle(page);
  assert.equal(await page.locator(S+".pl-lineup:not([hidden])").count(),0,"laufender Krieg: Standardansicht ist Offen, Aufstellung tritt zurueck");
  assert.equal(await page.locator(S+'[data-live-view="open"]').getAttribute("aria-pressed"),"true");
  await page.locator(key("live-tab:2:enemy")).click();await idle(page);
  assert.equal(await page.locator(S+'[data-live-view="enemy"]').getAttribute("aria-pressed"),"true");
  assert.equal(await page.locator(S+".pl-live-list > li").count(),4);
  // neue Clash-Daten (ein weiterer Angriff): Auswahl bleibt, Zeilen aktualisieren sich
  await page.evaluate(()=>{const r=window.__STATUS.rounds[1];r.opponent.members[2].attacks=[{attackerTag:r.opponent.members[2].tag,defenderTag:r.clan.members[2].tag,stars:1,destructionPercentage:33}];r.opponent.stars=1;});
  await page.evaluate(()=>window.CWLCloud.refreshLive());await page.waitForFunction(()=>/33 %/.test(document.querySelector("#day-card-1 .cwl-live-team-enemy").textContent));await idle(page);
  assert.equal(await page.locator(S+'[data-live-view="enemy"]').getAttribute("aria-pressed"),"true","Auswahl bleibt");
  assert.match(norm(await page.locator(S+".pl-live-list").textContent()),/33 %/);
  assert.equal(norm(await page.locator(S+".pl-live-score").textContent()),"6:1");
  await page.locator(key("live-tab:2:plan")).click();await idle(page);
  assert.equal(await page.locator(S+".pl-lineup:not([hidden])").count(),1,"Aufstellung sichtbar in der Ansicht Aufstellung");
  // Beobachter: keine Schreibaktion im Live-Bereich ausser dem Kopieren des Wechseltexts (wie Altseite)
  assert.equal(await page.locator(S+".pl-live-day button:not([data-live-view])").count(),0,"Tag 2 hat keine Aktionen");
  await page.locator(key("day:3")).click();await idle(page);
  assert.equal(await page.locator(key("live-copy:3")).count(),await page.evaluate(()=>document.querySelectorAll("#day-card-2 .cwl-copy-live-swaps").length),"Kopieren steht der Rolle wie in der Altseite zur Verfuegung");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Wappen: nur https-Adressen werden geladen, sonst Platzhalter (auch bei fremdem Modell)",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port,page=await openLive(browser,port);await mountShell(page);await gotoPlan(page);await page.locator(key("day:2")).click();await idle(page);
  assert.equal(await page.locator(S+".pl-live-day img").count(),0,"ohne Wappen-URL Platzhalter");
  await page.evaluate(()=>{const st=window.__planner.store.get().live;const days={...st.days};days[2]={...days[2],scoreboard:{...days[2].scoreboard,own:{...days[2].scoreboard.own,badge:"javascript:alert(1)"},enemy:{...days[2].scoreboard.enemy,badge:"https://example.invalid/b.png"}}};window.__planner.store.set({live:{...st,days}})});
  await idle(page);
  const imgs=await page.locator(S+".pl-live-day img").evaluateAll(l=>l.map(i=>i.getAttribute("src")));
  assert.deepEqual(imgs,["https://example.invalid/b.png"],"javascript:-Adresse wird nie geladen");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});
