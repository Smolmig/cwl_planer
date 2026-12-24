"use strict";
// Ranked-Reiter der Statistik: nativ in der Shell = bestehende Seite (gleiches Modell: Rangliste, Filter, Turnierdetail mit Uebersicht, Kampflog, Ligaverlauf).
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const http=require("node:http");
const {chromium}=require("playwright");
const fake=require("./helpers/fake-supabase.cjs");
const root=path.join(__dirname,"..");
const SYNC=new Date(Date.now()-3600000).toISOString(); // one fixed sync time for both pages (a minute boundary made the data-stand line differ)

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
const side=(o={})=>({count:22,limit:24,complete:true,hasLog:true,trophies:263,totalTrophies:285,averageTrophies:263/22,averageDestruction:84,destructionSamples:22,averageStars:2.1,starSamples:22,
 tripleRate:3/22,triples:3,tripleSamples:22,trophySamples:22,creditTrophies:22,unloggedCredit:22,unloggedCreditSlots:2,...o});
const summary=(o={})=>({seasonId:"1796014800",groupTag:"#Q9QL",source:"leaguegroup",phase:"finished",name:"Alpha",tierName:"Legend League III",tierId:105000034,mode:"legend_modified",
 placement:29,totalTrophies:1014,townHallLevel:18,attack:side({count:24,trophies:729,averageTrophies:729/24,tripleRate:8/24,triples:8,tripleSamples:24}),defense:side(),...o});
const ROWS=[
 {player_tag:"#P1",active:false,observed_at:"2026-12-01T10:00:00Z",summary:summary({name:"Alpha <b>x</b>",trophyDifference:12})},
 {player_tag:"#P2",active:false,observed_at:"2026-12-01T10:00:00Z",summary:summary({name:"Bravo",totalTrophies:998,townHallLevel:17,placement:null,tierName:undefined,tierId:105000033})},
 {player_tag:"#P3",active:false,observed_at:"2026-12-01T10:00:00Z",summary:summary({name:"Charlie",totalTrophies:1100,townHallLevel:18,attack:side({count:null,limit:24,trophies:null,averageTrophies:null,tripleRate:null,averageStars:null,averageDestruction:null,hasLog:false,complete:false}),defense:side({totalTrophies:null,trophies:40})})},
 {player_tag:"#P4",active:true,observed_at:"2026-12-01T10:00:00Z",summary:summary({name:"Delta",totalTrophies:500,townHallLevel:16,phase:"active"})},
];
const OLD=summary({seasonId:"1795410000",groupTag:"",source:"history",name:"Alpha",tierId:105000035,tierName:"Legend League II",totalTrophies:1167,attack:{count:24,limit:24},defense:{count:23,limit:24}});
const log=(scores,key)=>scores.map((trophies,i)=>({kind:"battle",opponent:"Gegner "+key+(i?" "+i:""),stars:trophies===(key==="A"?40:0)?3:2,destruction:trophies===(key==="A"?40:0)?100:80,trophies,at:"2026-11-30T12:15:00Z",duration:95,opponentTownHall:17}));
const world=(role="owner")=>({
 session:{user:{id:"u1",email:"u1@example.invalid"}},
 users:[{id:"u1",email:"u1@example.invalid",password:"geheim123"}],
 db:{
  cwl_clans:[{id:"c1",name:"Testclan",clash_tag:OWN,owner_user_id:"u9"}],
  cwl_clan_memberships:[{clan_id:"c1",user_id:"u1",role,display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"},{clan_id:"c1",user_id:"u9",role:"owner",display_name:"Chef",joined_at:"2026-01-01T00:00:00Z"}],
  cwl_cloud_profiles:[{clan_id:"c1",revision:1,profile_json:{id:"p1",name:"Testclan",config:{slots:15,days:7},members:[]}}],
  cwl_group_archives:[],cwl_own_lineup_archives:[],cwl_change_events:[],cwl_plan_review_state:[],cwl_plan_suggestions:[],cwl_clan_presence:[],cwl_clan_invites:[],cwl_access_blocks:[],cwl_stat_wars:[],cwl_stat_attacks:[]}
});
async function open(browser,port,w=world(),rows=ROWS,old=OLD){
 const ctx=await browser.newContext({viewport:{width:390,height:844}});
 const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
 await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());
 await fake.install(page,w);
 await page.addInitScript(({ROWS,OLD,att,def,SYNC})=>{
  const t=setInterval(()=>{if(!window.__FAKE)return;clearInterval(t);
   window.__FAKE.rpc.cwl_ranked_overview=a=>a.p_season===OLD.seasonId?{rows:[{player_tag:"#P1",active:false,observed_at:OLD.observed||"2026-11-01T10:00:00Z",summary:OLD}],seasons:[ROWS[0].summary.seasonId,OLD.seasonId],sync:{last_success_at:SYNC,errors:0}}
     :{rows:ROWS,seasons:[ROWS[0].summary.seasonId,OLD.seasonId],sync:{last_success_at:SYNC,errors:0}};
   window.__FAKE.rpc.cwl_ranked_player=a=>{const row=ROWS.find(r=>r.player_tag===a.p_player)||ROWS[0];const hist=a.p_group==="";
    return {history:[row,{player_tag:row.player_tag,active:false,observed_at:"2026-11-01T10:00:00Z",summary:OLD}],detail:hist?{player_tag:row.player_tag,observed_at:"2026-11-01T10:00:00Z",summary:OLD,attack_rows:null,defense_rows:null}
     :{...row,attack_rows:att,defense_rows:def}}};
  },2);
 },{ROWS:rows,OLD:old,SYNC,att:log([15,28,40,26],"A"),def:log([13,0,18],"B")});
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.CWLCloud?.active===true&&window.CWLLegacy?.getProfile?.()?.members!==undefined&&window.CWLCloudStats,null,{timeout:30000});
 return page;
}
const mountShell=async page=>{await page.addStyleTag({content:css});await page.evaluate(async()=>{
 const m=await import("./shell-app.mjs?v="+(window.CWLLegacy?.version||"1.74.0")),{createLegacySource}=await import("./shell-legacy-source.mjs?v="+(window.CWLLegacy?.version||"1.74.0"));
 const r=document.createElement("div");r.id="app-shell-root";document.body.append(r);
 window.__planner=await m.mountPlanner(r,{source:createLegacySource(window),expose:true})})};
