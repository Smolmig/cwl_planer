"use strict";
// Aktueller Clankrieg (Normalkrieg) auf der Plan-Seite: nativ in der Shell = bestehende Karte (gleiches Modell, gleiche Texte, gleiche Werte).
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
const OWN="#2PQ";
const BADGE="https://api-assets.clashofclans.com/badges/200/own.png";
const atk=(defenderTag,stars,pct,order,extra={})=>({defenderTag,stars,destructionPercentage:pct,order,duration:95,...extra});
const warOf=(state,tweak={})=>({state,teamSize:2,attacksPerMember:2,startTime:"20261220T100000.000Z",endTime:"20261221T100000.000Z",
 clan:{tag:OWN,name:"Testclan <b>x</b>",badgeUrl:BADGE,stars:state==="preparation"?0:5,destructionPercentage:state==="preparation"?0:76.3,
  members:[{tag:"#A1",name:"Alpha",townHallLevel:16,mapPosition:1,attacks:state==="preparation"?[]:[atk("#E1",3,100,1),atk("#E2",2,80,3)]},
   {tag:"#A2",name:"Bravo",townHallLevel:15,mapPosition:2,attacks:[]}]},
 opponent:{tag:"#9OPP",name:"Gegner",badgeUrl:"http://api-assets.clashofclans.com/badges/200/x.png",stars:state==="preparation"?0:4,destructionPercentage:state==="preparation"?0:58.1,
  members:[{tag:"#E1",name:"Eins",townHallLevel:16,mapPosition:1,attacks:state==="preparation"?[]:[atk("#A1",2,90,2)]},{tag:"#E2",name:"Zwei",townHallLevel:15,mapPosition:2,attacks:[]}]},...tweak});
const world=(role="owner")=>({
 session:{user:{id:"u1",email:"u1@example.invalid"}},
 users:[{id:"u1",email:"u1@example.invalid",password:"geheim123"}],
 db:{
  cwl_clans:[{id:"c1",name:"Testclan",clash_tag:OWN,owner_user_id:"u9"}],
  cwl_clan_memberships:[{clan_id:"c1",user_id:"u1",role,display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"},{clan_id:"c1",user_id:"u9",role:"owner",display_name:"Chef",joined_at:"2026-01-01T00:00:00Z"}],
  cwl_cloud_profiles:[{clan_id:"c1",revision:1,profile_json:{id:"p1",name:"Testclan",config:{slots:15,days:7},members:[]}}],
  cwl_group_archives:[],cwl_own_lineup_archives:[],cwl_change_events:[],cwl_plan_review_state:[],cwl_plan_suggestions:[],cwl_clan_presence:[],cwl_clan_invites:[],cwl_access_blocks:[],cwl_stat_wars:[]}
});
async function open(browser,port,w=world()){
 const ctx=await browser.newContext({viewport:{width:390,height:844}});
 const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));page.reqs=new Set();
 page.on("request",r=>{if(/api-assets\.clashofclans\.com/.test(r.url()))page.reqs.add(r.url())});
 await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());
 await fake.install(page,w);
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.CWLCloud?.active===true&&window.CWLLegacy?.getProfile?.()?.members!==undefined,null,{timeout:30000});
 return page;
}
const mountShell=async page=>{await page.addStyleTag({content:css});await page.evaluate(async()=>{
 const m=await import("./shell-app.mjs?v="+(window.CWLLegacy?.version||"1.74.0")),{createLegacySource}=await import("./shell-legacy-source.mjs?v="+(window.CWLLegacy?.version||"1.74.0"));
 const r=document.createElement("div");r.id="app-shell-root";document.body.append(r);
 window.__planner=await m.mountPlanner(r,{source:createLegacySource(window),expose:true})})};
const S='#app-shell-root ';
const idle=page=>page.evaluate(()=>window.__planner.whenIdle());
const strip=x=>String(x||"").replace(/[\s◇🛡️]+/g,"");
const withStatus=async(page,status)=>{await page.evaluate(s=>{window.__STATUS=s;window.__CALLS=0;const t=setInterval(()=>{if(window.__FAKE){window.__FAKE.fn={"coc-cwl-status":()=>{window.__CALLS++;return window.__STATUS}};clearInterval(t)}},2)},status);
 await page.waitForFunction(()=>window.__FAKE?.fn?.["coc-cwl-status"]);await page.evaluate(()=>window.CWLCloud.refreshLive())};
const status=war=>({ok:true,active:false,currentWar:war});
const openWar=async(browser,port,war,w)=>{const page=await open(browser,port,w);await withStatus(page,status(war));
 await page.waitForFunction(()=>!document.getElementById("currentWarCard").hidden,null,{timeout:20000});await page.waitForTimeout(300);return page};
