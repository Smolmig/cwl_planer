"use strict";
// Statistik "Verlauf & Kriegsarchiv" und Profil-Reiter Ranked/Verlauf: nativ in der Shell = bestehende Panels und Dialoge (gleiche Daten, gleiche Modelle).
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
// one fixed sync time for both pages (a minute boundary between two pages made the data-stand line differ)
const SYNC=new Date(Date.now()-3600000).toISOString();
const DAY=86400000,NOW=Date.now();
const OWN="#2PQ";
const CH="0289PYLQGRJCUV",tg=i=>"#Q"+CH[i%14]+CH[(i*3+1)%14]; // valid Clash tag alphabet
const PLAYERS=[["#PL2","Alpha"],["#PY8","Bravo"],["#PG9","Charlie"],["#PQ0","Delta"]];

// ---- fixture: 12 clan wars (with and without result), one CWL season with a complete group, attacks, one missed log entry, one stored report ----
const lineup=names=>names.map(([tag,name],i)=>({tag,name,th:17-i%2,position:i+1}));
const normalWars=Array.from({length:12},(_,i)=>{
 const state=i%3; // 0 official win, 1 official loss, 2 decided by report values only
 return {clan_id:"c1",war_key:"w"+i,war_type:"normal",started_at:new Date(NOW-(i*4+2)*DAY).toISOString(),team_size:15,opponent_tag:tg(i),opponent_name:"Gegner "+i+(i===5?" <b>x</b>":""),source:"api",roster_tags:PLAYERS.map(p=>p[0]),
  finalized:true,updated_at:"2026-12-0"+(1+i%9)+"T10:00:00Z",missed_log_complete:i!==4,source_clash_tag:OWN,
  end_time:new Date(NOW-(i*4+1)*DAY).toISOString(),war_state:"warEnded",result:state===0?"win":state===1?"loss":null,report_version:1,own_pct:80,enemy_pct:state===1?90:70,ours:state===1?20:31,theirs:state===1?30:25,badge:i%2?"https://api-assets.clashofclans.com/badges/70/x.png":null,day:null,rounds:null,
  report:i===1?{version:1,state:"warEnded",own:{name:"Testclan",stars:20,destruction:80,used:7,lineup:lineup(PLAYERS)},enemy:{name:"Gegner 1",stars:30,destruction:90,used:20,lineup:[{tag:"#QG2",name:"Feind Eins <i>",th:16,position:1},{tag:"#QG8",name:"Feind Zwei",th:15,position:2}]},
   orders:{"#PL2":[1,5],"#PY8":[2,6]},defenses:[{attacker:"#QG2",defender:"#PL2",stars:3,destruction:100,order:3},{attacker:"#QG8",defender:"#PY8",stars:2,destruction:71,order:4}],slots:2,ownBalanced:true,enemyLogComplete:false}:null};
});
const SEASON="2026-12";
const clans=[[OWN,"Testclan"],["#PLQ","Zweiter"],["#YRG","Dritter"],["#CUV","Vierter"],["#JRC","Fünfter"],["#GQ2","Sechster"]];
// circle method: six teams, five rounds, every pair once
const rounds=(()=>{const t=clans.map(c=>c[0]);const out=[];for(let d=0;d<5;d++){const pairs=[];for(let i=0;i<3;i++)pairs.push([t[i],t[5-i]]);out.push(pairs);t.splice(1,0,t.pop());}return out})();
const nameOf=tag=>clans.find(c=>c[0]===tag)[1];
const side=(tag,stars,pct)=>({tag,name:nameOf(tag),stars,destructionPercentage:pct});
const groupRounds=rounds.map((pairs,d)=>({day:d+1,matches:pairs.map(([a,b],i)=>({available:true,state:"warEnded",warTag:"#GQ"+CH[d]+CH[i],teamSize:15,clan:side(a,20+d+i,70+i),opponent:side(b,18+d,65+i)}))}));
const cwlWars=groupRounds.map((r,d)=>{const m=r.matches.find(x=>[x.clan.tag,x.opponent.tag].includes(OWN)),home=m.clan.tag===OWN,own=home?m.clan:m.opponent,enemy=home?m.opponent:m.clan;
 return {clan_id:"c1",war_key:"cwl:"+m.warTag,war_type:"cwl",started_at:new Date(Date.UTC(2026,11,1+d,12)).toISOString(),team_size:15,opponent_tag:enemy.tag,opponent_name:enemy.name,source:"api",roster_tags:PLAYERS.map(p=>p[0]),finalized:true,updated_at:"2026-12-0"+(1+d)+"T20:00:00Z",missed_log_complete:true,source_clash_tag:OWN,
  end_time:new Date(Date.UTC(2026,11,2+d,12)).toISOString(),war_state:"warEnded",result:null,report_version:1,own_pct:own.destructionPercentage,enemy_pct:enemy.destructionPercentage,ours:own.stars,theirs:enemy.stars,badge:null,day:d+1,rounds:null,report:null}});