const S='#app-shell-root ';
const idle=page=>page.evaluate(()=>window.__planner.whenIdle());
const norm=t=>String(t||"").replace(/\s+/g," ").trim();
const byKey=(page,prefix,k)=>page.locator('[data-key="'+prefix+k.replace(/"/g,"\\\"")+'"]');

// legacy page: hidden panel of the old statistics, driven by the same controls the old page has
const legacyOpen=async page=>{await page.evaluate(()=>window.CWLCloudStats.setSection("ranked"));await page.waitForSelector("#statsRanked .ranked-leaderboard",{state:"attached",timeout:20000})};
const legacyList=page=>page.evaluate(()=>({
 status:document.querySelector("#statsRanked .ranked-list-status").textContent,sync:document.querySelector("#statsRanked .ranked-sync").textContent,
 modes:[...document.querySelectorAll("#statsRanked .ranked-modes button")].map(b=>b.textContent+"="+b.getAttribute("aria-pressed")),
 filters:Object.fromEntries([...document.querySelectorAll("#statsRanked [data-ranked-filter]")].filter(x=>x.tagName==="SELECT").map(x=>[x.dataset.rankedFilter,[...x.options].map(o=>o.value+"|"+o.textContent+"|"+o.selected)])),
 rows:[...document.querySelectorAll("#statsRanked .ranked-leaderboard > li")].map(li=>({pos:li.querySelector(".ranked-clan-position").textContent,name:li.querySelector(".ranked-player-name").textContent.trim(),
  context:li.querySelector(".ranked-context").textContent.replace("Turnierdetails ","").trim(),stats:[...li.querySelectorAll(".ranked-row-stat")].map(x=>x.querySelector("small").textContent+"="+x.querySelector("b").textContent)}))}));