const legacyCard=page=>page.evaluate(()=>({title:document.querySelector("#currentWarCard .section-title h3").textContent,status:document.querySelector("#currentWarCard .statusline").textContent,
 content:document.getElementById("currentWarContent").textContent,
 kpis:[...document.querySelectorAll("#currentWarContent .cw-now-kpi")].map(x=>x.textContent),
 top:document.querySelector("#currentWarContent .cw-now-top")?.textContent||null,
 events:[...document.querySelectorAll("#currentWarContent .cw-now-event-list li")].map(x=>x.textContent),
 teams:[...document.querySelectorAll("#currentWarContent .cw-now-details[data-team=own],#currentWarContent .cw-now-details[data-team=enemy]")].map(x=>x.textContent),
 head:document.querySelector("#currentWarContent .cw-now-head").textContent,
 info:document.querySelector("#currentWarContent .cw-now-info").textContent,
 shield:document.querySelectorAll("#currentWarContent .cw-now-shield").length}));
const shellCard=page=>page.evaluate(()=>{const r=document.querySelector('#app-shell-root [data-key="cw-now"]');return r?{
 title:r.closest(".pl-cw").querySelector(".pl-sechead h2").textContent,status:r.querySelector(".pl-cw-status>span").textContent,fetched:r.querySelector(".pl-cw-fetched")?.textContent||"",
 content:[...r.children].filter(x=>!x.classList.contains("pl-cw-status")).map(x=>x.textContent).join(""),
 kpis:[...r.querySelectorAll(".pl-cw-kpi")].map(x=>x.textContent),
 top:r.querySelector(".pl-cw-top")?.textContent||null,
 events:[...r.querySelectorAll(".pl-cw-events li")].map(x=>x.textContent),
 teams:[...r.querySelectorAll('[data-key="cw-det:own"],[data-key="cw-det:enemy"]')].map(x=>x.textContent),
 head:r.querySelector(".pl-cw-head").textContent,
 info:r.querySelector('[data-key="cw-det:info"]').textContent,
 shield:r.querySelectorAll(".pl-cw-shield").length,
 order:[...r.closest(".pl-page").children].indexOf(r.closest(".pl-cw")),count:r.closest(".pl-page").children.length}:null});