const groupRow={clan_id:"c1",season:SEASON,clan_tag:OWN,updated_at:"2026-12-06T10:00:00Z",group_json:{season:SEASON,clanTag:OWN,clans:clans.map(([tag,name])=>({tag,name})),rounds:groupRounds}};
const attacks=[...normalWars,...cwlWars].flatMap((w,i)=>PLAYERS.flatMap(([tag,name],j)=>Array.from({length:w.war_type==="cwl"?1:2},(_,k)=>({clan_id:"c1",war_key:w.war_key,attacker_tag:tag,attacker_name:name,attacker_th:17,defender_tag:"#Y"+CH[j]+CH[k],defender_name:"Rival "+j,defender_th:j%2?17:18,stars:(i+j+k)%4===0?3:2,destruction:(i+j+k)%4===0?100:80,attack_order:k+1}))));
const missed=[{clan_id:"c1",war_key:"w1",player_tag:"#PY8",player_name:"Bravo",missed_count:1}];
const summary=(o={})=>({seasonId:"1796014800",groupTag:"#Q9QL",source:"leaguegroup",phase:"finished",name:"Alpha",tierName:"Legend League III",tierId:105000034,mode:"legend_modified",placement:29,totalTrophies:1014,townHallLevel:17,
 attack:{count:24,limit:24,complete:true,hasLog:true,trophies:729,tripleRate:8/24,averageStars:2.2,averageDestruction:88},defense:{count:22,limit:24,complete:true,hasLog:true,trophies:285,tripleRate:3/22,averageStars:2.1,averageDestruction:84},...o});
const RANKED=PLAYERS.slice(0,3).map(([tag,name],i)=>({player_tag:tag,active:false,observed_at:"2026-12-01T10:00:00Z",summary:summary({name,totalTrophies:1100-i*40})}));
const world=(extraWars=[])=>({
 session:{user:{id:"u1",email:"u1@example.invalid"}},
 users:[{id:"u1",email:"u1@example.invalid",password:"geheim123"}],
 db:{
  cwl_clans:[{id:"c1",name:"Testclan",clash_tag:OWN,owner_user_id:"u9"}],
  cwl_clan_memberships:[{clan_id:"c1",user_id:"u1",role:"owner",display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"}],
  cwl_cloud_profiles:[{clan_id:"c1",revision:1,profile_json:{id:"p1",name:"Testclan",config:{slots:15,days:7},members:PLAYERS.map(([tag,name],i)=>({id:"m"+i,name,tag,townHall:17,active:true}))}}],
  cwl_stat_wars:[...normalWars,...cwlWars,...extraWars],cwl_stat_attacks:attacks,cwl_stat_missed:missed,cwl_group_archives:[groupRow],cwl_stat_collector_status:[],
  cwl_own_lineup_archives:[],cwl_change_events:[],cwl_plan_review_state:[],cwl_plan_suggestions:[],cwl_clan_presence:[],cwl_clan_invites:[],cwl_access_blocks:[]}
});
async function open(browser,port,extraWars=[]){
 const ctx=await browser.newContext({viewport:{width:390,height:844}});
 const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
 await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());
 await fake.install(page,world(extraWars));
 await page.addInitScript(({RANKED,SYNC})=>{
  const t=setInterval(()=>{if(!window.__FAKE)return;clearInterval(t);
   window.__FAKE.rpc.cwl_ranked_overview=()=>({rows:RANKED,seasons:[RANKED[0].summary.seasonId],sync:{last_success_at:SYNC,errors:0}});
   window.__FAKE.rpc.cwl_ranked_player=a=>{const row=RANKED.find(r=>r.player_tag===a.p_player)||RANKED[0];return {history:[row],detail:{...row,attack_rows:[],defense_rows:[]}}};
  },2);
 },{RANKED,SYNC});
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.CWLCloud?.active===true&&window.CWLLegacy?.getProfile?.()?.members?.length>0&&window.CWLCloudStats,null,{timeout:30000});
 await page.evaluate(()=>window.CWLCloudStats.load(false));
 await page.waitForFunction(()=>{const m=window.CWLCloudStats.getModel();return m.ready&&m.wars.length>=17},null,{timeout:30000}).catch(async e=>{throw Error("Statistik nicht geladen: "+JSON.stringify(await page.evaluate(()=>{const m=window.CWLCloudStats.getModel();return {ready:m.ready,loading:m.loading,error:String(m.error),wars:m.wars.length,active:m.active,clanId:m.clanId,errors:window.__errs}}))+" "+page.errors.join("|"))});
 return page;
}
const mountShell=async page=>{await page.addStyleTag({content:css+"body>.app,body>nav.bottomnav{display:none!important}"});await page.evaluate(async()=>{
 const m=await import("./shell-app.mjs?v="+(window.CWLLegacy?.version||"1.74.0")),{createLegacySource}=await import("./shell-legacy-source.mjs?v="+(window.CWLLegacy?.version||"1.74.0"));
 const r=document.createElement("div");r.id="app-shell-root";document.body.append(r);
 window.__planner=await m.mountPlanner(r,{source:createLegacySource(window),expose:true})})};
const S='#app-shell-root ';
const idle=page=>page.evaluate(()=>window.__planner.whenIdle());
const strip=x=>String(x||"").replace(/\s+/g,"").replace(/ⓘ/g,"");
// an appended null/undefined becomes a text node of its own ("null"): none may appear in the page or in any dialog
const noNull=async(page,label)=>assert.equal(await page.evaluate(()=>{for(const root of [document.querySelector("#app-shell-root"),...document.querySelectorAll("dialog.pl-dialog")]){const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode())if(/(^|\s)(null|undefined)(\s|$)|^(null)+$|nullnull/.test(n.data.trim())||/(null|undefined)$/.test(n.data)&&n.data.length<9)return (n.parentElement?.className||"")+" | "+n.data}return ""}),"",label+": Text 'null' im DOM");
const lab=a=>a.map(x=>x.replace(/\s/g," "));

// legacy page: the old panels draw while #view-stats is active
const legacyOpen=async page=>{await page.evaluate(()=>{document.querySelectorAll(".view.active").forEach(e=>e.classList.remove("active"));document.getElementById("view-stats").classList.add("active");window.CWLCloudStats.setSection("history")});
 await page.waitForSelector("#sx-history .sxTabs",{timeout:20000})};