const shellList=page=>page.evaluate(()=>({
 status:document.querySelector('#app-shell-root [data-key="ranked-status"]').textContent,sync:document.querySelector('#app-shell-root [data-key="ranked-sync"]')?.textContent||"",
 modes:[...document.querySelectorAll('#app-shell-root [data-key^="ranked-mode:"]')].map(b=>b.textContent+"="+b.getAttribute("aria-pressed")),
 filters:Object.fromEntries(["season","tier","townhall","sort"].map(k=>[k==="townhall"?"townHall":k,[...document.querySelectorAll('#app-shell-root [data-key="ranked-'+k+'"] option')].map(o=>o.value+"|"+o.textContent+"|"+o.selected)])),
 rows:[...document.querySelectorAll('#app-shell-root .pl-rk-row')].map(li=>({pos:li.querySelector(".pl-rk-pos").textContent,name:li.querySelector(".pl-rk-name b").textContent.trim(),
  context:li.querySelector(".pl-rk-context").textContent.trim(),stats:[...li.querySelectorAll(".pl-rk-stat")].map(x=>x.querySelector("small").textContent+"="+x.querySelector("b").textContent)}))}));
const legacyDetail=page=>page.evaluate(()=>({name:document.querySelector("#statsRanked .ranked-detail-name").textContent,context:document.querySelector("#statsRanked .ranked-detail-context").textContent,
 headline:[...document.querySelectorAll("#statsRanked .ranked-headline-metrics > div")].map(d=>d.querySelector("dt").textContent+"="+d.querySelector("dd").textContent),
 tabs:[...document.querySelectorAll("#statsRanked .ranked-detail-tabs button")].map(b=>b.textContent+"="+b.getAttribute("aria-pressed")),
 status:document.querySelector("#statsRanked .ranked-detail-status").textContent,body:document.querySelector("#statsRanked .ranked-detail-body").textContent}));
const shellDetail=page=>page.evaluate(()=>({name:document.querySelector("#app-shell-root .pl-rk-head h2").textContent,context:document.querySelector("#app-shell-root .pl-rk-head p").textContent,
 headline:[...document.querySelectorAll('#app-shell-root [data-key="ranked-headline"] > div')].map(d=>d.querySelector("dt").textContent+"="+d.querySelector("dd").textContent),
 tabs:[...document.querySelectorAll('#app-shell-root [data-key^="ranked-detail:"]')].map(b=>b.textContent+"="+b.getAttribute("aria-pressed")),
 status:document.querySelector('#app-shell-root [data-key="ranked-detail-status"]')?.textContent||"",body:document.querySelector('#app-shell-root [data-key="ranked-body"]').textContent}));
const strip=x=>String(x||"").replace(/\s+/g,"");

