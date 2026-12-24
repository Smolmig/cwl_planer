"use strict";
// Rueckblick der letzten CWL und CWL-Pause auf der Plan-Seite: nativ in der Shell = bestehende Seite (gleiches Modell, gleiche Texte und Tabs).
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
const SEASON=new Date().toISOString().slice(0,7);
const OWN="#2PQ",OPP=["#2PR","#2PU","#2PV"];
const ROSTER=[["p1","Alpha","#8PP"],["p2","Bravo","#8PQ"],["p3","Charlie","#8PR"],["p4","Delta","#8PU"]];
const stars=n=>({stars:n,destructionPercentage:n*33});
const member=(tag,name,atk)=>({tag,name,townHallLevel:16,attacks:atk.map(a=>({attackerTag:tag,defenderTag:"#2PR",destructionPercentage:a.stars*33,order:1,...a}))});
const round=(day,state,own,opp,ownMembers=[])=>({day,available:true,state,warTag:"#PQY"+"028"[day-1],teamSize:15,
 clan:{tag:OWN,name:"Testclan",...(state==="preparation"?{}:stars(own)),stars:state==="preparation"?undefined:own*3+10,members:ownMembers},
 opponent:{tag:OPP[(day-1)%3],name:"Gegner "+day,stars:state==="preparation"?undefined:opp*3,destructionPercentage:state==="preparation"?undefined:opp*30,members:[]}});
const cwlLive=()=>({season:SEASON,clanTag:OWN,warCount:7,rounds:[
 {...round(1,"warEnded",3,2,[member("#8PP","Alpha",[{stars:3}]),member("#8PQ","Bravo",[{stars:2}]),member("#8PR","Charlie",[])])},
 {...round(2,"warEnded",2,3,[member("#8PP","Alpha",[{stars:3}]),member("#8PU","Delta",[{stars:1}])])},
 {...round(3,"preparation",0,0)}]});
const groupJson=season=>({season,clanTag:OWN,clans:[OWN,...OPP].map((tag,i)=>({tag,name:i?"Gegner "+i:"Testclan",badgeUrl:["https://api-assets.clashofclans.com/badges/200/own.png","http://api-assets.clashofclans.com/badges/200/x.png","https://evil.example.invalid/badges/y.png",null][i]})),
 rounds:[1,2,3].map(day=>({day,matches:[
  {available:true,state:day<3?"warEnded":"preparation",teamSize:15,warTag:"#G"+day+"A",clan:{tag:OWN,name:"Testclan",badgeUrl:"https://api-assets.clashofclans.com/badges/200/own.png",stars:40+day,destructionPercentage:80},opponent:{tag:OPP[day-1],name:"Gegner "+day,badgeUrl:day===1?"http://api-assets.clashofclans.com/badges/200/x.png":day===2?"https://evil.example.invalid/badges/y.png":null,stars:35+day,destructionPercentage:70}},
  {available:day<3,state:"warEnded",teamSize:15,warTag:"#G"+day+"B",clan:{tag:OPP[(day)%3],name:"x",stars:30,destructionPercentage:60},opponent:{tag:OPP[(day+1)%3],name:"y",stars:31,destructionPercentage:61}}]}))});
const plan=(id,label,sourceSeason,created)=>({id,label,createdAt:created,slots:15,days:7,playedCount:2,complete:false,sourceSeason,
 players:ROSTER.map(([pid,name,playerTag])=>({id:pid,name,playerTag,participating:true,fixed:false,targetDays:null})),
 lineups:[{day:1,lineup:["p1","p2","p3"],snapshots:{}},{day:2,lineup:["p1","p4"],snapshots:{}}],counts:{p1:2,p2:1,p3:1,p4:1},deploymentSnapshot:null,cwlLive:null});
