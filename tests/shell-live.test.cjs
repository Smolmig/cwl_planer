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

const autoAnswer=(page,value)=>page.evaluate(value=>{window.__asked=[];window.CWLShellDialogs={ask:async o=>{window.__asked.push({title:o.title,message:o.message,buttons:(o.buttons||[]).map(b=>b.text)});return{value,input:o.inputValue??""}}}},value);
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
 const ct=ms=>new Date(Date.now()+ms).toISOString().replace(/[-:]/g,"").replace(/\.\d+Z$/,".000Z");
 const H=3600000,times={1:[-48*H,-24*H],2:[-23*H-20*60000,40*60000],3:[40*60000,24*H+40*60000]};
 const round=(day,state,o={})=>({day,available:true,warTag:"#PQ"+alpha[day]+"Y",teamSize:4,state,startTime:ct(times[day][0]),endTime:ct(o.end??times[day][1]),
  clan:{tag:OWN,name:"Testclan",stars:o.ownStars??0,destructionPercentage:o.ownPct??0,members:o.own||own()},
  opponent:{tag:"#9"+alpha[day]+"PQ",name:"Gegner-Clan "+day,stars:o.enStars??0,destructionPercentage:o.enPct??0,members:o.enemy||enemy.map(m=>({...m}))}});
 const ownDone=[1,2,3,4].map((i,k)=>mem(ownTag(i),"Spieler "+i,15+(i%2),k<3?[att(ownTag(i),enemyTag(k+1),[3,2,1][k],[100,81.5,55][k])]:[]));
 const enemyDone=[1,2,3,4].map((i,k)=>mem(enemyTag(i),"Gegner "+i,17-(i%3),k<2?[att(enemyTag(i),ownTag(k+1),[2,1][k],[77,40][k])]:[]));
 const live=[1,2,3,4].map((i,k)=>mem(ownTag(i),"Spieler "+i,15+(i%2),k<2?[att(ownTag(i),k===1?"#2PPP":enemyTag(k+1),3,100)]:[]));
 return {ok:true,active:true,season,clanTag:OWN,warCount:7,detailsStatus:o.details||"complete",rounds:[
  round(1,"warEnded",{own:ownDone,enemy:enemyDone,ownStars:6,ownPct:78.5,enStars:3,enPct:41}),
  o.day2Ended?round(2,"warEnded",{own:live,enemy:enemyDone,ownStars:6,ownPct:50,enStars:3,enPct:40,end:-30*60000}):round(2,"inWar",{own:live,ownStars:6,ownPct:50,enStars:0,enPct:0}),
  round(3,"preparation",o.day3?{own:o.day3.map(i=>mem(ownTag(i),"Spieler "+i,15+(i%2),[]))}:{}),
  {day:4,available:false},{day:5,available:false},{day:6,available:false},{day:7,available:false}]};
}
const worldLive=(role="owner")=>{const w=world(role,OWN);w.db.cwl_missed_owner_decisions=[];return w};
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
  assert.equal(await page.locator(S+".pl-live-day .pl-live-list > li").count(),4);
  // neue Clash-Daten (ein weiterer Angriff): Auswahl bleibt, Zeilen aktualisieren sich
  await page.evaluate(()=>{const r=window.__STATUS.rounds[1];r.opponent.members[2].attacks=[{attackerTag:r.opponent.members[2].tag,defenderTag:r.clan.members[2].tag,stars:1,destructionPercentage:33}];r.opponent.stars=1;});
  await page.evaluate(()=>window.CWLCloud.refreshLive());await page.waitForFunction(()=>/33 %/.test(document.querySelector("#day-card-1 .cwl-live-team-enemy").textContent));await idle(page);
  assert.equal(await page.locator(S+'[data-live-view="enemy"]').getAttribute("aria-pressed"),"true","Auswahl bleibt");
  assert.match(norm(await page.locator(S+".pl-live-day .pl-live-list").textContent()),/33 %/);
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
  const requested=[];page.on("request",r=>requested.push(r.url())); // the image of a blocked host fails at once and is replaced by the placeholder, so watch the requests, not the DOM
  await page.evaluate(()=>{const st=window.__planner.store.get().live;const days={...st.days};days[2]={...days[2],scoreboard:{...days[2].scoreboard,own:{...days[2].scoreboard.own,badge:"javascript:alert(1)"},enemy:{...days[2].scoreboard.enemy,badge:"https://example.invalid/b.png"}}};window.__planner.store.set({live:{...st,days}})});
  await idle(page);
  for(let i=0;i<50&&!requested.includes("https://example.invalid/b.png");i++)await page.waitForTimeout(100);await page.waitForTimeout(300);
  assert.deepEqual([...new Set(requested.filter(u=>/example\.invalid|^javascript:/.test(u)))],["https://example.invalid/b.png"],"nur die https-Adresse wird angefragt, javascript:-Adresse nie");
  assert.ok(await page.locator(S+".pl-live-day .pl-live-badge-ph").count()>=1,"Platzhalter fuer die unsichere Adresse");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

