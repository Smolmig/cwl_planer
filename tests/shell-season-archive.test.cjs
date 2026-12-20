"use strict";
// CWL-Saison and CWL-Archiv in the shell vs. the existing pages: same view functions, same data (stored profile + group archive of the fake backend).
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
const OWN="#2PQ",OPP=["#2PR","#2PU","#2PV"];
const ROSTER=[["p1","Alpha","#8PP"],["p2","Bravo","#8PQ"],["p3","Charlie","#8PR"],["p4","Delta","#8PU"]];
const stars=n=>({stars:n,destructionPercentage:n*33});
const member=(tag,name,atk)=>({tag,name,townHallLevel:16,attacks:atk});
const round=(day,state,own,opp,ownMembers=[])=>({day,available:true,state,warTag:"#WAR"+day,teamSize:15,
 clan:{tag:OWN,name:"Testclan",...(state==="preparation"?{}:stars(own)),stars:state==="preparation"?undefined:own*3+10,members:ownMembers},
 opponent:{tag:OPP[(day-1)%3],name:"Gegner "+day,stars:state==="preparation"?undefined:opp*3,destructionPercentage:state==="preparation"?undefined:opp*30,members:[]}});
const cwlLive=()=>({season:"2026-11",clanTag:OWN,warCount:7,rounds:[
 {...round(1,"warEnded",3,2,[member("#8PP","Alpha",[{stars:3}]),member("#8PQ","Bravo",[{stars:2}]),member("#8PR","Charlie",[])])},
 {...round(2,"warEnded",2,3,[member("#8PP","Alpha",[{stars:3}]),member("#8PU","Delta",[{stars:1}])])},
 {...round(3,"preparation",0,0)}]});
