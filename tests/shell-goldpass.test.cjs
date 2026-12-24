"use strict";
// CWL-Goldpass und Grind-Verlosung im Rahmen der Shell vs. bestehende Seite: dieselben Ansichtsmodule (cwl-goldpass-view.mjs, cwl-activity-campaign-view.mjs),
// dieselben Anfragen, dieselben Bestaetigungstexte. Die Serverantworten sind feste Testdaten (Stubs auf CWLCloud); es wird nie gegen eine Datenbank oder produktiv gezogen.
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
const OWN="#2PYL",PLAYER="#G9QL",ENEMY="#8PYL";
const snapshot=season=>({season,clanTag:OWN,warCount:5,rounds:[{day:1,available:true,state:"warEnded",warTag:"#2PY0",teamSize:1,
 clan:{tag:OWN,members:[{tag:PLAYER,name:"Spieler A",attacks:[{attackerTag:PLAYER,defenderTag:ENEMY,stars:3,destructionPercentage:100}]}]},opponent:{tag:"#Q9QL",members:[{tag:ENEMY}]}}]});
const world=(role="owner",tag=OWN)=>({
 session:{user:{id:"u1",email:"u1@example.invalid"}},users:[{id:"u1",email:"u1@example.invalid",password:"geheim123"}],
 db:{cwl_clans:[{id:"c1",name:"Testclan",clash_tag:tag,owner_user_id:"u9"},{id:"c2",name:"Zweitclan",clash_tag:"#9GQ2R",owner_user_id:"u9"}],
  cwl_clan_memberships:[{clan_id:"c1",user_id:"u1",role,display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"},{clan_id:"c2",user_id:"u1",role,display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"},{clan_id:"c1",user_id:"u9",role:"owner",display_name:"Chef",joined_at:"2026-01-01T00:00:00Z"}],
  cwl_cloud_profiles:[{clan_id:"c1",revision:1,profile_json:{id:"p1",name:"Testclan",config:{slots:15,days:7},members:[],cwlLive:snapshot("2026-11"),archives:[]}},{clan_id:"c2",revision:1,profile_json:{id:"p2",name:"Zweitclan",config:{slots:15,days:7},members:[],archives:[]}}],
  cwl_group_archives:[],cwl_own_lineup_archives:[],cwl_change_events:[],cwl_plan_review_state:[],cwl_plan_suggestions:[],cwl_clan_presence:[],cwl_clan_invites:[],cwl_access_blocks:[]}
});
async function open(browser,port,w=world()){
 const ctx=await browser.newContext({viewport:{width:1280,height:900}});
 const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
 await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());
 await fake.install(page,w);
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.CWLCloud?.active===true&&window.CWLLegacy?.getProfile?.()?.members!==undefined,null,{timeout:30000});
 await page.evaluate(async()=>{
  const C=window.CWLCloud,core=await import("./cwl-goldpass-core.mjs?v=1.74.0");
  window.__calls={gp:[],camp:[],pub:[],rep:[],seasons:0,created:0};
  // CWL-Goldpass: Serverantwort aus dem Fachkern (gleiche Berechnung wie die Ansicht), Revision 1, Veranstalter bestaetigt, Ergebnisse vollstaendig
  const state={revision:1};
  C.goldpassSeasons=async()=>{__calls.seasons++;return []};
  C.goldpassRequest=async r=>{
   __calls.gp.push({action:r.action,season:r.season,expectedRevision:r.expectedRevision,expectedWitness:r.expectedWitness,clanId:r.context?.clanId});
   if(r.action==="draw")throw Error("already_drawn");
   const ev={...core.collectRaffleEvidence(window.CWLLegacy.getProfile().cwlLive,r.context.clanTag),complete:true};
   const rules=core.normalizeRaffleRules(r.rules||core.DEFAULT_RAFFLE_RULES);
   if(r.action==="save")state.revision++;
   return {revision:state.revision,rules,eligibility:{},evidence:ev,preview:core.rafflePreview(ev,rules,{}),witness:"w"+state.revision,organizerConfirmed:true};
  };
  // Grind: eine abgelaufene Verlosung, bereit zur Ziehung
  const saved={id:"k1",title:"Dezember-Grind",start:"2026-11-01",end:"2026-12-10",rules:[{metric:"cwStars",minimum:21}],decisions:{},revision:1};
  const response=()=>({...saved,today:"2026-12-20",rows:[{tag:"#G9QL",name:"Spieler A",discord:true,status:"qualified",checks:saved.rules.map(x=>({metric:x.metric,minimum:x.minimum,value:x.minimum,status:"met"}))}],qualified:1,unknown:0,pool:[{tag:"#G9QL",name:"Spieler A"}],ready:true,witness:"fixture-"+saved.revision});
  C.activityCampaignRequest=async r=>{
   __calls.camp.push({action:r.action,id:r.id,witness:r.witness,clanId:r.context?.clanId});
   if(r.action==="capabilities")return {};
   if(r.action==="list")return [saved];
   if(r.action==="draw"){saved.revision++;saved.official={winner:{name:"Spieler A",tag:"#G9QL"},pool:[{name:"Spieler A",tag:"#G9QL"}],ticket:0,rows:[],witness:"fixture"};}
   return response();
  };
  C.activityPublicationRequest=async()=>({});C.activityReportRequest=async()=>({});
 });
 return page;
}
const mountShell=async page=>{await page.addStyleTag({content:css});await page.evaluate(async()=>{
 const m=await import("./shell-app.mjs?v="+(window.CWLLegacy?.version||"1.74.0")),{createLegacySource}=await import("./shell-legacy-source.mjs?v="+(window.CWLLegacy?.version||"1.74.0"));
 const r=document.createElement("div");r.id="app-shell-root";document.body.append(r);
 window.__planner=await m.mountPlanner(r,{source:createLegacySource(window),expose:true})});
 await page.addStyleTag({content:"body>.app,body>nav.bottomnav{display:none!important}"})};