test("Ranked-Rangliste: nativ in der Shell = bestehende Seite (Reihenfolge, Werte, Filter, Modi, Sortierung, Suche, Turnierwahl); Unbekanntes bleibt '–'",async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const a=await open(browser,s.address().port);await legacyOpen(a);
  const b=await open(browser,s.address().port);await mountShell(b);await b.evaluate(()=>{location.hash="#/statistik/ranked"});await b.waitForSelector(S+".pl-rk-row",{timeout:20000});await idle(b);
  const cmp=async(label)=>{const L=await legacyList(a),N=await shellList(b);assert.deepEqual(N.rows,L.rows,label+": Zeilen");assert.equal(N.status,L.status,label+": Status");assert.equal(N.sync,L.sync,label+": Datenstand");assert.deepEqual(N.modes,L.modes,label+": Modi");assert.deepEqual(N.filters,L.filters,label+": Auswahllisten");return N};
  const legacySet=async(sel,v)=>a.evaluate(([sel,v])=>{const e=document.querySelector('#statsRanked [data-ranked-filter="'+sel+'"]');e.value=v;e.dispatchEvent(new Event("change",{bubbles:true}))},[sel,v]);
  const shellSet=async(key,v)=>{await b.locator(S+'[data-key="ranked-'+key+'"]').selectOption(v);await idle(b)};
  let N=await cmp("Standard");
  // absolute: sorted by total trophies, descending; unknown stays "–" and is never 0
  assert.deepEqual(N.rows.map(r=>r.name),["Charlie","Alpha <b>x</b>","Bravo","Delta"]);
  assert.match(N.status,/4 Spieler in der Auswahl/);assert.equal(N.rows[1].pos,"2");assert.match(N.sync,/Zuletzt erfolgreich/,"Datenstand der Synchronisierung steht da");
  assert.ok(N.rows.find(r=>r.name==="Bravo").stats.includes("Turnierplatz=–"),"unbekannter Turnierplatz bleibt '–', nie 0 oder #undefined");
  assert.deepEqual(N.rows[0].stats.map(x=>x.replace(/\s/g," ")),["Gesamt=1 100","Angriffe=– / 24","Defense=22 / 24","Turnierplatz=#29"],"Charlie: Angriffe unbekannt");
  assert.equal(await b.locator(S+"script").count(),0,"Namen werden nie als HTML gelesen");
  // modes and their sorts
  for(const mode of ["attack","defense","all"]){
   await a.evaluate(m=>document.querySelector('#statsRanked [data-ranked-action="mode"][data-value="'+m+'"]').click(),mode);
   await b.locator(S+'[data-key="ranked-mode:'+mode+'"]').click();await idle(b);await cmp("Modus "+mode);
   if(mode==="attack"){const N2=await shellList(b);assert.deepEqual(N2.rows[0].stats.map(x=>x.split("=")[0]),["Angriffe","Trophäen","Ø Trophäen","Triple-Quote","Ø Sterne","Ø Zerstörung"]);assert.equal(N2.rows.at(-1).name,"Charlie","unbekannte Werte werden hinten einsortiert");assert.match(N2.rows.at(-1).stats.join("|"),/Trophäen=–/)}
   if(mode==="defense"){const N2=await shellList(b);assert.match(N2.rows.find(r=>r.name==="Charlie").stats.join("|"),/Trophäen im Log=\+40/,"ohne Gesamtwert heisst es Trophäen im Log")}
  }
  // a mode change resets the sort to the default of that page
  await legacySet("sort","name");await shellSet("sort","name");
  await a.evaluate(()=>document.querySelector('#statsRanked [data-ranked-action="mode"][data-value="all"]').click());await b.locator(S+'[data-key="ranked-mode:all"]').click();await idle(b);
  N=await cmp("Modus setzt Sortierung zurück");assert.equal(N.filters.sort.find(o=>o.endsWith("|true")).split("|")[0],"trophies","Sortierung zurück auf Trophäen");
  // sorts
  for(const sort of ["attack","defense","placement","name"]){await legacySet("sort",sort);await shellSet("sort",sort);await cmp("Sortierung "+sort)}
  assert.deepEqual((await shellList(b)).rows.map(r=>r.name),["Alpha <b>x</b>","Bravo","Charlie","Delta"],"Name aufsteigend");
  await legacySet("sort","trophies");await shellSet("sort","trophies");
  // tier / town hall / search
  await legacySet("tier","105000033");await shellSet("tier","105000033");N=await cmp("Liga");assert.deepEqual(N.rows.map(r=>r.name),["Bravo"]);
  await legacySet("tier","");await shellSet("tier","");
  await legacySet("townHall","18");await shellSet("townhall","18");N=await cmp("Rathaus");assert.deepEqual(N.rows.map(r=>r.name),["Charlie","Alpha <b>x</b>"]);
  await legacySet("townHall","");await shellSet("townhall","");
  await a.evaluate(()=>{const e=document.querySelector('#statsRanked [data-ranked-filter="search"]');e.value="brav";e.dispatchEvent(new Event("input",{bubbles:true}))});
  await b.locator(S+'[data-key="ranked-search"]').fill("brav");await idle(b);N=await cmp("Suche");assert.deepEqual(N.rows.map(r=>r.name),["Bravo"]);
  assert.equal(await b.locator(S+'[data-key="ranked-search"]').inputValue(),"brav","Eingabe bleibt beim Neuzeichnen erhalten");
  await a.evaluate(()=>{const e=document.querySelector('#statsRanked [data-ranked-filter="search"]');e.value="#p2";e.dispatchEvent(new Event("input",{bubbles:true}))});
  await b.locator(S+'[data-key="ranked-search"]').fill("#p2");await idle(b);N=await cmp("Suche nach Tag");assert.deepEqual(N.rows.map(r=>r.name),["Bravo"],"auch der Spielertag wird durchsucht");
  await a.evaluate(()=>{const e=document.querySelector('#statsRanked [data-ranked-filter="search"]');e.value="zzz";e.dispatchEvent(new Event("input",{bubbles:true}))});
  await b.locator(S+'[data-key="ranked-search"]').fill("zzz");await idle(b);N=await cmp("Suche ohne Treffer");assert.match(N.status,/Keine Spieler für diese Filter/);
  await a.evaluate(()=>{const e=document.querySelector('#statsRanked [data-ranked-filter="search"]');e.value="";e.dispatchEvent(new Event("input",{bubbles:true}))});
  await b.locator(S+'[data-key="ranked-search"]').fill("");await idle(b);
  // tournament choice: the second season holds one player; the filters of the old tournament are dropped
  await legacySet("townHall","18");await shellSet("townhall","18");
  await legacySet("season","1795410000");await shellSet("season","1795410000");
  await a.waitForFunction(()=>/1 Spieler/.test(document.querySelector("#statsRanked .ranked-list-status").textContent));await b.waitForFunction(()=>/1 Spieler/.test(document.querySelector('#app-shell-root [data-key="ranked-status"]').textContent));
  N=await cmp("Turnier");assert.equal(N.rows.length,1);assert.equal(N.filters.townHall.find(o=>o.endsWith("|true")).split("|")[0],"","Turnierwechsel setzt Rathaus-Filter zurück");assert.match(N.rows[0].stats.join("|"),/Gesamt=1\s167/);
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Ranked-Turnierdetail: Uebersicht, Kampflog (Seite, Darstellung, Gutschrift) und Ligaverlauf nativ = bestehende Seite; Zurueck, Zustand bleibt",async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const a=await open(browser,s.address().port);await legacyOpen(a);
  const b=await open(browser,s.address().port);await mountShell(b);await b.evaluate(()=>{location.hash="#/statistik/ranked"});await b.waitForSelector(S+".pl-rk-row",{timeout:20000});await idle(b);
  const key=JSON.stringify(["#P1","1796014800","#Q9QL"]);
  await a.evaluate(k=>document.querySelector('#statsRanked [data-ranked-action="tournament"][data-key="'+k.replace(/"/g,"&quot;")+'"]')?.click()||[...document.querySelectorAll('#statsRanked [data-ranked-action="tournament"]')].find(x=>x.dataset.key===k).click(),key);
  await b.locator(S+'[data-key="ranked-open:'+key.replace(/"/g,"\\\"")+'"]').click();
  await a.waitForFunction(()=>!document.querySelector("#statsRanked .ranked-detail-status").textContent);await b.waitForSelector(S+'[data-key="ranked-body"]');await b.waitForFunction(()=>!document.querySelector('#app-shell-root [data-key="ranked-detail-status"]'),null,{timeout:15000});await idle(b);
  let L=await legacyDetail(a),N=await shellDetail(b);
  assert.deepEqual(N.headline,L.headline);assert.equal(N.name,L.name);assert.equal(N.context,L.context);assert.deepEqual(N.tabs,L.tabs);assert.equal(strip(N.body),strip(L.body),"Uebersicht");
  assert.deepEqual(N.headline.slice(0,3).map(x=>x.replace(/\s/g," ")),["Gesamttrophäen=1 014","Turnierplatz=#29","Angriffstrophäen=+729"]);assert.equal(N.name,"Alpha <b>x</b>");
  assert.match(N.body,/Turniersumme und Kampflog weichen um 12 Trophäen ab/);assert.match(N.body,/Kampflog vollständig/);assert.match(N.body,/Davon ohne Kampf\+22/);assert.match(N.body,/Ø Angriffsdauer/);
  // Kampflog
  await a.evaluate(()=>document.querySelector('#statsRanked [data-ranked-action="detail"][data-value="log"]').click());await b.locator(S+'[data-key="ranked-detail:log"]').click();await idle(b);
  L=await legacyDetail(a);N=await shellDetail(b);assert.equal(strip(N.body),strip(L.body),"Kampflog Kacheln");assert.deepEqual(N.tabs,L.tabs);
  assert.match(N.body,/Gegner A 1/);assert.match(N.body,/Automatische Gutschrift bei 2 offenen Defense-Slots/);assert.match(N.body,/\+22 🏆/);
  await a.evaluate(()=>{document.querySelector('#statsRanked [data-ranked-action="layout"][data-value="list"]').click();document.querySelector('#statsRanked [data-ranked-action="side"][data-value="defense"]').click()});
  await b.locator(S+'[data-key="ranked-layout:list"]').click();await b.locator(S+'[data-key="ranked-side:defense"]').click();await idle(b);
  L=await legacyDetail(a);N=await shellDetail(b);assert.equal(strip(N.body),strip(L.body),"Kampflog Liste");assert.match(N.body,/RH 17/,"Liste zeigt Rathaus des Gegners");
  assert.equal(await b.locator(S+'[data-key="ranked-side:defense"]').getAttribute("aria-pressed"),"true");
  // Ligaverlauf
  await a.evaluate(()=>document.querySelector('#statsRanked [data-ranked-action="detail"][data-value="history"]').click());await b.locator(S+'[data-key="ranked-detail:history"]').click();await idle(b);
  L=await legacyDetail(a);N=await shellDetail(b);assert.equal(strip(N.body),strip(L.body),"Ligaverlauf");assert.match(N.body,/↓ Liga gesunken/,"Legend III nach Legend II ist ein Abstieg");
  // another season of the same player from the history
  await a.evaluate(()=>[...document.querySelectorAll('#statsRanked [data-ranked-action="history"]')].find(x=>x.dataset.group==="").click());
  await b.locator(S+'[data-key^="ranked-hist:1795410000"]').click();
  await a.waitForFunction(()=>/Legend League II|Legenden-Liga II/.test(document.querySelector("#statsRanked .ranked-detail-context").textContent));await b.waitForFunction(()=>/Legenden-Liga II/.test(document.querySelector("#app-shell-root .pl-rk-head p").textContent));await idle(b);
  L=await legacyDetail(a);N=await shellDetail(b);assert.equal(N.context,L.context);assert.deepEqual(N.headline,L.headline);
  // back to the leaderboard
  await a.evaluate(()=>document.querySelector('#statsRanked [data-ranked-action="back"]').click());await b.locator(S+'[data-key="ranked-back"]').click();await idle(b);
  assert.equal(await b.locator(S+".pl-rk-row").count(),4);assert.equal(await a.evaluate(()=>document.querySelectorAll("#statsRanked .ranked-leaderboard > li").length),4);
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Ranked: ohne Clan kein Ranking, Laden und Datenstand ehrlich, Befehle ohne Ansicht tun nichts",async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const b=await open(browser,s.address().port);
  const none=await b.evaluate(()=>({m:window.CWLCloudStats.ranked.model(),c:window.CWLCloudStats.ranked.commands.setMode("attack"),d:window.CWLCloudStats.ranked.commands.openRow("x","tournament")}));
  assert.equal(none.m.loaded,false);assert.equal(none.m.list,null);assert.equal(none.c,null);assert.equal(none.d,null);
  const {rankedFromLegacy}=await import(require("node:url").pathToFileURL(path.join(root,"shell-legacy-source.mjs")).href);
  assert.deepEqual(rankedFromLegacy(null),{active:false,loaded:false,selected:false,list:null,detail:null,search:"",backLabel:""});
  const m=rankedFromLegacy({active:true,loaded:true,list:{mode:"all",rows:[{key:"k",position:1.5,name:7,stats:[{label:"a",value:null}]}]}});
  assert.equal(m.list.rows[0].position,0,"nur ganze Zahlen als Rang");assert.equal(m.list.rows[0].stats[0].value,"","kein 'null' im Text");
 }finally{await browser.close();s.close()}
});

