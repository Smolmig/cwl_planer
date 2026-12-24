"use strict";
// Clash-Abgleich im Kader der Shell vs. bestehende Seite: Vergleich, Unterschiede, Entscheidungen bei laufender Aufstellung, Uebernehmen,
// Fehlerfall, Notfallbearbeitung, wieder aktivierter automatischer Abgleich. Dieselben Funktionen auf den Knoten der Shell.
// Serverantworten sind feste Testdaten (fake-supabase, Edge-Funktion simuliert); nie gegen eine echte Datenbank oder die Clash-API.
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
const TAGS={1:"#PYLQ",2:"#PYLG",3:"#PYLR",4:"#PYLC"};
const member=(i,extra={})=>({id:"m"+i,name:"Spieler "+i,playerTag:TAGS[i],cocOrder:i-1,townHall:15,participating:true,fixed:false,statuses:Array(7).fill("auto"),threeStar:"unknown",priority:0,...extra});
const profile=()=>({id:"p1",name:"Testclan",config:{slots:15,days:7},members:[...[1,2,3,4].map(i=>member(i)),...Array.from({length:11},(_,k)=>({id:"x"+k,name:"Ohne Tag "+k,cocOrder:10+k,townHall:15,participating:true,fixed:false,statuses:Array(7).fill("auto"),threeStar:"unknown",priority:0}))],archives:[],locks:Array.from({length:7},()=>({locked:false,lineup:[]})),
 // laufende CWL-Planung (Lebenszyklus "planning"), sonst gelten Austritte nicht als kritisch
 cwlLive:{clanTag:OWN,season:"2026-12",rounds:[],warCount:7}});
// Clash: Spieler 3 ist ausgetreten (steht in der Aufstellung), Spieler 1 hat neuen Namen, Spieler 2 neues Rathaus, "Neuling" ist neu.
const ROSTER={ok:true,members:[{tag:"#PYLQ",name:"Spieler 1 Neu",townHallLevel:15},{tag:"#PYLG",name:"Spieler 2",townHallLevel:16},{tag:"#PYLC",name:"Spieler 4",townHallLevel:15},{tag:"#PYLU",name:"Neuling",townHallLevel:14}]};
const world=(role="owner",tag=OWN)=>({
 session:{user:{id:"u1",email:"u1@example.invalid"}},users:[{id:"u1",email:"u1@example.invalid",password:"geheim123"}],
 db:{cwl_clans:[{id:"c1",name:"Testclan",clash_tag:tag,owner_user_id:"u9"}],
  cwl_clan_memberships:[{clan_id:"c1",user_id:"u1",role,display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"},{clan_id:"c1",user_id:"u9",role:"owner",display_name:"Chef",joined_at:"2026-01-01T00:00:00Z"}],
  cwl_cloud_profiles:[{clan_id:"c1",revision:3,profile_json:profile()}],cwl_profile_snapshots:[],
  cwl_group_archives:[],cwl_own_lineup_archives:[],cwl_change_events:[],cwl_plan_review_state:[],cwl_plan_suggestions:[],cwl_clan_presence:[],cwl_clan_invites:[],cwl_access_blocks:[]}
});
async function newPage(browser,port,w,{autoOff=true,roster=ROSTER}={}){
 const ctx=await browser.newContext({viewport:{width:1280,height:1000},acceptDownloads:true});
 const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
 await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());
 await fake.install(page,w);
 await page.addInitScript(({autoOff,roster})=>{window.__FAKE=window.__FAKE||{};if(autoOff)try{localStorage.setItem("cwl_auto_roster_c1","off")}catch{}
  window.__ROSTER=roster;
  const t=setInterval(()=>{if(window.__FAKE){window.__FAKE.fn={"coc-clan-members":()=>window.__ROSTER};clearInterval(t)}},5)},{autoOff,roster});
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
 return page;
}
const openCloud=async(browser,port,w,o)=>{const page=await newPage(browser,port,w,o);
 await page.waitForFunction(()=>window.CWLCloud?.active===true&&window.CWLLegacy?.getProfile?.()?.members?.length>0&&window.__FAKE?.fn,null,{timeout:30000});return page};
const mountShell=async page=>{await page.addStyleTag({content:css});await page.evaluate(async()=>{
 const m=await import("./shell-app.mjs?v="+(window.CWLLegacy?.version||"1.74.0")),{createLegacySource}=await import("./shell-legacy-source.mjs?v="+(window.CWLLegacy?.version||"1.74.0"));
 const r=document.createElement("div");r.id="app-shell-root";document.body.append(r);
 window.__planner=await m.mountPlanner(r,{source:createLegacySource(window),expose:true})});
 await page.addStyleTag({content:"body>.app,body>nav.bottomnav{display:none!important}"})};
const idle=page=>page.evaluate(()=>window.__planner.whenIdle());
const go=async(page,hash,sel)=>{await page.evaluate(h=>{location.hash=h},hash);await page.waitForSelector("#app-shell-root "+sel,{timeout:15000});await idle(page)};
const norm=t=>String(t||"").replace(/\s+/g,"");
const S='#app-shell-root ';
const key=k=>S+'[data-key="'+k+'"]';
const bare=k=>'[data-key="'+k+'"]';
const ask=async(page,button)=>{await page.waitForSelector('[data-key="ask:'+button+'"]',{timeout:10000});await page.locator('[data-key="ask:'+button+'"]').click();await idle(page)};
const autoAnswer=(page,value)=>page.evaluate(value=>{window.__asked=[];window.CWLShellDialogs={ask:async o=>{window.__asked.push({title:o.title,message:o.message});return{value,input:o.inputValue??""}}}},value);
const snap=page=>page.evaluate(()=>({members:state.members.map(({id,...m})=>m),archived:state.archivedMembers.map(({id,...m})=>m),manual:state.cocManualEmergency?{...state.cocManualEmergency,since:undefined}:null}));
const stored=page=>page.evaluate(()=>window.__FAKE.db.cwl_cloud_profiles.find(p=>p.clan_id==="c1").profile_json.members.map(m=>[m.name,m.playerTag,m.townHall,m.participating,m.cocSyncState||""]));
const wait=(page,fn,arg)=>page.waitForFunction(fn,arg,{timeout:15000});

test("Texte: Beschriftungen des Clash-Abgleichs stehen unveraendert in der bestehenden Seite",()=>{
 const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8").replace(/<[^>]+>/g,tag=>[...tag.matchAll(/(?:placeholder|aria-label|title)="([^"]*)"/g)].map(m=>" "+m[1]+" ").join("")).replace(/&amp;/g,"&").replace(/\s+/g," "),
  src=fs.readFileSync(path.join(root,"planner-ui/components/roster-panel.mjs"),"utf8"),sync=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8").replace(/\s+/g," ");
 const block=src.slice(src.indexOf("export const ROSTER_COPY"),src.indexOf("let slot"));
 const lits=[...block.matchAll(/:\s*"((?:[^"\\]|\\.)+)"/g)].map(m=>m[1].replace(/\\"/g,'"')).filter(t=>t.length>=12);
 assert.ok(lits.length>=6,"Texte gefunden: "+lits.length);
 for(const t of lits)assert.ok(html.includes(t)||sync.includes(t),"fehlt in der bestehenden Seite: "+t);
});