const go=async(page,hash,sel)=>{await page.evaluate(h=>{location.hash=h},hash);await page.waitForSelector("#app-shell-root "+sel,{timeout:15000});await page.evaluate(()=>window.__planner.whenIdle())};
const norm=t=>String(t||"").replace(/\s+/g," ").trim();
const SEL={cwl:{legacy:"#goldpassContent",shell:'#app-shell-root [data-key="raffle:cwl"]'},grind:{legacy:"#activityGoldpassContent",shell:'#app-shell-root [data-key="raffle:grind"]'}};
const text=(page,kind,tab)=>page.evaluate(s=>document.querySelector(s)?.textContent.replace(/\s+/g," ").trim(),SEL[tab][kind]);
const openTab=async(page,kind,tab)=>{
 if(kind==="legacy")await page.evaluate(t=>t==="cwl"?openGoldpassPreview():openActivityGoldpass(),tab);
 else{await mountShell(page);await go(page,"#/clan-tools/goldpass",'[data-key="raffle:cwl"]');if(tab==="grind"){await page.locator('#app-shell-root [data-key="gp-tab:grind"]').click();await page.waitForSelector('#app-shell-root [data-key="raffle:grind"]')}}
};
const waitFor=(page,kind,tab,re)=>page.waitForFunction(({s,re})=>new RegExp(re).test(document.querySelector(s)?.textContent||""),{s:SEL[tab][kind],re},{timeout:20000});
const dialogText=(page)=>page.evaluate(()=>{const b=[...document.querySelectorAll("button")].find(x=>/^(Jetzt offiziell ziehen|Gewinner ziehen)$/.test(x.textContent.trim())&&x.getClientRects().length);if(!b)return null;let e=b;while(e&&!/offiziell verlosen\?|Grind-Verlosung abschließen\?/.test(e.textContent))e=e.parentElement;return e?e.textContent.replace(/\s+/g," ").trim():null});
const clickText=(page,re,scope)=>page.evaluate(({re,scope})=>{const root=scope?document.querySelector(scope):document;const b=[...root.querySelectorAll("button")].find(x=>new RegExp(re).test(x.textContent.trim())&&x.getClientRects().length&&!x.disabled);if(!b)throw Error("kein Knopf "+re);b.click()},{re,scope});