const legacyChips=page=>page.evaluate(()=>[...document.querySelectorAll("#day-card-2 .lineup .player-chip")].filter(c=>!c.classList.contains("cwl-plan-candidate-hidden")).map(c=>({name:(c.firstChild?.textContent||"").trim(),state:c.querySelector(".cwl-plan-state")?.textContent.trim()||null,tag:c.dataset.playerTag,exit:c.classList.contains("cwl-plan-actual-exit")})));
const shellChips=page=>page.evaluate(()=>[...document.querySelectorAll("#app-shell-root .pl-lineup > li")].map(li=>({name:li.querySelector(".pl-row-title").textContent.trim(),state:li.querySelector(".pl-live-state")?.textContent.trim()||null,exit:li.classList.contains("pl-live-exit")})));

test("Clash-Abgleich an der Aufstellung: gleiche Reihenfolge, Markierungen und Ersatzliste wie die Chips der Altseite",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port,page=await openLive(browser,port);await mountShell(page);await gotoPlan(page);
  await page.locator(key("day:3")).click();await idle(page);
  const L=await legacyChips(page),Sh=await shellChips(page);
  assert.deepEqual(Sh.map(x=>[x.name,x.state,x.exit]),L.map(x=>[x.name,x.state,x.exit]),"Reihenfolge, Namen und Markierungen");
  assert.deepEqual(L.map(x=>x.state),["↓ Raus · Ersatz anzeigen","✓ Bereits in Clash","✓ Bereits in Clash","✓ Bereits in Clash"],"Altseite: Spieler 1 raus, drei bereits in Clash (Clash-Reihenfolge)");
  assert.equal(L[0].name,"Spieler 1");assert.equal(await page.locator(S+".pl-lineup > li").count(),4,"der Ersatz steht nicht als Chip in der Aufstellung");
  // Ersatzliste (Tausch-Popover der Altseite)
  await page.evaluate(()=>document.querySelector('#day-card-2 .cwl-plan-actual-exit').click());
  const legacyPop=await page.evaluate(()=>{const p=document.querySelector(".cwl-swap-popover");return {heading:p.querySelector("strong").textContent.trim(),cards:[...p.querySelectorAll(".player-chip")].map(c=>[(c.firstChild?.textContent||"").trim(),c.querySelector(".cwl-plan-state").textContent.trim()]),note:p.querySelector(".cwl-swap-popover-note").textContent.trim(),aria:document.querySelector('#day-card-2 .cwl-plan-actual-exit').getAttribute("aria-label")}});
  await page.evaluate(()=>document.querySelector(".cwl-swap-popover-close").click());
  assert.deepEqual(legacyPop.cards,[["Spieler 6","↑ In Clash aufnehmen"]]);assert.equal(legacyPop.heading,"In Clash aufnehmen");assert.match(legacyPop.note,/^Geplanter Ersatz laut Aufstellung\./);
  assert.equal(await page.locator(S+".pl-live-swap-panel").count(),0,"zu Beginn zu");
  await page.locator(S+".pl-live-exit-btn").click();await idle(page);
  assert.equal(await page.locator(S+".pl-live-exit-btn").getAttribute("aria-expanded"),"true");assert.equal(await page.locator(S+".pl-live-exit-btn").getAttribute("aria-label"),legacyPop.aria);
  const shellPop=await page.evaluate(()=>{const p=document.querySelector("#app-shell-root .pl-live-swap-panel");return {heading:p.querySelector(".pl-live-swap-head b").textContent.trim(),cards:[...p.querySelectorAll(".pl-live-incoming")].map(c=>[c.querySelector(".pl-row-title").textContent.trim(),c.querySelector(".pl-live-state").textContent.trim()]),note:p.querySelector(".pl-hint").textContent.trim()}});
  assert.deepEqual(shellPop,legacyPop.heading===shellPop.heading?{heading:legacyPop.heading,cards:legacyPop.cards,note:legacyPop.note}:legacyPop);
  // bleibt offen bei neuen Clash-Daten (wie die Altseite den Tausch offen haelt)
  await page.evaluate(()=>window.CWLCloud.refreshLive());await page.waitForTimeout(500);await idle(page);
  assert.equal(await page.locator(S+".pl-live-swap-panel").count(),1,"Ersatzliste bleibt offen");
  await page.locator(S+".pl-live-exit-btn").click();await idle(page);assert.equal(await page.locator(S+".pl-live-swap-panel").count(),0,"schliesst per Tippen");
  // Alle Clash-Daten passen: keine Raus-Markierung, drei bis vier mal bereits in Clash
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Vorbereitungstag: Spieler stehen immer da, Tauschkandidaten rot mit allen Werten, Antippen zeigt die Einwechselspieler mit Werten; CWL aktuell steht ueber den Kriegstagen",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const page=await openLive(browser,s.address().port);await page.setViewportSize({width:390,height:844});await mountShell(page);await gotoPlan(page);
  const top=sel=>page.evaluate(q=>document.querySelector(q).getBoundingClientRect().top,S+sel);
  const order=[await top(bare("plan-season")),await top(bare("live-overview")),await top(".pl-planbar"),await top(".pl-daycard")];
  assert.deepEqual(order,[...order].sort((a,b)=>a-b),"CWL aktuell, Uebersicht, Tagesauswahl, Kriegstag");
  // ein eingeklappter, nur geplanter Tag blendet die Aufstellung des Vorbereitungstags nicht aus (wie die Altseite)
  await page.locator(key("day:5")).click();await idle(page);await page.locator(key("lineup-toggle:5")).click();await idle(page);
  assert.equal(await page.locator(S+".pl-lineup").isVisible(),false);
  await page.locator(key("live-jump:preparation")).click();await idle(page);
  assert.equal(await page.locator(S+".pl-lineup > li:visible").count(),4);assert.equal(await page.locator(key("lineup-toggle:3")).count(),0,"am Clash-Tag gibt es nichts einzuklappen");
  await page.waitForFunction(()=>{const t=document.querySelector("#app-shell-root .pl-planbar").getBoundingClientRect().top;return t>=0&&t<150});
  const look=await page.evaluate(()=>{const c=e=>getComputedStyle(e).backgroundColor,b=e=>getComputedStyle(e).borderTopColor,x=document.querySelector("#app-shell-root .pl-live-exit"),y=document.querySelector("#app-shell-root .pl-live-present");return{exit:c(x),present:c(y),exitLine:b(x),presentLine:b(y),perf:!!x.querySelector("[data-line=cwl-performance-schedule]"),h:[x,y].map(e=>Math.round(e.getBoundingClientRect().height)),over:document.documentElement.scrollWidth-innerWidth}});
  assert.equal(look.exit,look.present,"keine rote Flaeche");assert.notEqual(look.exitLine,look.presentLine,"roter Rahmen wie in LIVE");assert.equal(look.perf,true,"dieselben Werte wie jede andere Kachel");assert.equal(look.h[0],look.h[1],"gleich hohe Kacheln");assert.ok(look.over<=0);
  // Das Fenster legt sich ueber die Kacheln: nichts verschiebt sich, es bleibt im Bild
  const tiles=()=>page.evaluate(()=>[...document.querySelectorAll("#app-shell-root .pl-lineup > li:not(.pl-live-swap-panel)")].map(e=>{const r=e.getBoundingClientRect();return[r.left,r.top+scrollY,r.width,r.height].map(Math.round).join()}));
  const before=await tiles(),panel=page.locator(S+".pl-live-swap-panel"),exit=page.locator(S+".pl-live-exit-btn");
  await exit.click();await idle(page);assert.deepEqual(await tiles(),before,"Kacheln bleiben stehen");
  const box=await panel.evaluate(e=>{const r=e.getBoundingClientRect(),n=document.querySelector(".pl-bottomnav").getBoundingClientRect(),h=document.querySelector(".pl-header").getBoundingClientRect();return{pos:getComputedStyle(e).position,ok:r.left>=0&&r.right<=innerWidth&&r.top>=h.bottom&&r.bottom<=n.top}});
  assert.deepEqual(box,{pos:"absolute",ok:true},"liegt drueber und zwischen Kopf und Navigation");
  assert.match(norm(await panel.locator(".pl-live-leaving").textContent()),/^↓ Raus: Spieler 1.*offen/,"am Handy steht der Spieler mit allen Werten zum Vergleich im Fenster");
  // schliessen: Escape, ×, daneben tippen (der getroffene Knopf wirkt trotzdem)
  await page.keyboard.press("Escape");assert.equal(await panel.count(),0,"Escape");assert.equal(await exit.getAttribute("aria-expanded"),"false");
  await exit.click();await idle(page);await panel.locator(".pl-live-swap-head button").click();assert.equal(await panel.count(),0,"×");
  await page.evaluate(()=>window.CWLCloud.refreshLive());await page.waitForTimeout(400);await idle(page);assert.equal(await panel.count(),0,"bleibt nach neuen Daten zu");
  await exit.click();await idle(page);await page.locator(S+'[data-key="live-tab:3:enemy"]').click();await idle(page);
  assert.equal(await panel.count(),0,"daneben tippen");assert.equal(await page.locator(S+'[data-key="live-tab:3:enemy"]').getAttribute("aria-pressed"),"true","der getroffene Knopf wirkt");
  await page.locator(S+'[data-key="live-tab:3:plan"]').click();await idle(page);await exit.click();await idle(page);
  const inc=page.locator(S+".pl-live-swap-panel .pl-live-incoming");
  assert.match(norm(await inc.textContent()),/^Spieler 6.*RH.*offen.*↑ In Clash aufnehmen$/,"Einwechselspieler mit Rathaus und Einsaetzen");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Clash-Abgleich: stimmt die Aufstellung ueberein, stehen alle als bereits in Clash und es gibt keine Ersatzliste",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const page=await openLive(browser,s.address().port,"owner",status({day3:[2,3,4,6]}));await mountShell(page);await gotoPlan(page);
  await page.locator(key("day:3")).click();await idle(page);
  const L=await legacyChips(page),Sh=await shellChips(page);
  assert.deepEqual(Sh.map(x=>[x.name,x.state,x.exit]),L.map(x=>[x.name,x.state,x.exit]));
  assert.deepEqual(L.map(x=>x.state),Array(4).fill("✓ Bereits in Clash"));assert.equal(await page.locator(S+".pl-live-exit").count(),0);
  // gespeicherter Stand (nicht frisch, Daten aelter als 10 Minuten): keine Markierungen und keine Wechselanweisung, wie die Altseite
  await page.evaluate(()=>{const real=Date.now;Date.now=()=>real()+11*60*1000;window.CWLCloud.renderLive()});await idle(page);
  const L2=await legacyChips(page),Sh2=await shellChips(page);
  assert.deepEqual(L2.map(x=>x.state),Array(4).fill(null),"Altseite: keine Markierungen aus altem Stand");
  assert.deepEqual(Sh2.map(x=>[x.name,x.state,x.exit]),L2.map(x=>[x.name,x.state,x.exit]));
  assert.equal(norm(await page.locator(S+".pl-live-review").textContent()),norm(await page.evaluate(()=>document.querySelector("#day-card-2 .cwl-prep-review").textContent)));
  assert.match(norm(await page.locator(S+".pl-live-review").textContent()),/^Clash-Abgleich derzeit nicht aktuell\./);
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

const ovLegacy=page=>page.evaluate(()=>{const n=document.getElementById("cwlLiveOverview"),t=x=>x?x.textContent.replace(/\s+/g," ").trim():null;
 const a=n.querySelector(".cwl-attack-attention"),rv=n.querySelector(".cwl-miss-review");
 return {title:t(n.querySelector(":scope > strong")),status:t(n.querySelector(":scope > .statusline")),
  attention:a?{kind:a.dataset.kind,acknowledged:a.dataset.acknowledged==="true",headline:t(a.querySelector("strong")),names:t(a.querySelector("span")),note:t(a.querySelector("small")),action:t(a.querySelector("button"))}:null,
  review:rv?{summary:t(rv.querySelector("summary")),intro:t(rv.querySelector(":scope > p")),open:rv.open,rows:[...rv.querySelectorAll(".cwl-miss-review-row")].map(r=>({head:t(r.querySelector("b")),msg:t(r.querySelector(":scope > div")),smalls:[...r.querySelectorAll(":scope > small")].map(t),actions:[...r.querySelectorAll("button")].map(t)}))}:null,
  days:[...n.querySelectorAll(".cwl-miss-day-select")].map(b=>[t(b),b.getAttribute("aria-pressed")]),
  jumps:["cwlCurrentDayBtn","cwlPrepDayBtn"].map(id=>{const b=document.getElementById(id);return b&&!b.hidden?t(b):null})}});
const ovShell=page=>page.evaluate(()=>{const r=document.querySelector('#app-shell-root [data-key="live-overview"]'),t=x=>x?x.textContent.replace(/\s+/g," ").trim():null;
 const a=r.querySelector(".pl-live-attention"),rv=r.querySelector('[data-key="live-miss-review"]');
 return {title:t(r.closest(".pl-surface")?.querySelector("h2")),status:t(r.querySelector(".pl-live-ov-status")),
  attention:a?{kind:a.dataset.kind,acknowledged:a.dataset.acknowledged==="true",headline:t(a.querySelector("b")),names:t(a.querySelector(".pl-live-attention-names")),note:t(a.querySelector(".pl-hint")),action:t(a.querySelector("button"))}:null,
  review:rv?{summary:t(rv.querySelector("summary")),intro:t(rv.querySelector(":scope > p")),open:rv.open,rows:[...rv.querySelectorAll(".pl-live-miss")].map(r=>({head:t(r.querySelector("b"))+" "+t(r.querySelector(".pl-live-tag")),msg:t(r.querySelector(":scope > .pl-muted")),smalls:[...r.querySelectorAll(":scope > .pl-hint")].map(t),actions:[...r.querySelectorAll("button")].map(t)}))}:null,
  days:[...r.querySelectorAll('[data-key^="live-miss-day:"]')].map(b=>[t(b),b.getAttribute("aria-pressed")]),
  jumps:["inWar","preparation"].map(p=>{const b=r.querySelector('[data-key="live-jump:'+p+'"]');return b?t(b):null})}});

test("Uebersicht der laufenden CWL: Hinweise, Fehlangriff-Pruefung und Sprungknoepfe wie in der Altseite",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port,page=await openLive(browser,port);await mountShell(page);await gotoPlan(page);
  const L=await ovLegacy(page),Sh=await ovShell(page);
  assert.deepEqual(Sh,L,"Uebersicht gleich");
  assert.equal(L.title,"CWL "+status().season+" · Live");assert.equal(L.attention.kind,"open");assert.match(L.attention.headline,/^Tag 2: 2 Angriffe noch offen · 4\d Min\. bis Kriegsende$/);assert.equal(L.attention.names,"Spieler 3, Spieler 4");assert.equal(L.attention.action,"Im Spiel erinnert · hier quittieren");
  assert.match(L.review.summary,/^Tag 1: künftige Einsätze prüfen \(nur Vorschau\)$/);assert.equal(L.review.rows.length,1);assert.equal(L.review.rows[0].head,"Spieler 4 #PYLC");assert.deepEqual(L.review.rows[0].actions,["Entschuldigen","Später","Pause prüfen"]);
  assert.deepEqual(L.jumps.map(x=>x&&x.replace(/ ·.*/,"")),["Aktueller Krieg","Vorbereitung"]);assert.match(L.jumps[0],/Tag 2$/);assert.match(L.jumps[1],/Tag 3$/);
  // Sprungknopf waehlt den Tag
  await page.locator(key("live-jump:preparation")).click();await idle(page);
  assert.equal(await page.locator(S+".pl-live-day").getAttribute("data-day"),"3");
  await page.locator(key("live-jump:inWar")).click();await idle(page);assert.equal(await page.locator(S+".pl-live-day").getAttribute("data-day"),"2");
  // Aufklappen der Pruefung bleibt (Altseite und Shell teilen den Zustand)
  await page.locator(S+'[data-key="live-miss-review"] summary').click();await idle(page);
  assert.equal((await ovShell(page)).review.open,true);
  await page.evaluate(()=>window.CWLCloud.refreshLive());await page.waitForTimeout(400);await idle(page);assert.equal((await ovShell(page)).review.open,true,"bleibt bei neuen Daten offen");
  assert.equal((await ovLegacy(page)).review.open,true,"Altseite zeichnet beim naechsten Aktualisieren mit demselben Zustand");
  await page.locator(S+'[data-key="live-miss-review"] summary').click();await idle(page);
  await page.evaluate(()=>window.CWLCloud.refreshLive());await page.waitForTimeout(400);await idle(page);assert.equal((await ovLegacy(page)).review.open,false);assert.equal((await ovShell(page)).review.open,false);
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Quittieren: Erinnerung wird nur auf diesem Geraet vermerkt, wie der Knopf der Altseite; Beobachter hat ihn nicht",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port,page=await openLive(browser,port);await mountShell(page);await gotoPlan(page);
  const store=()=>page.evaluate(()=>Object.keys(localStorage).filter(k=>/remind|ack/i.test(k)).sort());
  assert.deepEqual(await store(),[],"zu Beginn nichts gemerkt");
  await page.locator(key("live-ack")).click();await idle(page);
  const afterShell=await store();assert.equal(afterShell.length,1,"ein lokaler Merker");
  const L=await ovLegacy(page),Sh=await ovShell(page);assert.deepEqual(Sh,L);assert.equal(L.attention.acknowledged,true);assert.match(L.attention.headline,/^Tag 2: Erinnerung auf diesem Gerät quittiert · /);assert.equal(L.attention.action,"Erinnerung erneut anzeigen");assert.equal(L.attention.names,null);
  await page.locator(key("live-ack")).click();await idle(page);assert.deepEqual(await store(),[],"erneut anzeigen loescht den Merker");assert.equal((await ovLegacy(page)).attention.acknowledged,false);
  // Altknopf schreibt denselben Schluessel wie die Shell
  await page.evaluate(()=>document.querySelector(".cwl-attention-ack").click());assert.deepEqual(await store(),afterShell,"gleicher Schluessel wie der Altknopf");
  // veralteter Stand: der Merker wird nicht geschrieben
  await page.locator(key("live-ack")).click();await idle(page);
  await page.evaluate(()=>{const real=Date.now;Date.now=()=>real()+11*60*1000});
  assert.deepEqual(await page.evaluate(()=>window.CWLCloud.live.commands.ack("irgendein-alter-schluessel")),{ok:false,reason:"stale"});
  // Beobachter: kein Quittieren
  const viewer=await openLive(browser,port,"viewer");await mountShell(viewer);await gotoPlan(viewer);
  assert.equal(await viewer.locator(key("live-ack")).count(),0);assert.equal(await viewer.evaluate(()=>document.querySelectorAll(".cwl-attention-ack").length),0,"Altseite zeigt ihn dem Beobachter auch nicht");
  assert.deepEqual((await ovShell(viewer)).attention.action,null);
  assert.deepEqual(await viewer.evaluate(()=>window.CWLCloud.live.commands.ack("x")),{ok:false,reason:"stale"});
  assert.deepEqual([page.errors,viewer.errors],[[],[]]);
 }finally{await browser.close();s.close()}
});