for(const [state,where] of [["inWar","top"],["warEnded","top"],["preparation","bottom"]])test("Aktueller Clankrieg ("+state+"): nativ in der Shell = bestehende Karte (Titel, Stand, Kennzahlen, Top-Angriff, letzte Angriffe, beide Teams); Platz "+where,async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const a=await openWar(browser,s.address().port,warOf(state));const L=await legacyCard(a);
  const b=await openWar(browser,s.address().port,warOf(state));await mountShell(b);await b.evaluate(()=>{location.hash="#/plan"});await b.waitForSelector(S+'[data-key="cw-now"]',{timeout:15000});await idle(b);
  const N=await shellCard(b);
  assert.equal(N.title,L.title);assert.equal(N.status,L.status);assert.match(N.fetched,/^Von Clash abgerufen: \d\d:\d\d$/,"Herkunft und Zeit des Kriegsstands sichtbar");
  assert.equal(strip(N.info),strip(L.info));assert.match(N.info,/Was bedeuten diese Werte\?.*Sterne und Gesamtzerstörung bestimmen den Kriegsstand.*Ein noch fehlender Eintrag beweist keinen verpassten Angriff/);
  assert.equal(strip(N.head),strip(L.head));assert.deepEqual(N.kpis.map(strip),L.kpis.map(strip));
  assert.equal(N.top===null,L.top===null);if(L.top)assert.equal(strip(N.top),strip(L.top));
  assert.deepEqual(N.events.map(strip),L.events.map(strip));assert.deepEqual(N.teams.map(strip),L.teams.map(strip));
  // absolute values (the old card is the same code, so only fixed expectations can reveal a shared mistake)
  assert.equal(N.title,{inWar:"Clankrieg live",warEnded:"Letzter Clankrieg",preparation:"Nächster Clankrieg"}[state]);
  assert.match(N.status,state==="preparation"?/^Vorbereitung · Start 20\.12\./:/^(Kampftag läuft|Krieg beendet) · Ende 21\.12\./);
  if(state==="preparation"){
   assert.equal(strip(N.head),strip("Testclan <b>x</b>–:–★ SterneGegner"),"Vorbereitung: kein Stand, kein Wert");
   assert.deepEqual(N.kpis.map(strip),["UnsereAngriffe–Vorbereitung","GegnerischeAngriffe–","UnsereZerstörung–","ZerstörungGegner–"]);
   assert.equal(N.top,null,"keine Hervorhebungen vor dem Kampf");assert.deepEqual(N.events,[]);
  }else{
   assert.equal(strip(N.head),strip("Testclan <b>x</b>5:4★ SterneGegner"));
   assert.deepEqual(N.kpis.map(strip),["UnsereAngriffe2/4Angriffe","GegnerischeAngriffe1/4Angriffe","UnsereZerstörung76,3%","ZerstörungGegner58,1%","3-Sterne-Angriffe1ausdokumentiertenAngriffen".replace("ausdokumentiertenAngriffen","aus2dokumentiertenAngriffen"),"ØZerstörungproAngriff90%"]);
   assert.match(N.top,/Top-Angriff★★★ · Alpha → Eins · 100 % · 1:35 Min\./);
   assert.equal(N.events.length,3);assert.match(N.events[0],/^Wir · #3 .*Alpha → Zwei · 80 %/);assert.match(N.events[1],/^Gegner · #2 /);
   assert.match(N.teams[0],/Unser Team · 2\/4 Angriffe#1 · Alpha RH 162\/2 Angriffe1\. Angriff · ★★★ · 100 % gegen Eins2\. Angriff · ★★☆ · 80 % gegen Zwei#2 · Bravo RH 150\/2 AngriffeNoch kein Angriff erfasst/);
  }
  assert.equal(await b.locator(S+"[data-key=cw-now] script").count(),0,"Namen werden nie als HTML gelesen");
  // Platz: wie auf der bestehenden Seite oben (vor Uebersicht und Tageskarten) waehrend eines Krieges, sonst am Ende der Seite
  if(where==="top")assert.equal(N.order,1,"direkt nach dem Seitenkopf");else assert.equal(N.order,N.count-1,"am Seitenende");
  const lp=await a.evaluate(()=>({top:document.getElementById("currentWarCard").nextElementSibling?.id==="planOverview"}));assert.equal(lp.top,where==="top");
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Aktueller Clankrieg: Teams bleiben bei der Auto-Aktualisierung offen, Stand und Werte folgen, Aktualisieren ruft dieselbe Pruefung auf, Beobachter sehen die Karte",async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const b=await openWar(browser,s.address().port,warOf("inWar"),world("viewer"));await mountShell(b);await b.evaluate(()=>{location.hash="#/plan"});await b.waitForSelector(S+'[data-key="cw-now"]',{timeout:15000});await idle(b);
  assert.equal(await b.locator(S+'[data-key="cw-det:own"]').getAttribute("open"),null,"Teams sind zuerst zu");
  await b.locator(S+'[data-key="cw-det:own"] > summary').click();await idle(b);
  assert.notEqual(await b.locator(S+'[data-key="cw-det:own"]').getAttribute("open"),null);
  // new data from Clash: the score changes, the opened team stays open
  const next=warOf("inWar");next.clan.stars=7;next.clan.members[1].attacks=[atk("#E2",3,100,4)];
  await b.evaluate(w=>{window.__STATUS={ok:true,active:false,currentWar:w}},next);await b.evaluate(()=>window.CWLCloud.refreshLive());await b.waitForTimeout(500);await idle(b);
  const c=await shellCard(b);assert.match(c.head,/7\s*:\s*4/);assert.match(c.kpis[0],/3\/4 Angriffe/);
  assert.notEqual(await b.locator(S+'[data-key="cw-det:own"]').getAttribute("open"),null,"offenes Team bleibt offen");
  assert.equal(await b.locator(S+'[data-key="cw-det:enemy"]').getAttribute("open"),null);
  // refresh button = the same check as the old button
  const before=await b.evaluate(()=>window.__CALLS);await b.locator(S+'[data-key="cw-refresh"]').click();await b.waitForTimeout(600);
  assert.ok(await b.evaluate(()=>window.__CALLS)>before,"Aktualisieren fragt Clash erneut ab");
  // a war that ended and a new one: the open state belongs to the war
  const other=warOf("inWar",{startTime:"20261222T100000.000Z",endTime:"20261223T100000.000Z"});
  await b.evaluate(w=>{window.__STATUS={ok:true,active:false,currentWar:w}},other);await b.evaluate(()=>window.CWLCloud.refreshLive());await b.waitForTimeout(500);await idle(b);
  assert.equal(await b.locator(S+'[data-key="cw-det:own"]').getAttribute("open"),null,"neuer Krieg beginnt wieder zugeklappt");
  // no war any more: the card disappears
  await b.evaluate(()=>{window.__STATUS={ok:true,active:false,currentWar:null}});await b.evaluate(()=>window.CWLCloud.refreshLive());await b.waitForTimeout(500);await idle(b);
  assert.equal(await b.locator(S+'[data-key="cw-now"]').count(),0);
  assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Aktueller Clankrieg: Wappen nur von api-assets (https), unbekannte Werte bleiben '–', ohne Clan-Tag keine Karte",async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const war=warOf("inWar");war.clan.destructionPercentage=null;war.opponent.stars=undefined;war.clan.members[0].attacks.push({defenderTag:"#E2",order:5});delete war.clan.members[1].mapPosition;
  const b=await openWar(browser,s.address().port,war);await mountShell(b);await b.evaluate(()=>{location.hash="#/plan"});await b.waitForSelector(S+'[data-key="cw-now"]',{timeout:15000});await idle(b);
  for(let i=0;i<40&&!b.reqs.size;i++)await b.waitForTimeout(100);
  assert.deepEqual([...b.reqs],[BADGE],"nur das https-Wappen von api-assets wird geladen");
  const c=await shellCard(b);assert.match(c.kpis[2],/Unsere Zerstörung–/,"unbekannte Zerstörung ist nie 0 %");assert.match(c.head,/5\s*:\s*–/,"unbekannte Sterne sind nie 0");
  assert.match(c.teams[0],/3 Angriffe|Ergebnis noch offen/,"Angriff ohne Ergebnis bleibt offen");
  assert.match(c.teams[0],/3\. Angriff · Ergebnis noch offen gegen Zwei/);
  assert.match(c.teams[0],/#1 · Alpha/);assert.doesNotMatch(c.teams[0],/#0|#undefined|#null/,"unbekannte Kartenposition wird nicht angezeigt");assert.match(c.teams[0],/Bravo RH/);
  assert.deepEqual(await b.evaluate(()=>{const h=window.CWLCloud.currentWar.model().head;return [h.clan.badgeUrl,h.opponent.badgeUrl]}),[BADGE,null],"das gemeinsame Modell laesst nur geprueft-https-Wappen zu (auch fuer die bestehende Karte)");
  assert.deepEqual(b.errors,[]);
  const nt=world();nt.db.cwl_clans[0].clash_tag=null;
  const c2=await open(browser,s.address().port,nt);await withStatus(c2,status(warOf("inWar")));await c2.waitForTimeout(600);
  assert.equal(await c2.evaluate(()=>document.getElementById("currentWarCard").hidden),true);
  await mountShell(c2);await c2.evaluate(()=>{location.hash="#/plan"});await c2.waitForSelector(S+".pl-page",{timeout:15000});await idle(c2);
  assert.equal(await c2.locator(S+'[data-key="cw-now"]').count(),0,"ohne Clan-Tag keine Karte, wie auf der bestehenden Seite");
 }finally{await browser.close();s.close()}
});

test("Aktueller Clankrieg: Normalisierung der Shell nimmt nur https-Wappen und keine unbekannten Zustaende an",async()=>{
 const {currentWarFromLegacy}=await import(require("node:url").pathToFileURL(path.join(root,"shell-legacy-source.mjs")).href);
 const base=side=>({head:{clan:side,opponent:side,clanStars:"1",opponentStars:"2",scoreLabel:""},kpis:[],teams:[],info:{}});
 const m=currentWarFromLegacy({state:"inWar",...base({name:"A",badgeUrl:"http://api-assets.clashofclans.com/badges/200/x.png"})});
 assert.equal(m.head.clan.badgeUrl,null);assert.equal(currentWarFromLegacy({state:"inWar",...base({name:"A",badgeUrl:BADGE})}).head.clan.badgeUrl,BADGE);
 assert.equal(currentWarFromLegacy({state:"unbekannt",...base({})}),null);assert.equal(currentWarFromLegacy(null),null);
});

// Bilder fuer die Abnahme (nur mit CWL_SHOT=<Pfadpraefix>): laufender Clankrieg (oben) und Vorbereitung (unten), dunkel/hell, 390/1440/2560 px
test("Bilder: aktueller Clankrieg im Rahmen der Shell",{timeout:420000,skip:!process.env.CWL_SHOT},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port;
  for(const state of ["inWar","preparation"]){
   const war=warOf(state);war.clan.badgeUrl=null;
   const page=await openWar(browser,port,war);await mountShell(page);await page.addStyleTag({content:"body>.app,body>nav.bottomnav{display:none!important}"});
   await page.evaluate(()=>{location.hash="#/plan"});await page.waitForSelector(S+'[data-key="cw-now"]',{timeout:15000});await idle(page);
   if(state==="inWar"){await page.locator(S+'[data-key="cw-det:own"] > summary').click();await idle(page)}
   for(const [w,h] of [[390,844],[1440,900],[2560,1200]])for(const th of ["dark","light"]){await page.setViewportSize({width:w,height:h});await page.evaluate(t=>{document.documentElement.dataset.theme=t},th);await page.waitForTimeout(250);
    await page.locator(S+".pl-cw").scrollIntoViewIfNeeded();await page.screenshot({path:process.env.CWL_SHOT+"-"+state+"-"+w+"-"+th+".png",fullPage:w===390})}
  }
 }finally{await browser.close();s.close()}
});