const groupJson=season=>({season,clanTag:OWN,clans:[OWN,...OPP].map((tag,i)=>({tag,name:i?"Gegner "+i:"Testclan"})),
 rounds:[1,2,3].map(day=>({day,matches:[
  {available:true,state:day<3?"warEnded":"preparation",teamSize:15,warTag:"#G"+day+"A",clan:{tag:OWN,name:"Testclan",stars:40+day,destructionPercentage:80},opponent:{tag:OPP[day-1],name:"Gegner "+day,stars:35+day,destructionPercentage:70}},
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
   archives:[plan("a1","November 2026","2026-11",2000),plan("a2","Oktober 2026","2026-10",1000)]}}],
  cwl_group_archives:[{clan_id:"c1",season:"2026-11",group_json:groupJson("2026-11"),updated_at:"2026-11-20T10:00:00Z"},{clan_id:"c1",season:"2026-09",group_json:groupJson("2026-09"),updated_at:"2026-09-30T10:00:00Z"}],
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


const TABS=["group","rounds","players"];
const legacySeason=async(page,tab)=>page.evaluate(t=>{window.CWLSeasonView.setTab(t);return{caption:document.getElementById("cwlSeasonCaption").textContent,content:document.getElementById("cwlSeasonContent").textContent,refresh:!document.getElementById("cwlSeasonRefresh").hidden}},tab);
const strip=x=>String(x||"").replace(/\s+/g,"");
const shellSeason=async(page,tab)=>{await page.locator('#app-shell-root [data-key="season-tab:'+tab+'"]').click();await page.evaluate(()=>window.__planner.whenIdle());return page.evaluate(()=>{const q=k=>document.querySelector('#app-shell-root [data-key="'+k+'"]');return{caption:q("season-caption").textContent,content:q("season-content").textContent,refresh:!!q("season-refresh"),tabs:[...document.querySelectorAll('#app-shell-root [data-key^="season-tab:"]')].map(x=>x.dataset.key.slice(11)+"="+x.textContent.trim()),selected:document.querySelector('#app-shell-root [data-key^="season-tab:"][aria-selected="true"]')?.dataset.key.slice(11)}})};
const ARCHIVE_TABS=["deployments","rounds","group","players"];
const legacyArchive=page=>page.evaluate(async()=>{await window.CWLGroupArchive.open(true);const host=document.getElementById("cwlGroupArchiveContent");(h=>{for(const key of [...h.querySelectorAll("details.season-archive-item")].map(d=>d.dataset.archiveKey)){const box=()=>[...h.querySelectorAll("details.season-archive-item")].find(d=>d.dataset.archiveKey===key);box().open=true;box().querySelector('[data-unified-archive-tab="deployments"]')?.click();box().open=true}return h})(host);return[...host.querySelectorAll("details.season-archive-item")].map(d=>({key:d.dataset.archiveKey,head:d.querySelector("summary").textContent,body:d.querySelector(".season-archive-body").textContent,del:!!d.querySelector("[data-unified-delete-id]")}))});
const readArchive=(page,sel)=>page.evaluate(sel=>[...(h=>{for(const key of [...h.querySelectorAll("details.season-archive-item")].map(d=>d.dataset.archiveKey)){const box=()=>[...h.querySelectorAll("details.season-archive-item")].find(d=>d.dataset.archiveKey===key);box().open=true;box().querySelector('[data-unified-archive-tab="deployments"]')?.click();box().open=true}return h})(document.querySelector(sel)).querySelectorAll("details.season-archive-item")].map(d=>({key:d.dataset.archiveKey,head:d.querySelector("summary").textContent,body:d.querySelector(".season-archive-body").textContent,del:!!d.querySelector("[data-unified-delete-id]")})),sel);

test("Saison: Gruppe, Runden und Clan nativ in der Shell = bestehende Seite (Titel, Zahlen, Schaltflaechen)",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const a=await open(browser,s.address().port);const legacy={};for(const t of TABS)legacy[t]=await legacySeason(a,t);
  const b=await open(browser,s.address().port);await mountShell(b);await go(b,"#/plan/saison",'[data-key="season-caption"]');
  // same tabs, same labels, same start tab (Runden) as the existing page
  const legacyTabs=await a.evaluate(()=>[...document.querySelectorAll('#view-cwl-season [data-season-tab]')].map(x=>x.dataset.seasonTab+"="+x.textContent.trim()));
  const first=await shellSeason(b,"rounds");
  assert.deepEqual(first.tabs,legacyTabs,"Tabs und Beschriftung");assert.deepEqual(first.tabs,["group=Gruppe","rounds=Runden","players=Clan"]);
  assert.match(norm(first.content),/^Kriegstag 1/);
  for(const t of TABS){const n=await shellSeason(b,t);assert.equal(n.selected,t);assert.equal(norm(n.caption),norm(legacy[t].caption),"Titel "+t);assert.equal(strip(n.content),strip(legacy[t].content),"Inhalt "+t);assert.equal(n.refresh,legacy[t].refresh,"Aktualisieren "+t)}
  assert.match(legacy.rounds.content,/Kriegstag 1/);assert.match(legacy.players.content,/Alpha/);
  // the refresh button runs the same refresh as the old page's button (one request to the status function)
  await b.evaluate(()=>{window.__n=0;window.__FAKE.fn={"coc-cwl-status":()=>{window.__n++;return {ok:true,active:false}}}});
  await b.locator('#app-shell-root [data-key="season-refresh"]').click();await b.waitForFunction(()=>window.__n>=1,null,{timeout:10000});
  // no embedded old markup in the native view
  assert.equal(await b.locator('#app-shell-root [data-key="season-content"] [class*="season-round-heading"], #app-shell-root .pl-lp').count(),0,"kein Altmarkup");
  // the selected tab is kept when the view is built again
  await shellSeason(b,"players");await go(b,"#/plan",'.pl-page');await go(b,"#/plan/saison",'[data-key="season-caption"]');
  assert.equal(await b.locator('#app-shell-root [data-key="season-tab:players"]').getAttribute("aria-selected"),"true");
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Archiv: Saisons, Tabs, Aufstellungen und Loeschrechte im Rahmen der Shell = bestehende Seite (alle Rollen)",{timeout:360000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  for(const role of ["owner","editor","viewer"]){
   const a=await open(browser,s.address().port,world(role));const legacy=await legacyArchive(a);
   assert.ok(legacy.length>=3,role+": Saisons aus Gruppen- und Planarchiv");
   assert.equal(legacy.some(x=>x.del),role!=="viewer",role+": Loeschen nur mit Schreibrecht (bestehende Seite)");
   const b=await open(browser,s.address().port,world(role));await mountShell(b);await go(b,"#/archiv",'[data-key="archive-panel"]');
   await b.waitForFunction(()=>document.querySelectorAll('#app-shell-root details.season-archive-item').length>=3);
   const sel='#app-shell-root [data-key="archive-content"]';
   const n=await readArchive(b,sel);
   assert.deepEqual(n.map(x=>[x.key,norm(x.head),norm(x.body),x.del]),legacy.map(x=>[x.key,norm(x.head),norm(x.body),x.del]),role+": Liste");
   if(role==="owner"){ // every tab of every entry shows the same as the existing page
    for(const item of legacy){for(const tab of ARCHIVE_TABS){
     const l=await a.evaluate(([key,tab])=>{const box=[...document.querySelectorAll("#cwlGroupArchiveContent details.season-archive-item")].find(d=>d.dataset.archiveKey===key);box.open=true;box.querySelector('[data-unified-archive-tab="'+tab+'"]')?.click();const b2=[...document.querySelectorAll("#cwlGroupArchiveContent details.season-archive-item")].find(d=>d.dataset.archiveKey===key);return b2.querySelector(".season-archive-body").textContent},[item.key,tab]);
     const r=await b.evaluate(([key,tab])=>{const box=[...document.querySelectorAll('#app-shell-root [data-key="archive-content"] details.season-archive-item')].find(d=>d.dataset.archiveKey===key);box.open=true;box.querySelector('[data-unified-archive-tab="'+tab+'"]')?.click();const b2=[...document.querySelectorAll('#app-shell-root [data-key="archive-content"] details.season-archive-item')].find(d=>d.dataset.archiveKey===key);return b2.querySelector(".season-archive-body").textContent},[item.key,tab]);
     assert.equal(norm(r),norm(l),item.key+" "+tab);
    }}
   }
   assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
  }
 }finally{await browser.close();s.close()}
});