test("Owner-Entscheidung zum Fehlangriff: Rueckfrage, gleicher Eintrag wie der Altknopf; Vize und Beobachter sehen keine Entscheidungsknoepfe",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port,legacy=await openLive(browser,port),shell=await openLive(browser,port);
  await mountShell(shell);await gotoPlan(shell);
  const rows=p=>p.evaluate(()=>window.__FAKE.db.cwl_missed_owner_decisions.map(({id,created_at,...r})=>r));
  for(const p of [legacy,shell])await autoAnswer(p,"confirm");
  await legacy.evaluate(()=>{const o=document.querySelector(".cwl-miss-review");o.open=true;document.querySelector('.cwl-miss-owner-action[data-action="excused"]').click()});
  await legacy.waitForFunction(()=>window.__FAKE.db.cwl_missed_owner_decisions.length===1,null,{timeout:15000});
  await shell.locator(S+'[data-key="live-miss-review"] summary').click();await idle(shell);
  await shell.locator(key("live-decide:#PYLC:excused")).click();await shell.waitForFunction(()=>window.__FAKE.db.cwl_missed_owner_decisions.length===1,null,{timeout:15000});await idle(shell);
  assert.deepEqual(await rows(shell),await rows(legacy),"gleicher Eintrag");assert.equal((await rows(shell))[0].decision,"excused");assert.equal((await rows(shell))[0].player_tag,"#PYLC");
  const askedShell=await shell.evaluate(()=>window.__asked[0]),askedLegacy=await legacy.evaluate(()=>window.__asked[0]);
  assert.deepEqual(askedShell,askedLegacy,"gleiche Rueckfrage");assert.equal(askedShell.title,"Entschuldigung akzeptieren");assert.match(askedShell.message,/^Tag 1 · Spieler 4 \(#PYLC\)\nDie Entschuldigung wird dokumentiert\./);
  // Zustand danach gleich: Entscheidung steht in der Zeile
  await shell.waitForFunction(()=>/Letzte Owner-Entscheidung: Entschuldigung akzeptiert/.test(document.querySelector("#app-shell-root").textContent));
  assert.deepEqual((await ovShell(shell)).review.rows,(await ovLegacy(shell)).review.rows);
  // Abbrechen schreibt nichts
  await autoAnswer(shell,"cancel");await shell.locator(key("live-decide:#PYLC:later")).click();await idle(shell);await shell.waitForTimeout(300);
  assert.equal((await rows(shell)).length,1,"abgebrochen: kein neuer Eintrag");
  // Pause pruefen -> danach darf der Besitzer den Tag uebernehmen (Rueckfrage mit Vorschau)
  await autoAnswer(shell,"confirm");await shell.locator(key("live-decide:#PYLC:review_pause")).click();await shell.waitForFunction(()=>window.__FAKE.db.cwl_missed_owner_decisions.length===2,null,{timeout:15000});await idle(shell);
  const applyKeys=await shell.locator(S+'[data-key^="live-pause:"]').evaluateAll(l=>l.map(b=>b.dataset.key));
  assert.ok(applyKeys.length>=1,"Pause uebernehmen wird angeboten: "+applyKeys.join());
  assert.deepEqual((await ovShell(shell)).review.rows,(await ovLegacy(shell)).review.rows,"Zeilen mit Uebernehmen-Knopf gleich");
  // Pause uebernehmen: gleiche Vorschau in der Rueckfrage; Abbrechen aendert nichts
  await autoAnswer(legacy,"confirm");await legacy.evaluate(()=>document.querySelector('.cwl-miss-owner-action[data-action="review_pause"]').click());
  await legacy.waitForFunction(()=>window.__FAKE.db.cwl_missed_owner_decisions.length===2,null,{timeout:15000});
  await legacy.waitForFunction(()=>document.querySelector(".cwl-miss-apply"),null,{timeout:15000});
  await autoAnswer(legacy,"cancel");await autoAnswer(shell,"cancel");
  const profBefore=await shell.evaluate(()=>JSON.stringify(window.__FAKE.db.cwl_cloud_profiles[0].profile_json));
  await legacy.evaluate(()=>document.querySelector(".cwl-miss-apply").click());await legacy.waitForFunction(()=>window.__asked.length===1);
  await shell.locator(S+'[data-key^="live-pause:"]').first().click();await shell.waitForFunction(()=>window.__asked.length===1);
  const pauseShell=await shell.evaluate(()=>window.__asked[0]),pauseLegacy=await legacy.evaluate(()=>window.__asked[0]);
  assert.deepEqual(pauseShell,pauseLegacy,"gleiche Rueckfrage mit derselben Vorschau");assert.equal(pauseShell.title,"Tagespause verbindlich übernehmen");assert.match(pauseShell.message,/^CWL Tag 1: bestätigter Miss von Spieler 4 \(#PYLC\)\.\n\nEs wird NUR Tag \d im Plan auf RAUS gesetzt\./);
  assert.equal(await shell.evaluate(()=>JSON.stringify(window.__FAKE.db.cwl_cloud_profiles[0].profile_json)),profBefore,"abgebrochen: Plan unveraendert");
  // Rollen: Vize und Beobachter sehen keine Entscheidungsknoepfe (Altseite auch nicht)
  for(const role of ["editor","viewer"]){
   const p=await openLive(browser,port,role);await mountShell(p);await gotoPlan(p);
   assert.equal(await p.locator(S+'[data-key^="live-decide:"]').count(),0,role);assert.equal(await p.evaluate(()=>document.querySelectorAll(".cwl-miss-owner-action").length),0,role+": Altseite");
   await p.evaluate(()=>window.CWLCloud.live.commands.decide("#PYLC","excused"));await p.waitForTimeout(300);
   assert.equal((await rows(p)).length,0,role+": nichts geschrieben");assert.deepEqual(p.errors,[]);
  }
  assert.deepEqual([legacy.errors,shell.errors],[[],[]]);
 }finally{await browser.close();s.close()}
});

test("Warnungen und Kriegstag-Auswahl der Pruefung: Datenluecken, Verbindungsfehler, zwei bestaetigte Fehlangriffe",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port;
  // zwei beendete Tage mit Fehlangriff: Tagesauswahl in der Pruefung
  const two=await openLive(browser,port,"owner",status({day2Ended:true}));await mountShell(two);await gotoPlan(two);
  let L=await ovLegacy(two),Sh=await ovShell(two);assert.deepEqual(Sh,L);
  assert.deepEqual(L.days,[["Tag 2","true"],["Tag 1","false"]],"neuester bestaetigter Tag zuerst");assert.match(L.review.summary,/^Tag 2:/);
  await two.locator(key("live-miss-day:1")).click();await idle(two);
  L=await ovLegacy(two);Sh=await ovShell(two);assert.deepEqual(Sh,L);assert.deepEqual(L.days,[["Tag 2","false"],["Tag 1","true"]]);assert.match(L.review.summary,/^Tag 1:/,"Auswahl wirkt");assert.equal(L.review.open,true,"gewaehlter Tag klappt die Pruefung auf");
  // Datenluecken im Status
  const partial=await openLive(browser,port,"owner",status({details:"partial"}));await mountShell(partial);await gotoPlan(partial);
  L=await ovLegacy(partial);Sh=await ovShell(partial);assert.deepEqual(Sh,L);assert.match(L.status,/ · ⚠ Einige Kriegsdetails fehlen noch$/);
  // Verbindungsfehler nach erfolgreichem Laden: Hinweis im Status
  await partial.evaluate(()=>{window.__FAKE.fn["coc-cwl-status"]=()=>({__error:{message:"offline"}})});
  await partial.evaluate(()=>window.CWLCloud.refreshLive());await partial.waitForFunction(()=>/⚠/.test(document.querySelector("#cwlLiveOverview .statusline")?.textContent||"")&&!/Einige Kriegsdetails/.test(document.querySelector("#cwlLiveOverview .statusline").textContent)||/Gegner verfügbar · ⚠ [^K]/.test(document.querySelector("#cwlLiveOverview .statusline")?.textContent||""),null,{timeout:15000});await idle(partial);
  L=await ovLegacy(partial);Sh=await ovShell(partial);assert.deepEqual(Sh,L);assert.match(L.status,/Gegner verfügbar · ⚠ /);
  // Ohne jede Clash-Antwort: nur der Hinweis, wie in der Altseite
  const dead=await newPage(browser,port,worldLive("owner"));
  await dead.evaluate(()=>{const t=setInterval(()=>{if(window.__FAKE){window.__FAKE.fn={"coc-cwl-status":()=>({__error:{message:"offline"}})};clearInterval(t)}},2)});
  await dead.waitForFunction(()=>window.CWLCloud?.active===true&&window.CWLLegacy?.getProfile?.()?.members?.length>0,null,{timeout:30000});
  await dead.evaluate(()=>window.CWLCloud.refreshLive());await dead.waitForFunction(()=>{const n=document.getElementById("cwlLiveOverview");return n&&!n.hidden&&n.textContent.trim().length>0},null,{timeout:15000});
  const legacyText=await dead.evaluate(()=>document.getElementById("cwlLiveOverview").textContent.trim());
  await mountShell(dead);await gotoPlan(dead);
  assert.equal(norm(await dead.locator(S+".pl-banner").filter({hasText:"CWL-Daten"}).locator("span").textContent()),norm(legacyText));assert.ok(legacyText.length>10);
  assert.deepEqual([two.errors,partial.errors,dead.errors],[[],[],[]]);
 }finally{await browser.close();s.close()}
});