// Bilder fuer die Abnahme (nur mit CWL_SHOT=<Pfadpraefix>): Rangliste und Turnierdetail, dunkel/hell, 390/1440/2560 px
test("Bilder: Ranked im Rahmen der Shell",{timeout:420000,skip:!process.env.CWL_SHOT},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const b=await open(browser,s.address().port);await mountShell(b);await b.addStyleTag({content:"body>.app,body>nav.bottomnav{display:none!important}"});
  await b.evaluate(()=>{location.hash="#/statistik/ranked"});await b.waitForSelector(S+".pl-rk-row",{timeout:20000});await idle(b);
  const shoot=async name=>{for(const [w,h] of [[390,844],[1440,900],[2560,1200]])for(const th of ["dark","light"]){await b.setViewportSize({width:w,height:h});await b.evaluate(t=>{document.documentElement.dataset.theme=t},th);await b.waitForTimeout(250);
   await b.screenshot({path:process.env.CWL_SHOT+"-"+name+"-"+w+"-"+th+".png",fullPage:w===390})}};
  await shoot("liste");
  const key=JSON.stringify(["#P1","1796014800","#Q9QL"]);
  await b.locator(S+'[data-key="ranked-open:'+key.replace(/"/g,"\\\"")+'"]').click();await b.waitForFunction(()=>!document.querySelector('#app-shell-root [data-key="ranked-detail-status"]'),null,{timeout:15000});await idle(b);
  await shoot("turnier");
  await b.locator(S+'[data-key="ranked-detail:log"]').click();await idle(b);await shoot("kampflog");
 }finally{await browser.close();s.close()}
});