test("Bestaetigungstexte: jeder Text der gemeinsamen Datei steht unveraendert in der bestehenden Seite",()=>{
 const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8"),src=fs.readFileSync(path.join(root,"cwl-goldpass-confirms.mjs"),"utf8");
 const lits=[...src.matchAll(/"((?:[^"\\]|\\.)+)"/g)].map(m=>m[1]).filter(t=>t.length>=14&&!/^import|^\.\//.test(t));
 assert.ok(lits.length>=20,"Texte gefunden: "+lits.length);
 for(const t of lits)assert.ok(html.includes(t),"fehlt in cloud-app.html: "+t);
});

test("Bestaetigungsdialoge: Text, Titel, Knopf, Gefahrenmarke UND eingesetzte Namen/Zahlen gleich wie die Inline-Fassung der Seite (Review-8-P2)",async()=>{
 const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8");
 const mod=await import(require("node:url").pathToFileURL(path.join(root,"cwl-goldpass-confirms.mjs")).href);
 const record=()=>{const calls=[];return{calls,confirm:(message,options)=>{calls.push([message,options]);return true}}};
 // Inline-Fassung der Grind-Dialoge: Quelltext zwischen confirmPublication und dem Ende von confirmDraw, mit aufzeichnendem confirmInline ausgefuehrt
 const a=html.indexOf("confirmPublication:(action,campaign)=>confirmInline("),b=html.indexOf("confirmDraw:campaign=>confirmInline(",a),end=html.indexOf("danger:true})",b)+"danger:true})".length;
 assert.ok(a>0&&b>a&&end>b);
 const g=html.indexOf("confirmDraw:({season,total,participants})=>confirmInline("),gEnd=html.indexOf("danger:true})",g)+"danger:true})".length;
 assert.ok(g>0&&gEnd>g&&gEnd<a);
 const rl=record(),rs=record();
 const legacy=new Function("confirmInline","return {"+html.slice(a,end)+"}")(rl.confirm),legacyGp=new Function("confirmInline","return {"+html.slice(g,gEnd)+"}")(rl.confirm);
 const shared=mod.campaignConfirmations(rs.confirm),sharedGp={confirmDraw:mod.goldpassDrawConfirmation(rs.confirm)};
 const A={title:"Dezember-Grind „Test“ & Co.",qualified:7,unknown:3,official:{winner:{name:"Erst Gewinner"}},replacementDraws:[{winner:{name:"Zweit Ersatz"}},{winner:{name:"Dritt Ersatz"}}]};
 const B={title:"Zweiter Grind",qualified:0,official:{winner:{name:"Nur Erst"}}};
 const C={title:"Dritter",qualified:1,unknown:0,official:{winner:{name:"Gewinner C"}},replacementDraws:[]};
 const receipt={winner:{name:"Verfallene Person"}};
 const plan=[["confirmPublication",["publish",A]],["confirmPublication",["withdraw",B]],["confirmHandover",[A]],["confirmHandover",[B]],["confirmHandover",[C]],
  ["confirmWinnerReview",[A,true]],["confirmWinnerReview",[A,false]],["confirmWinnerReview",[B,true]],["confirmWinnerReview",[C,false]],
  ["confirmConfirmedReview",[A]],["confirmConfirmedReview",[B]],["confirmConfirmedReview",[C]],["confirmEmpty",[]],["confirmUnawarded",[]],
  ["confirmReplacement",[A,receipt]],["confirmReplacement",[B,{winner:{name:"Zahl 1 & <b>"}}]],["confirmDelete",[A]],["confirmDelete",[B]],["confirmDraw",[A]],["confirmDraw",[B]]];
 for(const [name,args] of plan){assert.equal(typeof legacy[name],"function",name);assert.equal(typeof shared[name],"function",name);legacy[name](...args);shared[name](...args)}
 legacyGp.confirmDraw({season:"2026-11",total:42,participants:7});sharedGp.confirmDraw({season:"2026-11",total:42,participants:7});
 legacyGp.confirmDraw({season:"2026-12",total:0,participants:0});sharedGp.confirmDraw({season:"2026-12",total:0,participants:0});
 assert.equal(rl.calls.length,plan.length+2);
 assert.deepEqual(rs.calls,rl.calls,"jeder Dialog: Nachricht und alle Optionen gleich");
 // die Fixtures kommen wirklich in den Texten vor (kein leerer Vergleich)
 const all=rs.calls.map(c=>c[0]+"|"+c[1].title).join("\n");
 for(const t of ["Dritt Ersatz","Verfallene Person","Gewinner C","Nur Erst","Es werden 3 offene Teilnahmen","Es werden 0 offene Teilnahmen","7 qualifizierte Teilnehmer","2026-11 · 7 zugelassene Teilnehmer · 42 Lose","Dezember-Grind „Test“ & Co. löschen?"])assert.ok(all.includes(t),"fehlt: "+t);
 assert.ok(!all.includes("Zweit Ersatz"),"nur die letzte Ersatzziehung wird genannt");
});