test("Archiv: Plan loeschen fragt nach, Abbrechen aendert nichts, Bestaetigen entfernt genau diesen Plan wie auf der bestehenden Seite",{timeout:360000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const ids=p=>p.evaluate(()=>window.CWLLegacy.getProfile().archives.map(a=>a.id).sort().join(","));
  const a=await open(browser,s.address().port);await legacyArchive(a);
  await a.evaluate(()=>document.querySelector('#cwlGroupArchiveContent [data-unified-delete-id="a2"]')?.click());
  await a.locator("#inlineActionPanel.open").waitFor({timeout:10000});await a.locator("#inlineActionButtons button",{hasText:"Plan löschen"}).click();await a.waitForTimeout(600);
  const legacyIds=await ids(a);
  const b=await open(browser,s.address().port);await mountShell(b);await go(b,"#/archiv",'[data-key="archive-panel"]');
  await b.waitForFunction(()=>document.querySelectorAll('#app-shell-root details.season-archive-item').length>=3);await readArchive(b,'#app-shell-root [data-key="archive-content"]');
  await b.waitForFunction(()=>document.querySelector('#app-shell-root [data-unified-delete-id="a2"]'));
  const before=await ids(b);assert.equal(before,"a1,a2");
  await b.evaluate(()=>document.querySelector('#app-shell-root [data-unified-delete-id="a2"]').click());
  const dlg=b.locator("dialog.pl-dialog[open]");await dlg.waitFor({timeout:10000});
  await dlg.getByRole("button",{name:"Abbrechen",exact:true}).click();await dlg.waitFor({state:"hidden",timeout:10000});
  assert.equal(await ids(b),"a1,a2","Abbrechen aendert nichts");
  await b.evaluate(()=>document.querySelector('#app-shell-root [data-unified-delete-id="a2"]').click());
  await dlg.waitFor({timeout:10000});await dlg.getByRole("button",{name:"Plan löschen",exact:true}).click();await dlg.waitFor({state:"hidden",timeout:10000});await b.waitForTimeout(600);
  assert.equal(await ids(b),legacyIds);assert.equal(legacyIds,"a1");
  assert.equal(await b.evaluate(()=>document.querySelectorAll('#app-shell-root [data-unified-delete-id="a2"]').length),0,"Eintrag verschwindet aus der Liste");
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Saison und Archiv: ohne verbundenen Clan dieselben Hinweise wie die bestehende Seite, Unbekanntes erscheint nie als null oder 0",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const w=()=>{const x=world();x.session=null;x.db.cwl_clan_memberships=[];x.db.cwl_cloud_profiles=[];return x};
  const open2=async()=>{const ctx=await browser.newContext({viewport:{width:390,height:844}});const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
   await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());await fake.install(page,w());await page.goto("http://127.0.0.1:"+s.address().port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
   await page.waitForFunction(()=>window.CWLLegacy?.getProfile?.()&&window.CWLCloud,null,{timeout:30000});await page.waitForTimeout(800);return page};
  const a=await open2();await a.evaluate(()=>{window.CWLSeasonView.render();return window.CWLGroupArchive.open(true)});
  const l1=await a.evaluate(()=>[document.getElementById("cwlSeasonCaption").textContent,document.getElementById("cwlSeasonContent").textContent,document.getElementById("cwlGroupArchiveContent").textContent,document.getElementById("cwlSeasonRefresh").hidden,document.getElementById("cwlGroupArchiveRefresh").hidden]);
  const b=await open2();await mountShell(b);await go(b,"#/plan/saison",'[data-key="season-caption"]');
  const n1=await b.evaluate(()=>{const q=k=>document.querySelector('#app-shell-root [data-key="'+k+'"]');return[q("season-caption").textContent,q("season-message")?.textContent,!q("season-refresh")]});
  assert.equal(norm(n1[0]),norm(l1[0]));assert.equal(norm(n1[1]),norm(l1[1]));assert.equal(n1[2],l1[3],"Aktualisieren ohne Clan versteckt");assert.equal(n1[2],true,"ohne Clan versteckt");
  await go(b,"#/archiv",'[data-key="archive-panel"]');await b.waitForTimeout(500);
  const n2=await b.evaluate(()=>[document.querySelector('#app-shell-root [data-key="archive-content"]').textContent,document.querySelector('#app-shell-root [data-key="archive-refresh"]').hidden]);
  assert.equal(norm(n2[0]),norm(l1[2]));assert.equal(n2[1],l1[4]);assert.equal(n2[1],true,"Abgleich ohne Clan versteckt");
  // unknown numbers: a group without attack counts says "unbekannt" (the old page used to print "null")
  const c=await open(browser,s.address().port);await mountShell(c);await go(c,"#/archiv",'[data-key="archive-panel"]');await c.waitForFunction(()=>document.querySelectorAll('#app-shell-root details.season-archive-item').length>=3);
  const text=await c.evaluate(()=>{for(const d of document.querySelectorAll('#app-shell-root details.season-archive-item'))d.open=true;return document.querySelector('#app-shell-root [data-key="archive-content"]').textContent});
  assert.doesNotMatch(text,/\bnull\b|undefined|NaN/,"nie null/undefined/NaN");assert.match(text,/eigene Angriffe unbekannt/);
  await go(c,"#/plan/saison",'[data-key="season-caption"]');
  const st=await c.evaluate(()=>document.querySelector('#app-shell-root .pl-page').textContent);assert.doesNotMatch(st,/\bnull\b|undefined|NaN/);
  assert.ok(st.includes("Ergebnis noch nicht verfügbar"),"nicht verfuegbare Tage bleiben als solche sichtbar (kein 0:0)");
  assert.equal(await c.evaluate(()=>document.querySelectorAll('#app-shell-root .pl-page [id], #app-shell-root [data-key="archive-panel"] [id]').length),0,"keine ids aus den bestehenden Seiten");
  const dup=await c.evaluate(()=>{const ids=[...document.querySelectorAll("[id]")].map(e=>e.id),seen=new Set();return ids.filter(i=>seen.has(i)||!seen.add(i))});assert.deepEqual(dup,[]);
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);assert.deepEqual(c.errors,[]);
 }finally{await browser.close();s.close()}
});