test("Vergleich und Uebernehmen: gleiche Unterschiede, gleiche Entscheidungen, gleiches Ergebnis wie auf der bestehenden Seite",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port;
  const legacy=await openCloud(browser,port,world("owner"));
  await legacy.evaluate(()=>document.getElementById("cloudMembersSyncBtn").click());
  await wait(legacy,()=>/Mitglieder geprüft/.test(document.getElementById("cloudRosterStatus").textContent));
  const legacyView=await legacy.evaluate(()=>({status:document.getElementById("cloudRosterStatus").textContent,diff:document.getElementById("cloudRosterDiff").innerText,warn:document.getElementById("cloudDepartedWarnings").innerText,
   applyVisible:!document.getElementById("cloudApplyRoster").hidden,warnVisible:!document.getElementById("cloudDepartedWarnings").hidden,
   choices:[...document.querySelectorAll("#cloudDepartedWarnings .cloud-missing-choice")].map(s=>[...s.options].map(o=>o.textContent))}));
  assert.equal(legacyView.warnVisible,true,"Spieler 3 steht in der Aufstellung: Entscheidung noetig");
  assert.equal(legacyView.applyVisible,true);
  // bestehende Seite: ohne Entscheidung abgelehnt, dann entscheiden und uebernehmen
  await legacy.evaluate(()=>document.getElementById("cloudApplyRoster").click());await legacy.waitForTimeout(400);
  const legacyRefusedStored=await stored(legacy);
  assert.ok(!legacyRefusedStored.some(r=>r[0]==="Neuling"),"ohne Entscheidung wird nichts uebernommen (bestehende Seite)");
  await legacy.evaluate(()=>{const sel=document.querySelector("#cloudDepartedWarnings .cloud-missing-choice");sel.value="remove";document.getElementById("cloudApplyRoster").click()});
  await wait(legacy,()=>window.__FAKE.db.cwl_cloud_profiles[0].profile_json.members.some(m=>m.name==="Neuling"));
  await legacy.waitForTimeout(500);
  const expected=await snap(legacy),expectedStored=await stored(legacy);
  // Shell
  const shell=await openCloud(browser,port,world("owner"));await mountShell(shell);await go(shell,"#/kader",bare("roster-sync"));
  assert.equal(await shell.locator(key("roster-compare")).isVisible(),false,"Vergleich erst nach dem Abruf");
  await shell.locator(key("roster-sync")).click();
  await wait(shell,()=>/Mitglieder geprüft/.test(document.querySelector('#app-shell-root [data-key="roster-status"]').textContent));
  assert.equal(norm(await shell.locator(key("roster-status")).textContent()),norm(legacyView.status),"gleiche Statuszeile");
  assert.equal(norm(await shell.locator(key("roster-diff")).evaluate(e=>e.innerText)),norm(legacyView.diff),"gleiche Unterschiede");
  assert.equal(norm(await shell.locator(key("roster-warn")).evaluate(e=>e.innerText)),norm(legacyView.warn),"gleiche Warnung");
  assert.deepEqual(await shell.locator(key("roster-warn")+" .cloud-missing-choice").first().evaluate(s=>[...s.options].map(o=>o.textContent)),legacyView.choices[0]);
  assert.equal(await shell.locator(key("roster-apply")).isVisible(),true);
  // ohne Entscheidung: nichts uebernommen
  await shell.locator(key("roster-apply")).click();await shell.waitForTimeout(600);
  assert.deepEqual(await stored(shell),legacyRefusedStored,"ohne Entscheidung wird nichts uebernommen");
  await shell.locator(key("roster-warn")+" .cloud-missing-choice").first().selectOption("remove");
  await shell.locator(key("roster-apply")).click();
  await wait(shell,()=>window.__FAKE.db.cwl_cloud_profiles[0].profile_json.members.some(m=>m.name==="Neuling"));
  await shell.waitForTimeout(500);
  assert.deepEqual(await snap(shell),expected,"gleiche Mitglieder wie die bestehende Seite");
  assert.deepEqual(await stored(shell),expectedStored,"gleicher gespeicherter Stand");
  assert.equal(await shell.locator(key("roster-compare")).isVisible(),false,"nach dem Uebernehmen ist der Vergleich geschlossen");
  const by=n=>expected.members.find(m=>m.name===n);
  assert.equal(by("Spieler 1 Neu").playerTag,"#PYLQ","neuer Name uebernommen");
  assert.equal(by("Spieler 2").townHall,16,"neues Rathaus uebernommen");
  assert.equal(by("Neuling").participating,false,"Neue starten nicht in der Planung");
  assert.equal(by("Spieler 3").cocSyncState,"former","ausgetretener Spieler aus der Planung genommen");
  assert.deepEqual(shell.errors,[]);assert.deepEqual(legacy.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Fehler, Notfallbearbeitung und automatischer Abgleich wie die bestehende Seite; Beobachter ohne Abgleich",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port,fail={__error:{message:"upstream_timeout"}};
  const legacy=await openCloud(browser,port,world("owner"),{roster:fail});
  await autoAnswer(legacy,"confirm");
  await legacy.evaluate(()=>document.getElementById("cloudMembersSyncBtn").click());
  await wait(legacy,()=>/langsam/.test(document.getElementById("cloudRosterStatus").textContent));
  const L=await legacy.evaluate(()=>({status:document.getElementById("cloudRosterStatus").textContent,error:document.getElementById("cloudRosterStatus").classList.contains("error"),
   emergency:document.getElementById("cloudEmergencyStatus").textContent,emergencyShown:!document.getElementById("cloudEmergencyStatus").hidden,button:!document.getElementById("cloudEmergencyEnable").hidden,
   manualBefore:!!state.cocManualEmergency?.pending,autoLabel:!document.getElementById("resumeAutoRosterLabel").hidden}));
  assert.equal(L.button,true,"Notfallbearbeitung wird angeboten");
  await legacy.evaluate(()=>document.getElementById("cloudEmergencyEnable").click());
  await wait(legacy,()=>!!state.cocManualEmergency?.pending);
  const legacyAsked=await legacy.evaluate(()=>window.__asked[0]);
  const expected=await snap(legacy);
  const shell=await openCloud(browser,port,world("owner"),{roster:fail});await mountShell(shell);await go(shell,"#/kader",bare("roster-sync"));
  assert.equal(await shell.locator(key("m-add")).count(),0,"Clash-Clan: kein manuelles Hinzufuegen vor der Notfallbearbeitung");
  assert.equal(await shell.locator(key("roster-auto")).isVisible(),L.autoLabel,"Wiederaktivieren nur bei ausgeschaltetem Abgleich");
  await shell.locator(key("roster-sync")).click();
  await wait(shell,()=>/langsam/.test(document.querySelector('#app-shell-root [data-key="roster-status"]').textContent));
  assert.equal(norm(await shell.locator(key("roster-status")).textContent()),norm(L.status));
  assert.equal(await shell.locator(key("roster-status")).evaluate(e=>e.classList.contains("error")),L.error);
  assert.equal(norm(await shell.locator(key("roster-emergency-status")).textContent()),norm(L.emergency));
  assert.equal(await shell.locator(key("roster-emergency")).isVisible(),true);
  await shell.locator(key("roster-emergency")).click();
  const dialog=norm(await shell.locator(".pl-dialog").first().textContent());
  assert.ok(dialog.includes(norm(legacyAsked.title))&&dialog.includes(norm(legacyAsked.message)),"gleicher Dialogtext: "+legacyAsked.title);
  await ask(shell,"cancel");assert.equal((await snap(shell)).manual,null,"Abbrechen aendert nichts");
  await shell.locator(key("roster-emergency")).click();await ask(shell,"confirm");
  await wait(shell,()=>!!state.cocManualEmergency?.pending);
  assert.deepEqual(await snap(shell),expected,"gleicher Zustand wie die bestehende Seite");
  assert.equal(await shell.locator(key("m-add")).count(),1,"in der Notfallbearbeitung darf manuell hinzugefuegt werden (wie die bestehende Seite)");
  // Automatischer Abgleich wieder aktivieren (war auf diesem Geraet ausgeschaltet)
  const a=await openCloud(browser,port,world("owner"));await mountShell(a);await go(a,"#/kader",bare("roster-sync"));
  assert.equal(await a.locator(key("roster-auto")).isVisible(),true);
  assert.equal(norm(await a.locator(key("roster-auto-status")).textContent()),norm("Automatischer Abgleich ist auf diesem Gerät deaktiviert."));
  await a.locator(key("roster-auto")).check();
  await wait(a,()=>window.__FAKE.db.cwl_cloud_profiles[0].profile_json.members.some(m=>m.name==="Neuling")||/Letzter Abgleich|pr/.test(document.querySelector('#app-shell-root [data-key="roster-auto-status"]').textContent));
  assert.equal(await a.evaluate(()=>localStorage.getItem("cwl_auto_roster_c1")),"on");
  // Beobachter: kein Abgleich
  const v=await openCloud(browser,port,world("viewer"));await mountShell(v);await go(v,"#/kader",bare("kader-q"));
  assert.equal(await v.locator(key("roster-sync")).count(),0);
  // Ohne Anmeldung (lokale Liste): kein Abgleich
  const local=await newPage(browser,port,{...world("owner"),session:null});
  await local.waitForFunction(()=>window.CWLLegacy?.getProfile?.()&&window.CWLCloud,null,{timeout:30000});await mountShell(local);await go(local,"#/kader",bare("kader-q"));
  assert.equal(await local.evaluate(()=>window.CWLCloud.active===true),false);
  assert.equal(await local.locator(key("roster-sync")).count(),0,"lokale Liste: kein Clash-Abgleich");
  for(const p of [legacy,shell,a,v,local])assert.deepEqual(p.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Bilder: Clash-Abgleich im Kader",{timeout:420000,skip:!process.env.CWL_SHOT},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 const dir=process.env.CWL_SHOT;fs.mkdirSync(dir,{recursive:true});
 try{
  const shoot=async(page,name)=>{for(const [w,h] of [[390,844],[1440,900],[2560,1200]])for(const th of ["dark","light"]){await page.setViewportSize({width:w,height:h});await page.evaluate(t=>{document.documentElement.dataset.theme=t},th);await page.waitForTimeout(150);await page.screenshot({path:path.join(dir,`${name}-${w}-${th}.png`),type:"png"})}};
  const page=await openCloud(browser,s.address().port,world("owner"));await mountShell(page);await go(page,"#/kader",bare("roster-sync"));await shoot(page,"abgleich-start");
  await page.locator(key("roster-sync")).click();await wait(page,()=>/Mitglieder geprüft/.test(document.querySelector('#app-shell-root [data-key="roster-status"]').textContent));
  await page.locator(key("roster-compare")).scrollIntoViewIfNeeded();await shoot(page,"abgleich-vergleich");
 }finally{await browser.close();s.close()}
});