test("CWL-Goldpass: gleiche Anzeige, gleiche Anfragen und gleicher Bestaetigungstext wie die bestehende Seite; Abbrechen zieht nicht",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const seen={};
  for(const kind of ["legacy","shell"]){
   const page=await open(browser,s.address().port);await openTab(page,kind,"cwl");
   await waitFor(page,kind,"cwl","Lose insgesamt");
   const r={view:await text(page,kind,"cwl")};
   await clickText(page,"^Offiziell ziehen$",SEL.cwl[kind]);
   await page.waitForFunction(()=>[...document.querySelectorAll("button")].some(b=>/^Jetzt offiziell ziehen$/.test(b.textContent.trim())&&b.getClientRects().length));
   r.dialog=await dialogText(page);
   await clickText(page,"^Abbrechen$");await page.waitForTimeout(300);
   r.afterCancel=await page.evaluate(()=>window.__calls.gp.map(x=>x.action));
   await clickText(page,"^Offiziell ziehen$",SEL.cwl[kind]);
   await page.waitForFunction(()=>[...document.querySelectorAll("button")].some(b=>/^Jetzt offiziell ziehen$/.test(b.textContent.trim())&&b.getClientRects().length));
   await clickText(page,"^Jetzt offiziell ziehen$");
   await page.waitForFunction(()=>window.__calls.gp.some(x=>x.action==="draw"));
   await waitFor(page,kind,"cwl","bereits eine Ziehung");
   r.calls=await page.evaluate(()=>window.__calls.gp);r.after=await text(page,kind,"cwl");
   assert.deepEqual(page.errors,[],kind);seen[kind]=r;await page.context().close();
  }
  assert.deepEqual(seen.shell.calls,seen.legacy.calls,"gleiche Anfragen in gleicher Reihenfolge");
  assert.equal(seen.shell.view,seen.legacy.view);assert.equal(seen.shell.after,seen.legacy.after);
  assert.deepEqual(seen.shell.afterCancel,seen.legacy.afterCancel);assert.ok(!seen.shell.afterCancel.includes("draw"),"Abbrechen loest keine Ziehung aus");
  assert.match(seen.shell.dialog,/Goldpass offiziell verlosen\?.*2026-11 · 1 zugelassene Teilnehmer · \d+ Lose\. Der Server speichert den Gewinner und die Regeln dauerhaft\. Eine zweite Ziehung dieser Saison ist nicht möglich\./);
  const gpMsg="2026-11 · 1 zugelassene Teilnehmer · 3 Lose. Der Server speichert den Gewinner und die Regeln dauerhaft. Eine zweite Ziehung dieser Saison ist nicht möglich.";
  for(const k of ["legacy","shell"]){assert.ok(seen[k].dialog.includes(gpMsg),k+" Text");assert.ok(seen[k].dialog.includes("Goldpass offiziell verlosen?")&&seen[k].dialog.includes("Jetzt offiziell ziehen"),k+" Titel/Knopf")}
  assert.equal(seen.shell.calls[0].action,"read");assert.equal(seen.shell.calls.at(-1).action,"draw");assert.equal(seen.shell.calls.at(-1).expectedWitness,"w1");
  assert.equal(seen.shell.calls.filter(x=>x.action==="draw").length,1,"genau eine (Stub-)Ziehung nach Bestaetigung");
  assert.ok(seen.shell.calls.every(x=>x.clanId==="c1"));
 }finally{await browser.close();s.close()}
});