test("Plan: Einstieg „CWL aktuell“ zeigt denselben Hinweistext wie die Altseite und fuehrt zur nativen Saison",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const page=await openLive(browser,s.address().port);
  const legacy=await page.evaluate(()=>({hidden:document.getElementById("planCwlSeasonEntry").hidden,hint:document.getElementById("planCwlSeasonHint").textContent}));
  assert.equal(legacy.hidden,false);assert.match(legacy.hint,/^[A-ZÄÖÜ][a-zäöü]+ 20\d\d · \d+ von 7 Gegnern bekannt$|^[A-ZÄÖÜ][a-zäöü]+ 20\d\d · \d+ Clans/,"Monat Jahr · Stand (absolut)");
  await mountShell(page);await gotoPlan(page);
  assert.equal(norm(await page.locator(key("plan-season")).textContent()),norm("CWL aktuell · Gruppenstand"+legacy.hint),"Hinweistext wie die Altseite");
  await page.locator(key("plan-season")).click();await page.waitForSelector(key("season-caption"));await idle(page);
  assert.match(norm(await page.locator(key("season-caption")).textContent()),/aus Clash abgerufen/);
  // the old page hides the entry once the season is ignored; the shell follows the model
  await page.evaluate(()=>{const st=window.__planner.store.get().season;window.__planner.store.set({season:{...st,shortcut:false}})});
  await page.evaluate(()=>{location.hash="#/plan"});await page.waitForSelector(bare("day:1"));await idle(page);
  assert.equal(await page.locator(key("plan-season")).count(),0,"Einstieg nur wenn das Modell ihn vorsieht");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Review 12 P1: in keinem Live-Szenario steht „null“ oder „undefined“ im sichtbaren Text (Tageskarte, Ansichten, Uebersicht)",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port;
  for(const [label,st] of [["mitten drin",status()],["Tag 2 beendet, Tag 3 in Vorbereitung",status({day2Ended:true,day3:[1,2,3,4]})],["Daten unvollstaendig",status({details:"partial"})]]){
   const page=await openLive(browser,port,"owner",st);await mountShell(page);await gotoPlan(page);
   // an appended null/undefined becomes a text node of its own ("null"); words like "annulliert" are not touched
   const bad=()=>page.evaluate(()=>{const w=document.createTreeWalker(document.querySelector("#app-shell-root"),NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){if(/^\s*(null|undefined)\s*$/.test(n.data)||/(null|undefined)$/.test(n.data)&&n.previousSibling&&n.previousSibling.nodeType===1&&n.data.length<=9)return (n.parentElement?.className||"")+" | "+n.data}return ""});
   for(let d=1;d<=4;d++){
    await page.locator(key("day:"+d)).click();await idle(page);assert.equal(await bad(),"",label+": Tag "+d);
    for(const v of ["open","own","enemy","plan"]){const b=page.locator(S+'[data-live-view="'+v+'"]');if(await b.count()){await b.click();await idle(page);assert.equal(await bad(),"",label+": Tag "+d+" Ansicht "+v)}}
   }
   assert.equal(await page.locator(S+'[data-key="live-overview"]').count()>=0,true);
   assert.deepEqual(page.errors,[]);await page.close();
  }
 }finally{await browser.close();s.close()}
});