// Bilder fuer die Abnahme (nur mit CWL_SHOT=<Pfadpraefix>): Saison und Archiv, dunkel/hell, 390/1440/2560 px
test("Bilder: Saison und Archiv im Rahmen der Shell",{timeout:300000,skip:!process.env.CWL_SHOT},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const page=await open(browser,s.address().port);await mountShell(page);
  await page.addStyleTag({content:"body>.app,body>nav.bottomnav{display:none!important}"});
  const shot=async(name)=>{for(const [w,h] of [[390,844],[1440,900],[2560,1200]])for(const th of ["dark","light"]){await page.setViewportSize({width:w,height:h});await page.evaluate(t=>{document.documentElement.dataset.theme=t},th);await page.waitForTimeout(250);await page.screenshot({path:process.env.CWL_SHOT+"-"+name+"-"+w+"-"+th+".png",fullPage:w===390})}};
  await go(page,"#/plan/saison",'[data-key="season-caption"]');
  if(process.env.CWL_DBG)console.log("DBG",await page.evaluate(()=>{const b=document.querySelector('[data-key="season-refresh"]'),c=getComputedStyle(b);return JSON.stringify({bg:c.backgroundColor,br:c.borderRadius,bd:c.border,pl:!!b.closest(".pl-lp"),raised:getComputedStyle(document.documentElement).getPropertyValue("--pl-raised"),rad:getComputedStyle(b).getPropertyValue("--pl-radius-ctl")})}));
  await shot("saison");
  await page.locator('#app-shell-root [data-key="season-tab:players"]').click();await shot("saison-clan");
  await go(page,"#/archiv",'[data-key="archive-panel"]');await page.waitForFunction(()=>document.querySelectorAll('#app-shell-root details.season-archive-item').length>=3);
  await page.evaluate(()=>{const d=document.querySelector('#app-shell-root details.season-archive-item');d.open=true});await shot("archiv");
  await go(page,"#/hilfe",'[data-key^="topic:"]');
  if(process.env.CWL_DBG)console.log("DBG2",await page.evaluate(()=>{const d=document.querySelector('#app-shell-root .pl-help-sec'),sm=d.querySelector("summary"),c=getComputedStyle(sm);const found=[];const walk=(rules,dep)=>{for(const r of rules){if(r.selectorText&&/pl-help-sec/.test(r.selectorText))found.push(dep+":"+r.selectorText);if(r.cssRules)walk(r.cssRules,dep+1)}};for(const sh of document.styleSheets)try{walk(sh.cssRules,0)}catch{};return JSON.stringify({cls:d.className,h:c.minHeight,found})}));
  await shot("hilfe");
 }finally{await browser.close();s.close()}
});