test("Grind-Verlosung: gleiche Anzeige, gleiche Anfragen und gleicher Bestaetigungstext wie die bestehende Seite; Abbrechen zieht nicht",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const seen={};
  for(const kind of ["legacy","shell"]){
   const page=await open(browser,s.address().port);await openTab(page,kind,"grind");
   await waitFor(page,kind,"grind","Dezember-Grind");
   await page.selectOption(SEL.grind[kind]+" .grind-saved-picker","k1");
   await page.waitForFunction(()=>[...document.querySelectorAll("button")].some(b=>b.textContent.trim()==="Teilnehmer & Ziehung"&&b.getClientRects().length),null,{timeout:20000});
   await clickText(page,"^Teilnehmer & Ziehung$",SEL.grind[kind]);
   await page.waitForFunction(()=>[...document.querySelectorAll("button")].some(b=>b.textContent.trim()==="Gewinner offiziell ziehen"&&b.getClientRects().length&&!b.disabled),null,{timeout:20000});
   const r={view:await text(page,kind,"grind")};
   await clickText(page,"^Gewinner offiziell ziehen$",SEL.grind[kind]);
   await page.waitForFunction(()=>[...document.querySelectorAll("button")].some(b=>b.textContent.trim()==="Gewinner ziehen"&&b.getClientRects().length));
   r.dialog=await dialogText(page);
   await clickText(page,"^Abbrechen$");await page.waitForTimeout(300);
   r.afterCancel=await page.evaluate(()=>window.__calls.camp.map(x=>x.action));
   await clickText(page,"^Gewinner offiziell ziehen$",SEL.grind[kind]);
   await page.waitForFunction(()=>[...document.querySelectorAll("button")].some(b=>b.textContent.trim()==="Gewinner ziehen"&&b.getClientRects().length));
   await clickText(page,"^Gewinner ziehen$");
   await page.waitForFunction(()=>window.__calls.camp.some(x=>x.action==="draw"));
   await waitFor(page,kind,"grind","OFFIZIELLES ERGEBNIS");
   r.calls=await page.evaluate(()=>window.__calls.camp);r.after=await text(page,kind,"grind");
   assert.deepEqual(page.errors,[],kind);seen[kind]=r;await page.context().close();
  }
  assert.equal(seen.shell.view,seen.legacy.view);assert.equal(seen.shell.after,seen.legacy.after);
  assert.deepEqual(seen.shell.calls,seen.legacy.calls);assert.deepEqual(seen.shell.afterCancel,seen.legacy.afterCancel);
  assert.ok(!seen.shell.afterCancel.includes("draw"),"Abbrechen loest keine Ziehung aus");
  for(const k of ["legacy","shell"]){assert.ok(seen[k].dialog.includes("Dezember-Grind · 1 qualifizierte Teilnehmer. Der Gewinner wird einmalig und dauerhaft gespeichert."),k+" Text");assert.ok(seen[k].dialog.includes("Grind-Verlosung abschließen?")&&seen[k].dialog.includes("Gewinner ziehen"),k+" Titel/Knopf")}
  assert.match(seen.shell.dialog,/Dezember-Grind · 1 qualifizierte Teilnehmer\. Der Gewinner wird einmalig und dauerhaft gespeichert\./);
  assert.equal(seen.shell.calls.filter(x=>x.action==="draw").length,1);assert.equal(seen.shell.calls.find(x=>x.action==="draw").witness,"fixture-1");
 }finally{await browser.close();s.close()}
});