const world=(role="owner")=>({
 session:{user:{id:"u1",email:"u1@example.invalid"}},
 users:[{id:"u1",email:"u1@example.invalid",password:"geheim123"}],
 db:{
  cwl_clans:[{id:"c1",name:"Testclan",clash_tag:OWN,owner_user_id:"u9"}],
  cwl_clan_memberships:[{clan_id:"c1",user_id:"u1",role,display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"},{clan_id:"c1",user_id:"u9",role:"owner",display_name:"Chef",joined_at:"2026-01-01T00:00:00Z"}],
  cwl_cloud_profiles:[{clan_id:"c1",revision:1,profile_json:{id:"p1",name:"Testclan",config:{slots:15,days:7},members:[],cwlLive:cwlLive(),
   archives:[plan("a1","November 2026",SEASON,2000),plan("a2","Oktober 2026","2026-10",1000)]}}],
  cwl_group_archives:[{clan_id:"c1",season:SEASON,group_json:groupJson(SEASON),updated_at:"2026-11-20T10:00:00Z"},{clan_id:"c1",season:"2026-09",group_json:groupJson("2026-09"),updated_at:"2026-09-30T10:00:00Z"}],
  cwl_own_lineup_archives:[],cwl_change_events:[],cwl_plan_review_state:[],cwl_plan_suggestions:[],cwl_clan_presence:[],cwl_clan_invites:[],cwl_access_blocks:[]}
});
async function open(browser,port,w=world()){
 const ctx=await browser.newContext({viewport:{width:390,height:844}});
 const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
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
const norm=t=>String(t||"").replace(/\s+/g," ").trim();
const go=async(page,hash,sel)=>{await page.evaluate(h=>{location.hash=h},hash);await page.waitForSelector("#app-shell-root "+sel,{timeout:15000});await page.evaluate(()=>window.__planner.whenIdle())};



const S='#app-shell-root ';
const key=k=>S+'[data-key="'+k+'"]';
const idle=page=>page.evaluate(()=>window.__planner.whenIdle());
const withStatus=async(page,status)=>{await page.evaluate(s=>{window.__STATUS=s;const t=setInterval(()=>{if(window.__FAKE){window.__FAKE.fn={"coc-cwl-status":()=>window.__STATUS};clearInterval(t)}},2)},status);
 await page.waitForFunction(()=>window.__FAKE?.fn?.["coc-cwl-status"]);await page.evaluate(()=>window.CWLCloud.refreshLive())};
const NO_CWL={ok:true,active:false};
const strip=x=>String(x||"").replace(/[\s◇]+/g,""); // placeholders of badges that could not load (offline test) are not text
const openMode=async(browser,port,mode,w,status=NO_CWL)=>{const page=await open(browser,port,w);await withStatus(page,status);
 await page.waitForFunction(m=>window.CWLCloud.getCwlLifecycle?.().mode===m,mode,{timeout:20000});await page.waitForTimeout(400);return page};
const legacyRecap=async(page)=>{const tabs=await page.evaluate(()=>[...document.querySelectorAll("#planCwlPostseasonContent [data-postseason-tab]")].map(x=>x.dataset.postseasonTab+"="+x.textContent.trim()));
 const out={summary:await page.evaluate(()=>document.getElementById("planCwlPostseasonSummary").textContent),tabs,views:{},visible:await page.evaluate(()=>!document.getElementById("planCwlPostseason").hidden)};
 out.head=await page.evaluate(()=>document.querySelector("#planCwlPostseasonContent .plan-postseason-heading")?.textContent||"");
 out.hint=await page.evaluate(()=>[...document.querySelectorAll("#planCwlPostseasonContent .plan-postseason-hint")].map(x=>x.textContent));
 for(const t of ["rounds","group","players"]){await page.evaluate(t=>document.querySelector('#planCwlPostseasonContent [data-postseason-tab="'+t+'"]').click(),t);
  out.views[t]=await page.evaluate(()=>document.querySelector("#planCwlPostseasonContent .plan-postseason-panel").textContent)}
 return out};

for(const variant of ["mit Gruppentabelle","ohne Gruppentabelle (nur eigene Kriegstage und Gegner)"])test("Rueckblick der letzten CWL "+variant+": nativ in der Shell = bestehende Plan-Seite (Kopf, Tabs, Tabellen, Hinweise), kein Altmarkup",{timeout:300000},async()=>{
 const mk=()=>{const w=world();if(variant.startsWith("ohne"))w.db.cwl_group_archives=[];return w};
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const a=await openMode(browser,s.address().port,"postseason",mk());const legacy=await legacyRecap(a);
  assert.deepEqual(legacy.tabs,["rounds=Kriegstage","group=Tabelle","players=Spieler"]);assert.equal(legacy.visible,true);
  assert.match(legacy.head,/LETZTE CWL/);assert.match(legacy.views.rounds,variant.startsWith("ohne")?/Kriegstag 1/:/Runde 1/);assert.match(legacy.views.players,/Alpha/);
  const b=await openMode(browser,s.address().port,"postseason",mk());await mountShell(b);await go(b,"#/plan",'[data-key="cwl-recap"]');
  const st=await b.evaluate(()=>({head:document.querySelector('#app-shell-root [data-key="cwl-recap"] .pl-season-heading').textContent,
   tabs:[...document.querySelectorAll('#app-shell-root [data-key^="recap-tab:"]')].map(x=>x.dataset.key.slice(10)+"="+x.textContent.trim()),
   hint:[...document.querySelectorAll('#app-shell-root [data-key="cwl-recap"] > .pl-hint')].map(x=>x.textContent),
   days:document.querySelectorAll('#app-shell-root [data-key^="day:"]').length,manage:!!document.querySelector('#app-shell-root [data-key="plan-manage"]'),
   legacy:document.querySelectorAll('#app-shell-root .plan-postseason-results, #app-shell-root .season-rounds, #app-shell-root .pl-lp').length}));
  assert.equal(strip(st.head),strip(legacy.head));assert.deepEqual(st.tabs,legacy.tabs);assert.equal(await b.locator(S+'[data-key^="recap-tab:"][aria-selected="true"]').getAttribute("data-key"),"recap-tab:rounds","Starttab Kriegstage wie die Altseite");assert.deepEqual(st.hint.map(norm),legacy.hint.map(norm));
  assert.equal(st.manage,false,"Uebersicht mit Plan-Schaltflaechen ist wie auf der bestehenden Seite ausgeblendet");assert.equal(st.days,0,"Tageskarten und Tagesleiste sind nach der CWL ausgeblendet wie auf der bestehenden Seite");assert.equal(st.legacy,0,"kein Altmarkup");
  for(const t of ["rounds","group","players"]){await b.locator('#app-shell-root [data-key="recap-tab:'+t+'"]').click();await idle(b);
   assert.equal(await b.locator('#app-shell-root [data-key="recap-tab:'+t+'"]').getAttribute("aria-selected"),"true");
   assert.equal(strip(await b.locator('#app-shell-root [data-postseason-panel]').textContent()),strip(legacy.views[t]),"Inhalt "+t)}
  // the chosen tab survives a refresh of the live data
  await b.locator('#app-shell-root [data-key="recap-tab:group"]').click();await b.evaluate(()=>window.CWLCloud.refreshLive());await b.waitForTimeout(500);await idle(b);
  assert.equal(await b.locator('#app-shell-root [data-key="recap-tab:group"]').getAttribute("aria-selected"),"true","Auto-Aktualisierung setzt den Tab nicht zurueck");
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

test("CWL-Pause: dieselbe Mitteilung wie auf der bestehenden Plan-Seite, ohne Tageskarten",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const w=()=>{const x=world();x.db.cwl_cloud_profiles[0].profile_json.cwlLive=null;return x};
  const a=await openMode(browser,s.address().port,"idle",w());
  await a.waitForFunction(()=>document.getElementById("view-plan").classList.contains("plan-between-cwl-mode"),null,{timeout:15000});
  const legacy=await a.evaluate(()=>({text:document.getElementById("planCwlPostseasonContent").textContent,visible:!document.getElementById("planCwlPostseason").hidden,summary:document.getElementById("planCwlPostseasonSummary").hidden}));
  assert.match(legacy.text,/Gerade keine CWL/);assert.match(legacy.text,/Der nächste CWL-Plan startet automatisch/);assert.equal(legacy.visible,true);
  const b=await openMode(browser,s.address().port,"idle",w());await b.waitForFunction(()=>document.getElementById("view-plan").classList.contains("plan-between-cwl-mode"),null,{timeout:15000});
  await mountShell(b);await go(b,"#/plan",'[data-key="cwl-pause"]');
  const n=await b.evaluate(()=>({text:document.querySelector('#app-shell-root [data-key="cwl-pause"]').textContent,days:document.querySelectorAll('#app-shell-root [data-key^="day:"]').length,recap:document.querySelectorAll('#app-shell-root [data-key="cwl-recap"]').length}));
  assert.equal(strip(n.text),strip(legacy.text));assert.equal(n.days,0);assert.equal(n.recap,0);
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Rueckblick bei laufendem Clankrieg: eingeklappt, Auswahl bleibt; neue CWL-Erkennung zeigt den Hinweis",{timeout:300000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const war={...NO_CWL,currentWar:{state:"inWar"}};
  const a=await openMode(browser,s.address().port,"postseason",world(),war);
  const legacy=await a.evaluate(()=>({open:document.getElementById("planCwlPostseason").open,summary:document.getElementById("planCwlPostseasonSummary").textContent,summaryHidden:document.getElementById("planCwlPostseasonSummary").hidden}));
  assert.equal(legacy.open,false);assert.equal(legacy.summaryHidden,false);assert.match(legacy.summary,/^Letzte CWL · /);
  const b=await openMode(browser,s.address().port,"postseason",world(),war);await mountShell(b);await go(b,"#/plan",'[data-key="cwl-recap-disclosure"]');
  const n=await b.evaluate(()=>({open:document.querySelector('#app-shell-root [data-key="cwl-recap-disclosure"]').open,summary:document.querySelector('#app-shell-root [data-key="cwl-recap-disclosure"] > summary').textContent}));
  assert.equal(n.open,false,"eingeklappt wie die bestehende Seite");assert.equal(norm(n.summary),norm(legacy.summary));
  await b.locator('#app-shell-root [data-key="cwl-recap-disclosure"] > summary').click();await idle(b);
  assert.equal(await b.evaluate(()=>document.querySelector('#app-shell-root [data-key="cwl-recap-disclosure"]').open),true);
  await b.evaluate(()=>window.CWLCloud.refreshLive());await b.waitForTimeout(500);await idle(b);
  assert.equal(await b.evaluate(()=>document.querySelector('#app-shell-root [data-key="cwl-recap-disclosure"]').open),true,"manuelles Oeffnen ueberlebt die Auto-Aktualisierung");
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

const legacyOwn=(page,sel)=>page.evaluate(sel=>document.querySelectorAll(sel+" .season-own-clan, "+sel+" .season-own-match").length,sel);
test("Saison und Rueckblick: eigene Zeilen hervorgehoben, Bonussterne, Wappen nur https (auch bei fremdem Modell)",{timeout:360000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port;
  // legacy values with a group table (own clan highlighted) in the season page
  const a=await openMode(browser,port,"postseason",world());
  const L={};for(const t of ["group","rounds"]){L[t]=await a.evaluate(t=>{window.CWLSeasonView.setTab(t);return{own:document.querySelectorAll("#cwlSeasonContent .season-own-clan, #cwlSeasonContent .season-own-match").length,bonus:[...document.querySelectorAll("#cwlSeasonContent small")].filter(x=>/Bonus/.test(x.textContent)).length}},t)}
  assert.ok(L.group.own>=1&&L.rounds.own>=1,"Fixture hat eigene Zeilen");
  // the model only passes official https badges (absolute expectation, the old page draws from the same model)
  const badges=await a.evaluate(()=>window.CWLCloud.season.model().views.rounds.rounds.flatMap(r=>(r.matches||[]).filter(m=>m.available).flatMap(m=>[m.clan.badge,m.opponent.badge])));
  assert.ok(badges.includes("https://api-assets.clashofclans.com/badges/200/own.png"),"offizielles Wappen bleibt: "+JSON.stringify(badges));
  assert.ok(badges.every(u=>u===""||/^https:\/\/api-assets\.clashofclans\.com\/badges\//.test(u)),"keine fremden oder unverschluesselten Adressen: "+badges);
  assert.ok(badges.includes(""),"unsichere Adressen werden zu leerem Wappen");
  const b=await openMode(browser,port,"postseason",world());await mountShell(b);
  await go(b,"#/plan/saison",'[data-key="season-caption"]');
  for(const t of ["group","rounds"]){await b.locator(key("season-tab:"+t)).click();await idle(b);
   assert.equal(await b.locator(S+"[data-key=season-content] .pl-season-own").count(),L[t].own,"eigene Zeilen "+t);
   assert.equal(await b.locator(S+"[data-key=season-content] small").filter({hasText:"Bonus"}).count(),L[t].bonus,"Bonussterne "+t)}
  const requested=[];b.on("request",r=>requested.push(r.url()));
  // foreign model: only https badges are loaded, everything else is a placeholder
  await b.locator(key("season-tab:group")).click();await idle(b);
  await b.evaluate(()=>{const st=window.__planner.store.get().season,v=st.views.group,rows=v.rows.map((r,i)=>({...r,badge:i===0?"https://example.invalid/b.png":i===1?"javascript:alert(1)":"http://example.invalid/c.png"}));
   window.__planner.store.set({season:{...st,views:{...st.views,group:{...v,rows}}}})});await idle(b);
  for(let i=0;i<50&&!requested.includes("https://example.invalid/b.png");i++)await b.waitForTimeout(100);await b.waitForTimeout(300);
  assert.deepEqual([...new Set(requested.filter(u=>/example\.invalid/.test(u)))],["https://example.invalid/b.png"],"nur die https-Adresse wird geladen");
  assert.ok(await b.locator(S+"[data-key=season-content] .pl-season-badge-ph").count()>=1,"Platzhalter fuer unsichere Adressen");
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Saison: ohne gespeicherte CWL dieselbe Mitteilung wie die Altseite; neue CWL erkannt: Hinweis im Rueckblick wie die Altseite",{timeout:360000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port;
  const empty=()=>{const w=world();w.db.cwl_cloud_profiles[0].profile_json.cwlLive=null;return w};
  const a=await open(browser,port,empty());await a.evaluate(()=>window.CWLSeasonView.render());
  const l=await a.evaluate(()=>[document.getElementById("cwlSeasonCaption").textContent,document.getElementById("cwlSeasonContent").textContent,document.getElementById("cwlSeasonRefresh").hidden,document.getElementById("planCwlSeasonEntry").hidden]);
  assert.match(l[1],/Noch keine CWL verfügbar/);assert.equal(l[2],false);assert.equal(l[3],true);
  const b=await open(browser,port,empty());await mountShell(b);await go(b,"#/plan/saison",'[data-key="season-caption"]');
  const n=await b.evaluate(()=>{const q=k=>document.querySelector('#app-shell-root [data-key="'+k+'"]');return[q("season-caption").textContent,q("season-message").textContent,!q("season-refresh"),!!q("season-tab:rounds")]});
  assert.equal(norm(n[0]),norm(l[0]));assert.equal(norm(n[1]),norm(l[1]));assert.equal(n[2],l[2]);assert.equal(n[3],false,"keine Tabs ohne Daten");
  await go(b,"#/plan",'.pl-page');assert.equal(await b.locator(S+'[data-key="plan-season"]').count(),0,"kein Einstieg ohne Saison (Altseite: versteckt)");
  // transition (a newer league is reported while the old season is not archived yet): the hint of the model is shown above the recap
  const c=await openMode(browser,port,"postseason",world());await mountShell(c);await go(c,"#/plan",'[data-key="cwl-recap"]');
  assert.equal(await c.locator(key("recap-transition")).count(),0,"ohne Uebergang kein Hinweis");
  const HINT="Eine neue CWL wurde erkannt. Der vorherige Saisonstand bleibt erhalten, bis der neue Plan sicher übernommen ist.";
  assert.ok((await c.evaluate(()=>window.CWLCloud.live.model().recap.kind))==="postseason");
  await c.evaluate(h=>{const st=window.__planner.store.get().live;window.__planner.store.set({live:{...st,recap:{...st.recap,transition:h}}})},HINT);await idle(c);
  assert.equal(norm(await c.locator(key("recap-transition")).textContent()),HINT);
  const d=c;
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);assert.deepEqual(c.errors,[]);assert.deepEqual(d.errors,[]);
 }finally{await browser.close();s.close()}
});

// Bilder fuer die Abnahme (nur mit CWL_SHOT=<Pfadpraefix>): Rueckblick, CWL-Pause und Saison, dunkel/hell, 390/1440/2560 px
test("Bilder: Rueckblick, CWL-Pause und Saison im Rahmen der Shell",{timeout:420000,skip:!process.env.CWL_SHOT},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port;
  const shotOf=page=>async name=>{for(const [w,h] of [[390,844],[1440,900],[2560,1200]])for(const th of ["dark","light"]){await page.setViewportSize({width:w,height:h});await page.evaluate(t=>{document.documentElement.dataset.theme=t},th);await page.waitForTimeout(250);await page.screenshot({path:process.env.CWL_SHOT+"-"+name+"-"+w+"-"+th+".png",fullPage:w===390})}};
  const page=await openMode(browser,port,"postseason",world());await mountShell(page);
  await page.addStyleTag({content:"body>.app,body>nav.bottomnav{display:none!important}"});
  const shot=shotOf(page);
  await go(page,"#/plan",'[data-key="cwl-recap"]');await shot("rueckblick");
  await page.locator(key("recap-tab:group")).click();await idle(page);await shot("rueckblick-tabelle");
  await page.locator(key("recap-tab:players")).click();await idle(page);await shot("rueckblick-spieler");
  await go(page,"#/plan/saison",'[data-key="season-caption"]');await shot("saison-runden");
  await page.locator(key("season-tab:group")).click();await idle(page);await shot("saison-gruppe");
  const w2=()=>{const x=world();x.db.cwl_cloud_profiles[0].profile_json.cwlLive=null;return x};
  const p2=await openMode(browser,port,"idle",w2());await p2.waitForFunction(()=>document.getElementById("view-plan").classList.contains("plan-between-cwl-mode"),null,{timeout:15000});
  await mountShell(p2);await p2.addStyleTag({content:"body>.app,body>nav.bottomnav{display:none!important}"});await go(p2,"#/plan",'[data-key="cwl-pause"]');await shotOf(p2)("cwl-pause");
 }finally{await browser.close();s.close()}
});