const L={
 tab:(page,key,val)=>page.evaluate(([key,val])=>document.querySelector('#sx-history [data-key="'+key+'"][data-val="'+val+'"]').click(),[key,val]),
 set:(page,field,val)=>page.evaluate(([field,val])=>{const e=document.querySelector('#sx-history [data-field="'+field+'"]');e.value=val;e.dispatchEvent(new Event(e.type==="search"?"input":"change",{bubbles:true}))},[field,val]),
 page:(page,n)=>page.evaluate(n=>document.querySelector('#sx-history footer [data-page="'+n+'"]').click(),n),
 circles:page=>page.evaluate(()=>[...document.querySelectorAll("#sx-history .sxPlot circle[aria-label]")].map(c=>c.getAttribute("aria-label")+"|"+c.dataset.wars)),
 rows:page=>page.evaluate(()=>[...document.querySelectorAll("#sx-history button.sxFocus")].map(b=>b.textContent)),
};
const N={
 tab:async(page,key,val)=>{await page.locator(S+'[data-key="'+key+':'+val+'"]').click();await idle(page)},
 set:async(page,key,val)=>{const el=page.locator(S+'[data-key="hist-'+key+'"]');if(await el.evaluate(e=>e.tagName)==="SELECT")await el.selectOption(String(val));else{await el.fill(String(val));await el.blur()}await idle(page)}, // a number field reports its change on blur (like the old panel): blur explicitly, never rely on a re-render taking the focus away
 circles:page=>page.evaluate(()=>[...document.querySelectorAll("#app-shell-root .pl-statchart circle[aria-label]")].map(c=>c.getAttribute("aria-label")+"|"+c.getAttribute("data-wars"))),
 rows:page=>page.evaluate(()=>[...document.querySelectorAll('#app-shell-root [data-key^="hist-war:"],#app-shell-root [data-key^="hist-run:"]')].map(b=>b.textContent)),
};
const selected=page=>page.evaluate(()=>[...document.querySelectorAll("#app-shell-root .pl-statsel select")].map(s=>s.dataset.key+"="+s.value));