test("Zugriff und Clanwechsel: nur Clanfuehrer mit Clash-Clan; beim Wechsel verschwindet die Ansicht des alten Clans und es wird neu geladen",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  for(const [role,tag] of [["editor",OWN],["owner",null]]){
   const page=await open(browser,s.address().port,world(role,tag));await mountShell(page);
   for(const tab of ["cwl","grind"]){
    await go(page,"#/clan-tools/goldpass",'[data-key="gp-tab:cwl"]');
    if(tab==="grind"){await page.locator('#app-shell-root [data-key="gp-tab:grind"]').click();await page.evaluate(()=>window.__planner.whenIdle())}
    assert.equal(await page.locator('#app-shell-root [data-key="raffle-unavailable"]').count(),1,role+" "+tag+" "+tab);
   }
   const c=await page.evaluate(()=>window.__calls);assert.deepEqual([c.gp.length,c.camp.length],[0,0],"nichts wird angefragt");
   assert.deepEqual(page.errors,[]);await page.context().close();
  }
  const page=await open(browser,s.address().port);await mountShell(page);await go(page,"#/clan-tools/goldpass",'[data-key="raffle:cwl"]');
  await waitFor(page,"shell","cwl","Lose insgesamt");
  const before=await page.evaluate(()=>window.__calls.gp.length);
  await page.evaluate(()=>{const C=window.CWLCloud;C.getActiveClanId=()=>"c2";C.getActiveClanTag=()=>"#9GQ2R";});
  await page.evaluate(()=>window.__planner.whenIdle());await page.evaluate(()=>window.__planner.whenIdle());
  await page.waitForTimeout(500);
  const t=await text(page,"shell","cwl");
  assert.doesNotMatch(t||"",/Lose insgesamt|Spieler A|2026-11/,"nichts vom alten Clan sichtbar");
  assert.match(t||"",/Noch keine CWL-Saison vorhanden|wird geladen/,"neue Ansicht fuer den neuen Clan");
  assert.ok(before>=1);assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Spaet fertige Ansicht des alten Clans: wird verworfen, es entsteht genau eine Ansicht fuer den neuen Clan",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const page=await open(browser,s.address().port);
  await page.evaluate(()=>{const e=window.CWLCloud.embed,orig=e.goldpass.bind(e);let n=0;window.__gate=new Promise(r=>{window.__open=r});
   e.goldpass=async o=>{n++;__calls.created=n;if(n===1)await window.__gate;return orig(o)}});
  await mountShell(page);await go(page,"#/clan-tools/goldpass",'[data-key="raffle:cwl"]');
  assert.match(await text(page,"shell","cwl"),/Vorschau wird geladen/);
  await page.evaluate(()=>{const C=window.CWLCloud;C.getActiveClanId=()=>"c2";C.getActiveClanTag=()=>"#9GQ2R"});
  await page.evaluate(()=>window.__planner.whenIdle());
  await page.waitForFunction(()=>window.__calls.created===2,null,{timeout:10000});await page.waitForTimeout(500);
  const afterNew=await page.evaluate(()=>window.__calls.seasons);
  await page.evaluate(()=>window.__open());await page.waitForTimeout(800);
  assert.equal(await page.evaluate(()=>window.__calls.seasons),afterNew,"die spaete Ansicht des alten Clans wird nicht geoeffnet");
  assert.equal(afterNew,1,"genau eine geoeffnete Ansicht fuer den neuen Clan");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Bilder: Goldpass und Grind im Rahmen der Shell",{timeout:300000,skip:!process.env.CWL_SHOT},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const page=await open(browser,s.address().port);await openTab(page,"shell","cwl");await waitFor(page,"shell","cwl","Lose insgesamt");
  const shot=async name=>{for(const [w,h] of [[390,844],[1440,900],[2560,1200]])for(const th of ["dark","light"]){await page.setViewportSize({width:w,height:h});await page.evaluate(t=>{document.documentElement.dataset.theme=t},th);await page.waitForTimeout(250);await page.screenshot({path:process.env.CWL_SHOT+"-"+name+"-"+w+"-"+th+".png",fullPage:w===390})}};
  await shot("goldpass");
  await page.locator('#app-shell-root [data-key="gp-tab:grind"]').click();await waitFor(page,"shell","grind","Dezember-Grind");await shot("grind");
 }finally{await browser.close();s.close()}
});