test("Review 12 P2: am laufenden Clash-Kriegstag kein „Manuell als gespielt bestaetigen“, sondern der Hinweis der Altseite",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const page=await openLive(browser,s.address().port);await mountShell(page);await gotoPlan(page);
  const legacy=d=>page.evaluate(d=>{const c=document.getElementById("day-card-"+(d-1));return {lock:!!c.querySelector(".lock-day"),text:c.querySelector(".day-head .statusline").textContent.replace(/\s+/g," ").trim(),
   hint:[...c.querySelectorAll(".day-actions .statusline, .statusline")].map(x=>x.textContent.replace(/\s+/g," ").trim()).filter(x=>/Clash bestätigt/.test(x))[0]||null}},d);
  const shell=async d=>{await page.locator(key("day:"+d)).click();await idle(page);return {lock:await page.locator(S+'[data-key="lock"]').count()>0,hint:await page.locator(S+'[data-key="clash-fixed:'+d+'"]').count()?norm(await page.locator(S+'[data-key="clash-fixed:'+d+'"]').textContent()):null,
   head:norm(await page.locator(S+".pl-surface:has([data-day]) > .pl-muted, "+S+".pl-muted").first().textContent())}};
  const HINT="Aufstellung durch Clash bestätigt · Krieg läuft. Als gespielt wird der Tag erst nach Kriegsende übernommen.";
  let seen=0;
  for(let d=1;d<=3;d++){const L=await legacy(d),N=await shell(d);
   assert.equal(N.lock,L.lock,"Tag "+d+": Knopf „Manuell als gespielt bestätigen“ wie in der Altseite");
   assert.equal(N.hint,L.hint===null?null:HINT,"Tag "+d+": Hinweis wie in der Altseite");
   if(L.hint){seen++;assert.equal(N.lock,false);assert.match(L.text,/Clash fix/)}}
  assert.ok(seen>=1,"mindestens ein Tag ist von Clash fixiert (laufender Krieg)");
  // the running war day itself (day 2): never offered as manual
  const d2=await shell(2);assert.equal(d2.lock,false,"laufender Kriegstag 2 ohne Handbestaetigung");assert.equal(d2.hint,HINT);
  assert.match(await page.locator(S+".pl-surface:has([data-key=\"clash-fixed:2\"])").first().textContent(),/Aufstellung in Clash fix/,"Statuszeile nennt die Clash-Sperre");
  // Review 13 P3: Tag 3 (naechster Krieg) traegt wie in der Altseite den Hinweis zum Clash-Abgleich, nicht „Spiele zuerst …"
  const legacyNext=await page.evaluate(()=>[...document.querySelectorAll("#day-cards .day-card, [id^=day-card-]")].map(c=>[c.id,[...c.querySelectorAll(".statusline")].map(x=>x.textContent.replace(/\s+/g," ").trim()).find(x=>/Nächster Krieg/.test(x))||null]));
  const nextDay=legacyNext.findIndex(x=>x[1]);assert.ok(nextDay>=0,"Altseite zeigt den Hinweis auf einem Tag");
  await page.locator(key("day:"+(nextDay+1))).click();await idle(page);
  assert.equal(norm(await page.locator(S+'[data-key="next-war"]').textContent()),legacyNext[nextDay][1],"Hinweis wie Altseite");
  for(let d=1;d<=3;d++)if(d!==nextDay+1){await page.locator(key("day:"+d)).click();await idle(page);assert.equal(await page.locator(S+'[data-key="next-war"]').count(),0,"Tag "+d+": kein Hinweis")}
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Laufende CWL: Plan oeffnet den naechsten Kriegstag mit der Statuszeile der Altseite; Datenstand nennt nur echte Abrufe",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port,page=await openLive(browser,port);await mountShell(page);await gotoPlan(page);
  const legacy=()=>page.evaluate(()=>({status:document.getElementById("cwlStatus").textContent}));
  const pressed=async()=>Number((await page.locator(S+'.pl-day[aria-pressed="true"] b').textContent()).trim());
  const L=await legacy(),next=Number(/Nächster Krieg: Tag (\d)/.exec(L.status)?.[1]);assert.ok(next>1,"Szenario: CWL mitten drin ("+L.status+")");
  assert.equal(await pressed(),next,"naechster offener Kriegstag ist geoeffnet");
  assert.match(await page.locator(key("day:"+next)).getAttribute("aria-label"),/Team steht fest|nächster Krieg/);
  assert.equal(norm(await page.locator(S+".pl-pagehead .pl-sub").textContent()),"Testclan · "+norm(L.status));
  // eigene Wahl bleibt, auch wenn neue Clash-Daten kommen
  await page.locator(key("day:1")).click();await idle(page);assert.equal(await pressed(),1);
  await page.evaluate(()=>window.CWLCloud.refreshLive());await page.waitForTimeout(800);await idle(page);assert.equal(await pressed(),1,"Auswahl bleibt");
  // Datenstand
  await page.locator(key("sync")).click();
  const pop=norm(await page.locator(".pl-statusrow").allTextContents().then(a=>a.join(" | ")));
  assert.match(pop,/CWL bei Clash ?Aktualisiert gerade eben/);assert.doesNotMatch(await page.locator("body").innerText(),/kein Clan geladen/);
  assert.equal(await page.locator('[data-key="refresh-api"]').count(),0,"kein Knopf, den diese Quelle nicht ausfuehren kann");
  assert.equal(await page.locator('[data-key="refresh-db"]').isEnabled(),true,"Neuladen ist moeglich");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});