test("Statistik Ueberblick: Ranked-Block = bestehende Seite (Teilnahme, Wochenwerte, Wochenwechsel, Spieler der Woche)",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  // the block only shows the running and the previous tournament week: move the fixture into those
  const span=604800,current=1796014800+Math.floor((Date.now()/1000-1796014800)/span)*span,move=(x,season,o={})=>({...x,seasonId:String(season),...o});
  const rows=ROWS.map(r=>({...r,active:true,observed_at:SYNC,summary:move(r.summary,current,{phase:"active"})})),old=move(OLD,current-span,{observed:new Date(Date.now()-60000).toISOString(),phase:"finished",attack:side({count:24,trophies:600,averageTrophies:25,tripleRate:.25,triples:6,tripleSamples:24}),defense:side()});
  const squad=()=>{const w=world();w.db.cwl_cloud_profiles[0].profile_json.members=ROWS.map((r,i)=>({playerTag:r.player_tag,name:r.summary.name,townHall:r.summary.townHallLevel,position:i+1}));return w};
  const a=await open(browser,s.address().port,squad(),rows,old);await a.evaluate(()=>{document.querySelectorAll(".view.active").forEach(e=>e.classList.remove("active"));document.getElementById("view-stats").classList.add("active");window.CWLCloudStats.setSection("overview")});
  const b=await open(browser,s.address().port,squad(),rows,old);await mountShell(b);await b.evaluate(()=>{location.hash="#/statistik"});await idle(b);
  const text=(page,sel)=>page.evaluate(q=>document.querySelector(q)?.textContent.replace(/\s+/g," ").trim()??"",sel);
  const NEW=S+'[data-key="stats-rankov"]',OLDSEL="#sx-overview .sxClanRank";
  const oldText=async()=>(await text(a,OLDSEL)+(await text(a,"#sx-overview .sxRankHonor")?" "+await text(a,"#sx-overview .sxRankHonor"):"")).trim();
  await a.waitForFunction(q=>/Teilnehmer/.test(document.querySelector(q)?.textContent||""),OLDSEL,{timeout:20000});
  // both pages load the week figures one after the other: compare once both have settled
  const same=async label=>{let want="",got="";for(let n=0;n<30;n++){await b.waitForTimeout(500);const w=await oldText(),g=await text(b,NEW);if(w===g&&w===want)return w;want=w;got=g}assert.equal(got,want,label)};
  const now=await same("aktuelle Woche");assert.match(now,/Aktuelle Teilnahme/);
  const week=page=>page.locator((page===a?OLDSEL:NEW)+' [data-action="rank-week"][data-week="previous"]');
  if(await week(b).getAttribute("aria-disabled")!=="true"){
   await week(a).evaluate(e=>e.click());await week(b).click();await idle(b);
   const prev=await same("Vorwoche");assert.notEqual(prev,now,"Wochenwechsel zeigt die Vorwoche");
  }
  const leader=b.locator(NEW+' [data-action="leader"]');
  if(await leader.count()){await leader.first().click();await b.waitForSelector(S+".pl-rk-head h2",{timeout:15000});assert.equal(await b.evaluate(()=>location.hash),"#/statistik/ranked")}
  if(process.env.CWL_SHOT){await b.evaluate(()=>{location.hash="#/statistik"});await idle(b);await b.addStyleTag({content:"body>.app,body>nav.bottomnav{display:none!important}"});await b.locator(NEW).screenshot({path:process.env.CWL_SHOT})}
  console.log("RANKOV",now,"leader",await leader.count());
  assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});