test("Verlauf: Kurve (Kriegsart, Zeitraum, Kennzahl, Gruppierung) nativ = Altpanel, Punkte verweisen auf die Kriege",async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const a=await open(browser,s.address().port);await legacyOpen(a);
  const b=await open(browser,s.address().port);await mountShell(b);await b.evaluate(()=>{location.hash="#/statistik/verlauf"});await b.waitForSelector(S+".pl-statchart circle",{timeout:20000});await idle(b);
  const cmp=async label=>{const l=await L.circles(a),n=await N.circles(b);assert.deepEqual(lab(n),lab(l),label);return n};
  let c=await cmp("Standard");assert.ok(c.length>3,"Punkte vorhanden");await noNull(b,"Kurve");
  assert.equal(await b.locator(S+'[data-key="hist-mode:curve"]').getAttribute("aria-pressed"),"true");
  // Messwerte absolut: erster Punkt der Dreierquote ist ein Prozentwert, keine 0 fuer Unbelegtes
  assert.match(c[0],/CW?L? · .* · \d+(,\d+)? % · \d+ AG/);
  for(const [label,steps] of [
   ["Ø Sterne",[["metric","averageStars"]]],["Angriffe, wöchentlich",[["metric","attacks"],["unit","week"]]],
   ["nur CWL, gesamte Historie, monatlich",[["type","cwl"],["period","all"],["unit","month"],["metric","hitRate"]]],
   ["nur CW, 90 Tage, täglich",[["type","normal"],["period","90"],["unit","day"]]],
   ["Letzte 3 Kriege",[["type","all"],["period","last"]]]]){
   for(const [k,v] of steps){
    if(k==="type"){await L.tab(a,"type",v);await N.tab(b,"hist-type",v)}
    else{await L.set(a,k,v);await N.set(b,k,v)}
   }
   await cmp(label);
  }
  assert.deepEqual((await selected(b)).filter(x=>/period|metric|unit/.test(x)),["hist-period=last","hist-metric=hitRate","hist-unit=day"],"Auswahl bleibt nach dem Neuzeichnen");
  await L.set(a,"limit","3");const lim=b.locator(S+'[data-key="hist-limit"]');await lim.fill("3");await lim.blur();await idle(b);await b.waitForFunction(()=>document.querySelectorAll("#app-shell-root .pl-statchart circle[aria-label]").length<=3,null,{timeout:10000});await cmp("Limit 3");
  assert.ok((await N.circles(b)).length<=3,"höchstens drei Kriege");
  // Skala: Ø Sterne laeuft bis 3, die Hoehe der Punkte folgt dem Wert (Dreierquote bis 100 %)
  await L.set(a,"metric","averageStars");await N.set(b,"metric","averageStars");
  const geo=await b.evaluate(()=>[...document.querySelectorAll("#app-shell-root .pl-statchart circle[aria-label]")].map(c=>[c.getAttribute("aria-label"),+c.getAttribute("cy")]));
  for(const [label,cy] of geo){const y=+label.split(" · ")[2].replace(" ★","").replace(",",".");assert.ok(Math.abs(cy-(16+118*(1-y/3)))<0.2,"Punkt "+label+" liegt bei "+cy)}
  // "Kriege ansehen": wechselt ins Archiv mit der Kriegsart der Kurve
  await L.tab(a,"type","cwl");await N.tab(b,"hist-type","cwl");
  await a.evaluate(()=>[...document.querySelectorAll("#sx-history button")].find(x=>/Kriege ansehen/.test(x.textContent)).click());await b.locator(S+'[data-key="hist-to-archive"]').click();await idle(b);
  assert.equal(await b.locator(S+'[data-key="hist-mode:archive"]').getAttribute("aria-pressed"),"true");assert.equal(await b.locator(S+'[data-key="hist-side:cwl"]').getAttribute("aria-pressed"),"true","Kriegsart der Kurve bestimmt die Seite");
  assert.deepEqual((await N.rows(b)).map(strip),(await L.rows(a)).map(strip));
  await L.tab(a,"mode","curve");await N.tab(b,"hist-mode","curve");await L.tab(a,"type","all");await N.tab(b,"hist-type","all");
  // ein einzelner CWL-Durchgang als Zeitraum gilt nur fuer die Kriegsart CWL: Wechsel der Kriegsart setzt 30 Tage
  const runPeriod=await b.locator(S+'[data-key="hist-period"] option').evaluateAll(o=>o.find(x=>/^CWL /.test(x.textContent))?.value);assert.ok(runPeriod);
  await L.set(a,"period",runPeriod);await N.set(b,"period",runPeriod);await cmp("CWL-Durchgang");
  await L.tab(a,"type","normal");await N.tab(b,"hist-type","normal");await cmp("Kriegsart CW");assert.ok((await selected(b)).includes("hist-period=30"),"Zeitraum zurueck auf 30 Tage");
  await L.tab(a,"type","all");await N.tab(b,"hist-type","all");await L.set(a,"period","30");await N.set(b,"period","30");await L.set(a,"metric","hitRate");await N.set(b,"metric","hitRate");
  // Punkt zeigt die Kriege dahinter; der Link oeffnet den Kriegsbericht
  await b.locator(S+".pl-statchart circle").first().evaluate(e=>e.dispatchEvent(new MouseEvent("click",{bubbles:true})));
  const link=b.locator(S+'[data-key^="chart-war:"]').first();await link.waitFor({timeout:5000});
  assert.match(await b.locator(S+'[data-key="chart-note"]').textContent(),/AG/);
  await link.click();await b.waitForSelector('[data-key="war-report"]',{timeout:15000});
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Kriegsarchiv: Liste, Filter, Seiten, CWL-Saisons nativ = Altpanel; Saison- und Kriegsdialog zeigen dieselben Werte",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const a=await open(browser,s.address().port);await legacyOpen(a);
  const b=await open(browser,s.address().port);await mountShell(b);await b.evaluate(()=>{location.hash="#/statistik/verlauf"});await b.waitForSelector(S+".pl-statchart",{timeout:20000});await idle(b);
  await L.tab(a,"mode","archive");await N.tab(b,"hist-mode","archive");
  const cmp=async label=>{const l=await L.rows(a),n=await N.rows(b);assert.deepEqual(n.map(strip),l.map(strip),label);return n};
  let rows=await cmp("Standard");assert.ok(rows.length>=5,"Kriege gelistet");await noNull(b,"Archiv");
  assert.ok(rows.some(r=>/Sieg/.test(r))&&rows.some(r=>/Niederlage/.test(r)),"Ergebnisse aus Quelle und Bericht");
  assert.ok((await selected(b)).includes("hist-span=30"),"das Archiv startet mit dem Zeitraum der Kurve (30 Tage)");
  await L.set(a,"span","all");await N.set(b,"span","all");await cmp("gesamtes Archiv");
  const pagerText=async()=>(await b.locator(S+'[data-key="hist-pager"]').count())?await b.locator(S+'[data-key="hist-pager"]').textContent():"";
  for(const [k,v] of [["result","win"],["result","loss"],["result",""],["span","30"],["span","90"],["span","all"]]){await L.set(a,k,v);await N.set(b,k,v);rows=await cmp(k+"="+v);
   // absolute: 4 official wins + 4 wins decided by report values; 4 official losses; 7 wars within 30 days (the 8th is 30 days and a few seconds old)
   if(k==="result"&&v==="win")assert.match(await pagerText(),/8 Einträge/);
   if(k==="result"&&v==="loss"){assert.equal(rows.length,4);assert.equal(await pagerText(),"")}
   if(k==="span"&&v==="30")assert.match(await pagerText(),/7 Einträge/);
   if(k==="span"&&v==="90")assert.match(await pagerText(),/12 Einträge/);
  }
  await L.set(a,"search","gegner 1");await N.set(b,"search","gegner 1");rows=await cmp("Suche");assert.equal(rows.length,3,"Gegner 1, 10 und 11");assert.ok(rows.every(r=>/Gegner 1/.test(r)));
  await L.set(a,"search","");await N.set(b,"search","");
  // Seiten
  await cmp("Seite 1");await L.page(a,2);await b.locator(S+'[data-key="hist-next"]').click();await idle(b);await cmp("Seite 2");
  assert.match(await b.locator(S+'[data-key="hist-pager"]').textContent(),/2 \/ 2/);
  // CWL-Saisons
  await L.tab(a,"side","cwl");await N.tab(b,"hist-side","cwl");rows=await cmp("CWL-Saisons");assert.equal(rows.length,1);assert.match(rows[0],/Platz \d · \d+ ★/,"vollständige Gruppe: Endplatz");
  // Saison-Dialog
  const runId=await a.evaluate(()=>document.querySelector("#sx-history [data-run]").dataset.run);
  await a.evaluate(()=>document.querySelector("#sx-history [data-run]").click());await a.waitForSelector("#sx-profile h4");
  await b.locator(S+'[data-key^="hist-run:"]').click();await b.waitForSelector('[data-key="war-season"] [data-key^="season-war:"]');
  const legacyBody=()=>a.evaluate(()=>[...document.querySelector("#sx-profile").children].filter(c=>c.tagName!=="HEADER").map(c=>c.textContent).join(""));
  const shellBody=sel=>b.evaluate(sel=>document.querySelector(sel).textContent,sel);
  assert.equal(strip(await shellBody('[data-key="war-season"]')),strip(await legacyBody()),"Saison");await noNull(b,"Saison");
  assert.match(await shellBody('[data-key="war-season"]'),/Gruppe · Endstand/);assert.equal(await b.locator('[data-key^="season-clan:"]').count(),6);assert.equal(await b.locator('[data-key^="season-war:"]').count(),5);
  // Kriegsbericht aus dem Saison-Dialog (Tag 1): ohne gespeicherten Bericht, Werte aus der Gruppe
  const key="cwl:"+cwlWars[0].war_key.slice(4);
  await a.evaluate(k=>document.querySelector('#sx-profile [data-war="'+k+'"]').click(),key);await a.waitForFunction(()=>!/lädt/.test(document.querySelector("#sx-profile").textContent));
  await b.locator('[data-key="season-war:'+key+'"]').click();await b.waitForSelector('[data-key="war-report"]');await b.waitForFunction(()=>!/lädt/.test(document.querySelector('[data-key="war-report"]').textContent));
  const reportSame=async label=>{const sh=await b.evaluate(()=>{const d=document.querySelector('[data-key="war-report"]').cloneNode(true);const gaps=d.querySelector('[data-key="war-gaps"]');const note=gaps?gaps.textContent.replace(/^Datenlage: /,""):"";gaps?.remove();return {text:d.textContent,gaps:note}});
   const le=await a.evaluate(()=>{const d=document.querySelector("#sx-profile");return {text:[...d.children].filter(c=>c.tagName!=="HEADER").map(c=>c.textContent).join(""),gaps:d.querySelector(".sxInfo")?.dataset.note||""}});
   assert.equal(strip(sh.text),strip(le.text),label);assert.equal(sh.gaps,le.gaps,label+": Datenlage");return sh};
  let r=await reportSame("CWL-Tag Statistik");assert.match(r.gaps,/Kein gespeicherter API-Bericht/);
  await a.evaluate(()=>document.querySelector('#sx-profile [data-key="view"][data-val="line"]').click());await b.locator('[data-key="war-view:line"]').click();await reportSame("CWL-Tag Aufstellung");
  await a.evaluate(()=>document.querySelector('#sx-profile [data-key="view"][data-val="log"]').click());await b.locator('[data-key="war-view:log"]').click();await reportSame("CWL-Tag Kriegslog");
  await b.evaluate(()=>{document.querySelectorAll("dialog.pl-dialog").forEach(d=>d.close())});await a.evaluate(()=>document.querySelector("#sx-profile").close());await a.waitForTimeout(150);
  // Clankrieg mit gespeichertem Bericht (w1): alle Ansichten, Mannschaft und Richtung, Log umkehren
  await L.tab(a,"side","normal");await N.tab(b,"hist-side","normal");await L.set(a,"span","all");await N.set(b,"span","all");
  const openW1=async()=>{ // w1 liegt je nach Seitengroesse auf Seite 1 oder 2
   for(const n of [1,2,3]){const hit=await b.locator(S+'[data-key="hist-war:w1"]').count();if(hit)break;await b.locator(S+'[data-key="hist-next"]').click();await idle(b);}
   await b.locator(S+'[data-key="hist-war:w1"]').click();
   for(let n=1;n<=3;n++){if(await a.evaluate(()=>!!document.querySelector('#sx-history [data-war="w1"]')))break;await L.page(a,n+1)}
   await a.evaluate(()=>document.querySelector('#sx-history [data-war="w1"]').click());
   await b.waitForSelector('[data-key="war-report"]');await a.waitForFunction(()=>!/lädt/.test(document.querySelector("#sx-profile").textContent));await b.waitForFunction(()=>!/lädt/.test(document.querySelector('[data-key="war-report"]').textContent));
  };
  await openW1();
  r=await reportSame("w1 Statistik");await noNull(b,"Bericht");assert.match(r.gaps,/^Gegnerlog nicht abschließend bestätigt\./);assert.match(r.text,/Testclan20 : 30 ★Gegner 1/);
  for(const [view,team,dir,rev] of [["line","own","off"],["line","own","def"],["line","enemy","off"],["line","enemy","def"],["log",null,null,false],["log",null,null,true]]){
   await a.evaluate(v=>document.querySelector('#sx-profile [data-key="view"][data-val="'+v+'"]').click(),view);await b.locator('[data-key="war-view:'+view+'"]').click();
   if(team){await a.evaluate(t=>document.querySelector('#sx-profile [data-key="team"][data-val="'+t+'"]').click(),team);await b.locator('[data-key="war-team:'+team+'"]').click();
    await a.evaluate(t=>document.querySelector('#sx-profile [data-key="direction"][data-val="'+t+'"]').click(),dir);await b.locator('[data-key="war-direction:'+dir+'"]').click()}
   if(rev){await a.evaluate(()=>document.querySelector('#sx-profile [data-action="reverse"]').click());await b.locator('[data-key="war-reverse"]').click()}
   await reportSame("w1 "+[view,team,dir,rev].join("/"));
   if(view==="log"){const first=(await b.locator('[data-key="war-event"]').first().textContent()).replace(/\s+/g," ");assert.match(first,rev?/Nr\. 6/:/Nr\. 1/,"Reihenfolge im Kriegslog (umkehrbar)")}
  }
  // Kriegslog hat mehr Eintraege als eine Seite: Blaettern wie im Altdialog
  await a.evaluate(()=>document.querySelector('#sx-profile footer [data-page="2"]').click());await b.locator('[data-key="war-next"]').first().click();
  await reportSame("w1 Kriegslog Seite 2");assert.match(await b.locator('[data-key="war-pager"]').first().textContent(),/2 \/ 2/);
  // absolut: Spieler mit Verpasst-Eintrag und Verlinkung
  await a.evaluate(()=>{document.querySelector('#sx-profile [data-key="view"][data-val="line"]').click();document.querySelector('#sx-profile [data-key="team"][data-val="own"]').click();document.querySelector('#sx-profile [data-key="direction"][data-val="off"]').click()});
  await b.locator('[data-key="war-view:line"]').click();await b.locator('[data-key="war-team:own"]').click();await b.locator('[data-key="war-direction:off"]').click();
  const line=await b.locator('[data-key="war-report"]').textContent();assert.match(line,/Bravo · RH 16/);assert.match(line.replace(/\s+/g," "),/1 verpasst/);
  assert.ok(await b.locator('[data-key="war-player:#PL2"]').count()>=1,"Mitglied ist ein Link zum Profil");
  await b.locator('[data-key="war-player:#PL2"]').first().click();await b.waitForSelector('[data-key="stats-profile"]');
  assert.equal((await b.locator('dialog.pl-dialog [data-key="profile-sub"]').last().textContent()).includes("#PL2"),true,"Profil aus dem Kriegsbericht");
  await b.evaluate(()=>{document.querySelectorAll("dialog.pl-dialog").forEach(d=>d.close())});
  // Bericht wird gelesen: beide zeigen den Ladehinweis, solange die Abfrage laeuft
  for(const p of [a,b])await p.evaluate(()=>{window.__FAKE.delay={cwl_stat_wars:800}});
  await L.set(a,"search","Gegner 2");await N.set(b,"search","Gegner 2");
  await a.evaluate(()=>document.querySelector('#sx-history [data-war="w2"]').click());await b.locator(S+'[data-key="hist-war:w2"]').click();
  await b.waitForSelector('[data-key="war-report"]');
  assert.match(await b.locator('[data-key="war-head"]').textContent(),/Bericht lädt …/);assert.match(await a.evaluate(()=>document.querySelector("#sx-profile").textContent),/Bericht lädt …/);
  await b.waitForFunction(()=>!/lädt/.test(document.querySelector('[data-key="war-report"]').textContent),null,{timeout:10000});
  for(const p of [a,b])await p.evaluate(()=>{window.__FAKE.delay={}});
  await b.evaluate(()=>document.querySelectorAll("dialog.pl-dialog").forEach(d=>d.close()));await a.evaluate(()=>document.querySelector("#sx-profile").close());await a.waitForTimeout(150);
  // Bericht nicht abrufbar: Stand der Zeile hat sich seit dem Laden geaendert
  for(const p of [a,b])await p.evaluate(()=>{window.__FAKE.db.cwl_stat_wars.find(w=>w.war_key==="w3").updated_at="geaendert"});
  await a.evaluate(()=>document.querySelector("#sx-profile").close());await a.waitForTimeout(150);
  await L.set(a,"search","Gegner 3");await N.set(b,"search","Gegner 3");
  await a.evaluate(()=>document.querySelector('#sx-history [data-war="w3"]').click());await b.locator(S+'[data-key="hist-war:w3"]').click();
  await a.waitForFunction(()=>/nicht abrufbar/.test(document.querySelector("#sx-profile").textContent));await b.waitForSelector('[data-key="war-report"]');await b.waitForFunction(()=>/nicht abrufbar/.test(document.querySelector('[data-key="war-report"]').textContent));
  assert.match(await b.locator('[data-key="war-head"]').textContent(),/Stand nicht abrufbar\. Statistik aktualisieren\./);
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Spielerprofil: Reiter Ranked und Verlauf, Ranked-Block im Überblick, Kriegsbericht aus der Historie, Turnier & Kampflog = Altprofil",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const a=await open(browser,s.address().port);
  const b=await open(browser,s.address().port);await mountShell(b);await b.evaluate(()=>{location.hash="#/statistik/spieler"});await b.waitForSelector(S+'[data-key="open:#PL2"]',{timeout:20000});await idle(b);
  await a.evaluate(()=>{document.querySelectorAll(".view.active").forEach(e=>e.classList.remove("active"));document.getElementById("view-stats").classList.add("active");window.CWLCloudStats.setSection("players")});
  await a.waitForSelector('#sx-players [data-tag="#PL2"]',{timeout:20000});
  await a.evaluate(()=>document.querySelector('#sx-players [data-tag="#PL2"]').click());await a.waitForSelector("#sx-profile [data-key=tab]");
  await b.locator(S+'[data-key="open:#PL2"]').click();await b.waitForSelector('[data-key="stats-profile"]');
  const legacyBody=()=>a.evaluate(()=>[...document.querySelector("#sx-profile").children].filter(c=>c.tagName!=="HEADER").map(c=>c.textContent).join(""));
  const shellText=()=>b.evaluate(()=>document.querySelector('[data-key="stats-profile"]').textContent);
  const tabs=await b.locator('[data-key^="profile-tab:"]').evaluateAll(x=>x.map(e=>e.textContent));assert.deepEqual(tabs,["Überblick","CW & CWL","Spielerform","Ranked","Verlauf"]);
  // Ranked-Reiter
  await a.evaluate(()=>document.querySelector('#sx-profile [data-key="tab"][data-val="ranked"]').click());await b.locator('[data-key="profile-tab:ranked"]').click();
  await b.waitForSelector('[data-key="profile-ranked"] table',{timeout:15000});await noNull(b,"Profil Ranked");
  const ln=await a.evaluate(()=>document.querySelector("#sx-profile").textContent);
  assert.ok(strip(ln).includes(strip(await b.locator('[data-key="profile-ranked"]').textContent())),"Ranked-Zusammenfassung wie im Altprofil");
  const rtext=(await b.locator('[data-key="profile-ranked"]').textContent()).replace(/\s+/g," ");
  assert.match(rtext,/Legenden-Liga III · Legende mit Modifikatoren · ab/);assert.match(rtext,/Abgeschlossen · 1 100 Trophäen · Platz 29|Abgeschlossen · 1\s?100 Trophäen · Platz 29/);assert.match(strip(rtext),/AG2433,33%2,2088DEF2213,64%2,1084/,"Zeilen Angriff und Verteidigung");
  // Verlauf-Reiter (Kurve des Spielers)
  await a.evaluate(()=>document.querySelector('#sx-profile [data-key="tab"][data-val="trend"]').click());await b.locator('[data-key="profile-tab:trend"]').click();await b.waitForSelector('[data-key="stats-profile"] .pl-statchart circle',{timeout:15000});await noNull(b,"Profil Verlauf");
  const lc=await a.evaluate(()=>[...document.querySelectorAll("#sx-profile .sxPlot circle[aria-label]")].map(c=>c.getAttribute("aria-label")+"|"+c.dataset.wars));
  const nc=await b.evaluate(()=>[...document.querySelectorAll('[data-key="stats-profile"] .pl-statchart circle[aria-label]')].map(c=>c.getAttribute("aria-label")+"|"+c.getAttribute("data-wars")));
  assert.deepEqual(lab(nc),lab(lc),"Verlauf des Spielers");assert.ok(nc.length>3);
  for(const [k,v] of [["metric","averageStars"],["unit","week"],["period","all"]]){
   await a.evaluate(([k,v])=>{const e=document.querySelector('#sx-profile [data-field="'+k+'"]');e.value=v;e.dispatchEvent(new Event("change",{bubbles:true}))},[k,v]);
   await b.locator('dialog [data-key="profile-'+k+'"]').selectOption(v);
   const l2=await a.evaluate(()=>[...document.querySelectorAll("#sx-profile .sxPlot circle[aria-label]")].map(c=>c.getAttribute("aria-label")));
   const n2=await b.evaluate(()=>[...document.querySelectorAll('[data-key="stats-profile"] .pl-statchart circle[aria-label]')].map(c=>c.getAttribute("aria-label")));
   assert.deepEqual(lab(n2),lab(l2),"Spieler-Verlauf "+k+"="+v);
  }
  // Überblick: Ranked-Block und Historie mit Kriegsbericht
  await a.evaluate(()=>document.querySelector('#sx-profile [data-key="tab"][data-val="overview"]').click());await b.locator('[data-key="profile-tab:overview"]').click();
  await b.waitForSelector('[data-key="profile-ranked"] table');
  assert.ok(strip(await a.evaluate(()=>document.querySelector("#sx-profile").textContent)).includes(strip(await b.locator('[data-key="profile-ranked"]').textContent())),"Überblick zeigt die Ranked-Zusammenfassung");
  await b.locator('[data-key^="hit:"]').first().click();await b.waitForSelector('[data-key="war-report"]',{timeout:15000});
  assert.match(await b.locator('[data-key="war-head"]').textContent(),/ vs\. /);
  await b.evaluate(()=>{document.querySelectorAll('dialog.pl-dialog [data-key="war-report"]').forEach(x=>x.closest("dialog").close())});
  // Turnier & Kampflog: Shell wechselt zu Ranked und oeffnet das Turnier des Spielers
  await b.locator('[data-key="profile-tab:ranked"]').click();await b.locator('[data-key="profile-to-ranked"]').click();
  await b.waitForFunction(()=>window.__planner.store.get().route==="statistik"&&window.__planner.store.get().sub==="ranked",null,{timeout:10000});
  await b.waitForSelector(S+".pl-rk-head h2",{timeout:15000});assert.equal(await b.locator(S+".pl-rk-head h2").textContent(),"Alpha");
  // Ranked-Liste: Spielername oeffnet das Profil auf Ranked, die Zeile das Turnier
  await b.locator(S+'[data-key="ranked-back"]').click();await idle(b);
  await b.locator(S+'[data-key^="ranked-player:"]').nth(1).click();await b.waitForSelector('[data-key="profile-ranked"] table',{timeout:15000});
  assert.equal(await b.locator('dialog.pl-dialog .pl-dialog-head h2').last().textContent(),"Bravo");
  assert.equal(await b.locator('[data-key="profile-tab:ranked"]').last().getAttribute("aria-selected"),"true");
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

// Unbekanntes bleibt "–" (nie 0): Krieg ohne Ergebnis, Bericht ohne Angriffslog, Gegner ohne Profil-Link. Absolute Erwartungen (Altseite und Shell teilen die Modelle).
const unknownWar=(()=>{const w1=normalWars[1];
 return {...w1,war_key:"wx",started_at:new Date(NOW-3*DAY).toISOString(),end_time:new Date(NOW-3*DAY+86000000).toISOString(),opponent_tag:tg(20),opponent_name:"Unbekannt X",result:null,ours:null,theirs:null,own_pct:null,enemy_pct:null,missed_log_complete:false,
  report:{...w1.report,own:{...w1.report.own,stars:null,destruction:null},enemy:{...w1.report.enemy,name:"Unbekannt X",stars:null,destruction:null},orders:{},defenses:[]}}})();
test("Unbekanntes bleibt – statt 0: Archivzeile ohne Kriegsstand, Bericht ohne Angriffslog, Gegner ohne Profil-Link",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const a=await open(browser,s.address().port,[unknownWar]);await legacyOpen(a);
  const b=await open(browser,s.address().port,[unknownWar]);await mountShell(b);await b.evaluate(()=>{location.hash="#/statistik/verlauf"});await b.waitForSelector(S+".pl-statchart",{timeout:20000});await idle(b);
  await L.tab(a,"mode","archive");await N.tab(b,"hist-mode","archive");await L.set(a,"search","Unbekannt X");await N.set(b,"search","Unbekannt X");
  const rowsB=(await N.rows(b)).map(strip),rowsA=(await L.rows(a)).map(strip);assert.deepEqual(rowsB,rowsA);
  assert.equal(rowsB.length,1);assert.match(rowsB[0],/–:–★/,"unbekannter Kriegsstand als – : – ★");assert.doesNotMatch(rowsB[0],/0:0|Sieg|Niederlage/);
  await a.evaluate(()=>document.querySelector('#sx-history [data-war="wx"]').click());await b.locator(S+'[data-key="hist-war:wx"]').click();
  await b.waitForSelector('[data-key="war-report"]');await a.waitForFunction(()=>!/lädt/.test(document.querySelector("#sx-profile").textContent));await b.waitForFunction(()=>!/lädt/.test(document.querySelector('[data-key="war-report"]').textContent));
  const cells=async()=>b.evaluate(()=>[...document.querySelectorAll('[data-key="war-report"] tr')].map(tr=>[...tr.children].map(c=>c.textContent.replace(/\s+/g," ").trim())));
  let t=await cells();const row=name=>t.find(r=>r[1]===name);
  assert.deepEqual(row("Im Log"),["–","Im Log","–"],"kein Angriffslog: –, nicht 0");
  for(const n of [3,2,1,0])assert.deepEqual(row(n+" ★"),["–",n+" ★","–"],"Sternverteilung ohne Log: –");
  assert.match((await b.locator('[data-key="war-score"]').textContent()).replace(/\s+/g," "),/– : – ★/,"Kriegsstand im Bericht");assert.match(await b.locator('[data-key="war-head"]').textContent(),/Ergebnis nicht erfasst/);
  assert.equal(strip(await b.evaluate(()=>{const d=document.querySelector('[data-key="war-report"]').cloneNode(true);d.querySelector('[data-key="war-gaps"]')?.remove();return d.textContent})),strip(await a.evaluate(()=>[...document.querySelector("#sx-profile").children].filter(c=>c.tagName!=="HEADER").map(c=>c.textContent).join(""))),"Bericht = Altdialog");
  await noNull(b,"Bericht ohne Log");
  // Profil-Links nur fuer erfasste Mitglieder: eigene Spieler ja, Gegner nie
  await b.locator('[data-key="war-view:line"]').click();await b.locator('[data-key="war-team:own"]').click();
  assert.ok(await b.locator('[data-key="war-player:#PL2"]').count()>=1,"eigenes Mitglied verlinkt");
  await b.locator('[data-key="war-team:enemy"]').click();
  assert.ok((await b.locator('[data-key="war-report"]').textContent()).includes("Feind Eins"),"Gegner sichtbar");
  assert.equal(await b.locator('[data-key^="war-player:#QG"]').count(),0,"Gegner ohne Profil-Link");
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

// Bilder fuer die Abnahme (nur mit CWL_SHOT=<Pfadpraefix>): Verlauf, Kriegsarchiv, Kriegsbericht, Saison, Profil Ranked/Verlauf; dunkel/hell, 390/1440/2560 px
test("Bilder: Verlauf, Kriegsarchiv und Dialoge im Rahmen der Shell",{timeout:420000,skip:!process.env.CWL_SHOT},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const b=await open(browser,s.address().port);await mountShell(b);await b.evaluate(()=>{location.hash="#/statistik/verlauf"});await b.waitForSelector(S+".pl-statchart circle",{timeout:20000});await idle(b);
  const shoot=async name=>{for(const [w,h] of [[390,844],[1440,900],[2560,1200]])for(const th of ["dark","light"]){await b.setViewportSize({width:w,height:h});await b.evaluate(t=>{document.documentElement.dataset.theme=t},th);await b.waitForTimeout(250);
   await b.screenshot({path:process.env.CWL_SHOT+"-"+name+"-"+w+"-"+th+".png",fullPage:w===390&&!(await b.locator("dialog[open]").count())})}};
  await shoot("kurve");
  await N.tab(b,"hist-mode","archive");await shoot("archiv");
  await N.tab(b,"hist-side","cwl");await b.locator(S+'[data-key^="hist-run:"]').click();await b.waitForSelector('[data-key="war-season"] [data-key^="season-war:"]');await shoot("saison");
  await b.evaluate(()=>document.querySelectorAll("dialog.pl-dialog").forEach(d=>d.close()));
  await N.tab(b,"hist-side","normal");await N.set(b,"span","all");await N.set(b,"search","Gegner 1");await b.locator(S+'[data-key="hist-war:w1"]').click();await b.waitForSelector('[data-key="war-report"]');await b.waitForFunction(()=>!/lädt/.test(document.querySelector('[data-key="war-report"]').textContent));await shoot("bericht-statistik");
  await b.locator('[data-key="war-view:line"]').click();await shoot("bericht-aufstellung");
  await b.evaluate(()=>document.querySelectorAll("dialog.pl-dialog").forEach(d=>d.close()));
  await b.evaluate(()=>{location.hash="#/statistik/spieler"});await b.waitForSelector(S+'[data-key="open:#PL2"]');await b.locator(S+'[data-key="open:#PL2"]').click();await b.waitForSelector('[data-key="stats-profile"]');
  await b.locator('[data-key="profile-tab:ranked"]').click();await b.waitForSelector('[data-key="profile-ranked"] table');await shoot("profil-ranked");
  await b.locator('[data-key="profile-tab:trend"]').click();await b.waitForSelector('[data-key="stats-profile"] .pl-statchart circle');await shoot("profil-verlauf");
 }finally{await browser.close();s.close()}
});
