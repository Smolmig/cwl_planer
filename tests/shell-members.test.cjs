"use strict";
// Kader-Verwaltung im Rahmen der Shell vs. bestehende Seite: hinzufuegen (eins, mehrere, Liste, Vorlage), Mehrfachauswahl, Loeschen, Sortierung,
// Leistungsanzeige. Dieselben Funktionen, dieselben Texte, dieselben Folgen. Serverantworten sind feste Testdaten (fake-supabase); nie gegen eine echte Datenbank.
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
const profile=()=>({id:"p1",name:"Testclan",config:{slots:15,days:7},members:[member(1),member(2)],archives:[],locks:Array.from({length:7},()=>({locked:false,lineup:[]}))});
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
const SPECS=[
 {id:"a1",name:"Alma",townHall:13,fixed:false,participating:true,threeStar:"low"},
 {id:"a2",name:"Bruno",townHall:16,fixed:true,participating:true,threeStar:"high"},
 {id:"a3",name:"carla",townHall:null,fixed:false,participating:false,threeStar:"unknown"},
 {id:"a4",name:"Dario",townHall:16,fixed:false,participating:true,threeStar:"medium",rotationWeight:"preferred"},
 {id:"a5",name:"Emil",townHall:9,fixed:false,participating:true,threeStar:"verylow",rotationWeight:"less"}];

test("Texte: Beschriftungen der Mitgliederwerkzeuge stehen unveraendert in der bestehenden Seite",()=>{
 const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8").replace(/<[^>]+>/g,tag=>[...tag.matchAll(/(?:placeholder|aria-label|title)="([^"]*)"/g)].map(m=>" "+m[1]+" ").join("")).replace(/&#10;/g,"\n").replace(/&amp;/g,"&").replace(/\s+/g," "),src=fs.readFileSync(path.join(root,"planner-ui/components/member-tools.mjs"),"utf8");
 const block=src.slice(src.indexOf("export const MEMBER_COPY"),src.indexOf("// Messages the existing page"));
 const lits=[...block.matchAll(/:\s*"((?:[^"\\]|\\.)+)"/g)].map(m=>m[1].replace(/\\"/g,'"')).filter(t=>t.length>=12);
 assert.ok(lits.length>=18,"Texte gefunden: "+lits.length);
 for(const t of lits)assert.ok(html.includes(t),"fehlt in der bestehenden Seite: "+t);
});

test("Hinzufuegen: ein Name, mehrere Namen, Listenimport und Vorlage wie die Schaltflaechen der bestehenden Seite",{timeout:300000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port,legacy=await openLocal(browser,port),shell=await openLocal(browser,port);
  const list="# Liste\nMitglied\nImp A;1\n\"Imp B\"\nMehr A\n";
  // bestehende Seite (erst "Name A–Z" gewaehlt: Hinzufuegen stellt auf "Eigene Reihenfolge")
  await legacy.evaluate(()=>{applyMemberSort("name")});assert.equal((await snap(legacy)).sort,"name");
  await legacy.evaluate(()=>{openInlineMemberAdd();document.getElementById("inlineMemberName").value="Neu Eins";document.getElementById("inlineMemberSave").click();
   openBulkModal();const t=document.getElementById("bulkNames");t.value="Mehr A\nMehr B\n\nneu eins";t.dispatchEvent(new Event("input"));window.__detected=document.getElementById("bulkDetectedCount").textContent;document.getElementById("bulkSave").click()});
  await autoAnswer(legacy,"participating");
  await legacy.evaluate(async list=>{await importMembersFile(new File([list],"liste.csv"))},list);
  const legacyAsked=await legacy.evaluate(()=>window.__asked);
  await autoAnswer(legacy,"paused");
  await legacy.evaluate(async()=>{await importMembersFile(new File(["Nur Pause"],"p.csv"))});
  const dl1=legacy.waitForEvent("download");await legacy.evaluate(()=>downloadTemplate());const legacyTemplate=fs.readFileSync(await (await dl1).path(),"utf8");
  const expected=await snap(legacy),detected=await legacy.evaluate(()=>window.__detected);
  // Shell
  await mountShell(shell);await go(shell,"#/kader",bare("kader-q"));
  await shell.locator(key("m-sort")).selectOption("name");await idle(shell);assert.equal((await snap(shell)).sort,"name");
  await shell.locator(key("m-add")).click();
  const dlgText=norm(await shell.locator(".pl-dialog").first().textContent());
  assert.match(dlgText,/Mitglied hinzufügen.*Name des neuen Mitglieds/);
  await ask(shell,"cancel");assert.equal((await snap(shell)).members.length,0,"Abbrechen fuegt nichts hinzu");
  await shell.locator(key("m-add")).click();await ask(shell,"save","   ");assert.equal((await snap(shell)).members.length,0,"leerer Name wird nicht angelegt");
  await shell.locator(key("m-add")).click();await ask(shell,"save","Neu Eins");
  assert.equal((await snap(shell)).sort,"manual","Hinzufuegen stellt auf Eigene Reihenfolge");
  await shell.locator(key("m-many")).click();
  const area=shell.locator(bare("many-names"));
  await area.fill("Mehr A\nMehr B\n\nneu eins");
  assert.equal(norm(await shell.locator(bare("many-count")).textContent()),norm(detected),"gleiche Zaehlzeile wie die bestehende Seite");
  await shell.locator(bare("many-save")).click();await idle(shell);
  await pickFile(shell,"liste.csv",list);
  await shell.waitForSelector('[data-key="ask:participating"]');
  const importDialog=norm(await shell.locator(".pl-dialog").first().textContent());
  assert.match(importDialog,/Mitglieder importieren.*Wie sollen die importierten Spieler angelegt werden\?.*Als Dabei importieren.*Auf Pause importieren.*Abbrechen/);
  assert.equal(legacyAsked[0].title,"Mitglieder importieren");assert.deepEqual(legacyAsked[0].buttons,["Als Dabei importieren","Auf Pause importieren","Abbrechen"]);
  await ask(shell,"participating");
  await pickFile(shell,"p.csv","Nur Pause");await ask(shell,"paused");
  // Abbrechen beim Import aendert nichts
  const before=(await snap(shell)).members.length;
  await pickFile(shell,"x.csv","Nie da");await ask(shell,"cancel");
  assert.equal((await snap(shell)).members.length,before);
  const dl2=shell.waitForEvent("download");await shell.locator(key("m-template")).click();const shellTemplate=fs.readFileSync(await (await dl2).path(),"utf8");
  assert.deepEqual(await snap(shell),expected,"gleiche Mitglieder und Einstellungen wie die bestehende Seite");
  assert.equal(shellTemplate,legacyTemplate);
  assert.deepEqual((await snap(shell)).members.map(m=>[m.name,m.participating]).slice(-2),[["Mehr A",true],["Nur Pause",false]],"letzte Eintraege: Listenimport als Dabei, dann als Pause");
  assert.deepEqual(shell.errors,[]);assert.deepEqual(legacy.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Mehrfachauswahl: Teilnahme, Fix, Rotation, Rathaus, 3-Stern-Staerke und Loeschen wie die Leiste der bestehenden Seite",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port,legacy=await openLocal(browser,port),shell=await openLocal(browser,port);
  for(const p of [legacy,shell]){await p.evaluate(()=>{window.__lock=["a1"]});await seed(p,SPECS)}
  await autoAnswer(legacy,"confirm");
  const pick=(page,sel,v)=>page.evaluate(({sel,v})=>{const e=document.getElementById(sel);e.value=v;e.dispatchEvent(new Event("change"))},{sel,v});
  await legacy.evaluate(()=>{["a1","a2","a3"].forEach(i=>selectedMembers.add(i));updateBulkBar()});
  await legacy.evaluate(()=>document.getElementById("bulkParticipatingOffBtn").click());
  await legacy.evaluate(()=>document.getElementById("bulkFixedOnBtn").click());
  await pick(legacy,"bulkRotationSelect","less");await pick(legacy,"bulkTownHallSelect","17");await pick(legacy,"bulkStrengthSelect","high");
  await legacy.evaluate(()=>document.getElementById("bulkFixedOffBtn").click());await pick(legacy,"bulkTownHallSelect","none");
  await legacy.evaluate(()=>document.getElementById("bulkParticipatingOnBtn").click());
  await legacy.evaluate(()=>{selectedMembers.clear();["a1","a4"].forEach(i=>selectedMembers.add(i));updateBulkBar();document.getElementById("deleteSelectedBtn").click()});
  await legacy.waitForFunction(()=>!state.members.some(m=>m.id==="a4"));
  const legacyAsked=await legacy.evaluate(()=>window.__asked);
  const expected=await snap(legacy);
  // Shell
  await mountShell(shell);await go(shell,"#/kader",bare("kader-q"));
  assert.equal(await shell.locator(key("bulkbar")).count(),0,"Leiste erst nach Mehrfachauswahl");
  await shell.locator(key("m-select")).click();await idle(shell);
  assert.equal(await shell.locator(key("bulk-part-on")).isDisabled(),true,"ohne Auswahl sind die Aenderungen gesperrt");
  assert.equal(await shell.locator(key("bulk-actions")).isVisible(),false,"ohne Auswahl nehmen die Aenderungen keinen Platz weg");
  assert.equal(await shell.locator(key("bulk-del-all")).isVisible(),true,"den ganzen Kader loeschen steht getrennt darunter");
  assert.equal(norm(await shell.locator(key("bulk-count")).textContent()),"0 Mitglieder ausgewählt");
  await shell.locator(key("sel:a4")).check();await idle(shell);
  await shell.locator(key("m-select")).click();await idle(shell);await shell.locator(key("m-select")).click();await idle(shell);
  assert.equal(norm(await shell.locator(key("bulk-count")).textContent()),"0 Mitglieder ausgewählt","Verlassen und erneut Oeffnen beginnt ohne Auswahl");
  for(const id of ["a1","a2","a3"])await shell.locator(key("sel:"+id)).check();await idle(shell);
  assert.equal(norm(await shell.locator(key("bulk-count")).textContent()),"3 Mitglieder ausgewählt");
  await shell.locator(key("bulk-part-off")).click();await idle(shell);
  await shell.locator(key("bulk-fix-on")).click();await idle(shell);
  await shell.locator(key("bulk-rotation")).selectOption("less");await idle(shell);
  await shell.locator(key("bulk-th")).selectOption("17");await idle(shell);
  await shell.locator(key("bulk-strength")).selectOption("high");await idle(shell);
  await shell.locator(key("bulk-fix-off")).click();await idle(shell);
  await shell.locator(key("bulk-th")).selectOption("none");await idle(shell);
  await shell.locator(key("bulk-part-on")).click();await idle(shell);
  assert.equal(await shell.locator(key("bulk-count")).textContent(),"3 Mitglieder ausgewählt","Auswahl bleibt nach den Aenderungen erhalten");
  // Loeschen: Auswahl a1 (spielte schon) + a4; Abbrechen aendert nichts
  await shell.locator(key("bulk-none")).click();await idle(shell);
  for(const id of ["a1","a4"])await shell.locator(key("sel:"+id)).check();await idle(shell);
  const beforeDel=await snap(shell);
  await shell.locator(key("bulk-del")).click();await shell.waitForSelector('[data-key="ask:confirm"]');
  const delDialog=norm(await shell.locator(".pl-dialog").first().textContent());
  assert.match(delDialog,/2 Mitglieder entfernen\?.*1 davon wurden bereits eingesetzt; ihre gespielten Line-ups bleiben erhalten\..*Mitglieder entfernen/);
  assert.equal(legacyAsked[0].title,"2 Mitglieder entfernen?");assert.equal(legacyAsked[0].message,"1 davon wurden bereits eingesetzt; ihre gespielten Line-ups bleiben erhalten.");
  await ask(shell,"cancel");assert.deepEqual(await snap(shell),beforeDel,"Abbrechen aendert nichts");
  await shell.locator(key("bulk-del")).click();await ask(shell,"confirm");
  assert.deepEqual(await snap(shell),expected,"gleiche Mitglieder, Archiv und Einstellungen wie die bestehende Seite");
  assert.deepEqual((await snap(shell)).archived.map(m=>m.name),["Alma"],"bereits eingesetzter Spieler bleibt in der Historie");
  // feste Sollwerte (nicht nur Gleichheit mit der bestehenden Seite): Fixspieler bleiben bei der Rotation unberuehrt, Rathaus/Staerke/Teilnahme/Fix gesetzt
  const by=n=>expected.members.find(m=>m.name===n),pick2=m=>({participating:m.participating,fixed:m.fixed,rotationWeight:m.rotationWeight,townHall:m.townHall,threeStar:m.threeStar});
  assert.deepEqual(pick2(by("Bruno")),{participating:true,fixed:false,rotationWeight:"balanced",townHall:null,threeStar:"high"},"Bruno war beim Setzen der Rotation Fixspieler");
  assert.deepEqual(pick2(by("carla")),{participating:true,fixed:false,rotationWeight:"balanced",townHall:null,threeStar:"high"},"carla war beim Setzen der Rotation ebenfalls Fixspieler");
  assert.deepEqual(pick2(by("Emil")),{participating:true,fixed:false,rotationWeight:"less",townHall:9,threeStar:"verylow"},"nicht Ausgewaehlte bleiben unveraendert");
  assert.deepEqual(pick2(expected.archived[0]),{participating:false,fixed:false,rotationWeight:"balanced",townHall:null,threeStar:"high"});
  // Alle loeschen: bei Suche/Filter gesperrt (wie bei der bestehenden Seite), sonst mit eigener Bestaetigung
  await shell.locator(key("kader-q")).fill("Br");await idle(shell);
  assert.equal(await shell.locator(key("bulk-del-all")).isDisabled(),true);
  assert.match(await shell.locator(key("bulk-del-all")).getAttribute("title"),/Filter zurücksetzen/);
  assert.equal(norm(await shell.locator(key("bulk-all")).textContent()),"Alle gefilterten auswählen");
  await shell.locator(key("bulk-all")).click();await idle(shell);
  assert.equal(norm(await shell.locator(key("bulk-count")).textContent()),"1 Mitglied ausgewählt","nur die angezeigten werden markiert");
  await shell.locator(key("bulk-none")).click();await idle(shell);
  assert.equal(norm(await shell.locator(key("bulk-count")).textContent()),"0 Mitglieder ausgewählt");
  await shell.locator(key("kader-q")).fill("");await idle(shell);
  assert.equal(norm(await shell.locator(key("bulk-all")).textContent()),"Alle angezeigten auswählen");
  const n=(await snap(shell)).members.length;
  await autoAnswer(legacy,"confirm");await legacy.evaluate(()=>document.getElementById("deleteAllBtn").click());await legacy.waitForFunction(()=>state.members.length===0);
  const allAsked=(await legacy.evaluate(()=>window.__asked))[0];
  await shell.locator(key("bulk-del-all")).click();await shell.waitForSelector('[data-key="ask:confirm"]');
  const allDialog=norm(await shell.locator(".pl-dialog").first().textContent());
  assert.ok(allDialog.includes(allAsked.title)&&allDialog.includes(allAsked.message),"gleicher Dialogtext: "+allAsked.title);
  assert.equal(allAsked.title,`Alle ${n} aktuellen Mitglieder entfernen?`);
  await ask(shell,"cancel");assert.equal((await snap(shell)).members.length,n);
  await shell.locator(key("bulk-del-all")).click();await ask(shell,"confirm");
  assert.deepEqual(await snap(shell),await snap(legacy));
  assert.deepEqual(shell.errors,[]);assert.deepEqual(legacy.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Sortierung, Filter und Reihenfolge: gleiche Reihenfolge wie die Liste der bestehenden Seite, Einstellung wird gespeichert",{timeout:300000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port,legacy=await openLocal(browser,port),shell=await openLocal(browser,port);
  for(const p of [legacy,shell])await seed(p,SPECS);
  await mountShell(shell);await go(shell,"#/kader",bare("m-sort"));
  const options=await shell.locator(key("m-sort")+" option").evaluateAll(o=>o.map(x=>[x.value,x.textContent]));
  const legacyOptions=await legacy.evaluate(()=>memberSortChoices());
  assert.deepEqual(options,legacyOptions,"gleiche Sortierungen und Bezeichnungen");
  assert.ok(options.length>=7);
  for(const [value] of options){
   const exp=await legacy.evaluate(v=>{applyMemberSort(v);return{names:getDisplayMembers().map(m=>m.name),sort:state.config.memberSort}},value);
   await shell.locator(key("m-sort")).selectOption(value);await idle(shell);
   assert.deepEqual(await names(shell),exp.names,"Reihenfolge bei "+value);
   assert.equal((await snap(shell)).sort,exp.sort,"gespeichert: "+value);
   assert.equal(await shell.locator(key("m-sort")).inputValue(),value);
  }
  // Filter "Fix" (wie die bestehende Seite) und Suche nach Name
  await shell.locator(key("kader-f:fixed")).click();await idle(shell);
  assert.deepEqual(await names(shell),["Bruno"]);
  await shell.locator(key("kader-f:out")).click();await idle(shell);
  assert.deepEqual(await names(shell),["carla"]);
  assert.deepEqual(shell.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Einzelnes Mitglied entfernen aus den Spielerdetails wie der Loeschen-Knopf der bestehenden Seite",{timeout:300000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port,legacy=await openLocal(browser,port),shell=await openLocal(browser,port);
  for(const p of [legacy,shell]){await p.evaluate(()=>{window.__lock=["a2"]});await seed(p,SPECS)}
  await autoAnswer(legacy,"confirm");
  await legacy.evaluate(async()=>{await deleteMember("a2");await deleteMember("a5")});
  const asked=await legacy.evaluate(()=>window.__asked);const expected=await snap(legacy);
  await mountShell(shell);await go(shell,"#/kader",bare("kader-q"));
  for(const [id,i] of [["a2",0],["a5",1]]){
   await shell.locator(key("detail:"+id)).click();await shell.waitForSelector(bare("md-remove"));
   await shell.locator(bare("md-remove")).click();await shell.waitForSelector('[data-key="ask:confirm"]');
   const text=norm(await shell.locator(".pl-dialog").last().textContent());
   assert.ok(text.includes(asked[i].title)&&text.includes(asked[i].message),"Dialog "+asked[i].title);
   if(i===1){await ask(shell,"cancel");assert.ok((await snap(shell)).members.some(m=>m.name==="Emil"),"Abbrechen entfernt nichts");await shell.locator(bare("md-remove")).click()}
   await ask(shell,"confirm");await shell.waitForFunction(()=>!document.querySelector('#app-shell-root [data-key="md-remove"]'));
  }
  assert.deepEqual(await snap(shell),expected);
  assert.deepEqual((await snap(shell)).archived.map(m=>m.name),["Bruno"]);
  assert.deepEqual(shell.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Rollen und Cloud: Werkzeuge nur mit Recht, Clash-Clan ohne manuelles Hinzufuegen, Leistungsanzeige wie die Liste",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port;
  // Cloud-Clan ohne Clash-Verknuepfung: Hinzufuegen ja (wie "Spieler manuell hinzufuegen"), Mehrfachauswahl ja, Vorlage nein
  const owner=await openCloud(browser,port,world("owner",null));await mountShell(owner);await go(owner,"#/kader",bare("kader-q"));
  for(const k of ["m-add","m-many","m-import"])assert.equal(await owner.locator(key(k)).count(),1,k);
  assert.equal(await owner.locator(key("m-template")).count(),0,"die Vorlage gibt es nur in der lokalen Liste");
  assert.equal(await owner.locator(key("m-select")).count(),1,"Mehrfachauswahl wie auf der bestehenden Seite");
  const refused=await owner.evaluate(async()=>[await window.CWLLegacy.commands.members.setMetric("bogus"),await window.CWLLegacy.commands.members.setSort("bogus")]);
  assert.deepEqual(refused.map(r=>r.reason),["invalid_value","invalid_value"]);
  // Hinzufuegen im Cloud-Clan wie die bestehende Seite
  const legacy=await openCloud(browser,port,world("owner",null));
  await legacy.evaluate(()=>{addMemberByName("Cloud Neu")});
  await owner.locator(key("m-add")).click();await ask(owner,"save","Cloud Neu");
  assert.deepEqual((await snap(owner)).members.map(m=>m.name),(await snap(legacy)).members.map(m=>m.name));
  // Leistungsanzeige: Auswahl und Chip wie die Liste
  const metrics=await owner.locator(key("m-metric")+" option").evaluateAll(o=>o.map(x=>[x.value,x.textContent]));
  assert.deepEqual(metrics.map(m=>m[0]),["cwl","cw","combined","stars","triples","reliability"]);
  await owner.locator(key("m-metric")).selectOption("cw");await idle(owner);
  assert.equal(await owner.evaluate(()=>window.CWLCloud.getMemberMetricPreference()),"cw");
  const chipText=norm(await owner.locator(key("perf:m1")).textContent()),legacyText=norm(await owner.evaluate(()=>document.querySelector('#memberList [data-id="m1"] .member-form-main')?.textContent||""));
  assert.equal(chipText.replace(/\s/g,""),legacyText.replace(/\s/g,""),"gleiche Zahl/Einheit wie die Liste");
  assert.ok((await owner.locator(key("m-sort")+" option").evaluateAll(o=>o.map(x=>x.value))).includes("performance"));
  // Clash-verknuepfter Clan: Mitglieder kommen aus Clash, kein manuelles Hinzufuegen
  const linked=await openCloud(browser,port,world("owner",OWN));await mountShell(linked);await go(linked,"#/kader",bare("kader-q"));
  assert.equal(await linked.locator(key("m-add")).count(),0);
  assert.equal(await linked.locator(key("m-select")).count(),1,"Mehrfachauswahl auch im Clash-Clan (die bestehende Seite zeigt sie)");
  const r=await linked.evaluate(async()=>[await window.CWLLegacy.commands.members.add("Nein"),await window.CWLLegacy.commands.members.addMany("Nein"),(await window.CWLLegacy.commands.members.importFile(new File(["x"],"x.csv")))]);
  assert.deepEqual(r.map(x=>x.reason),["roster_managed","roster_managed","roster_managed"]);
  assert.equal((await snap(linked)).members.length,2);
  // Beobachter: keine Werkzeuge, Befehle verweigert
  const viewer=await openCloud(browser,port,world("viewer",null));await mountShell(viewer);await go(viewer,"#/kader",bare("kader-q"));
  for(const k of ["m-add","m-many","m-import","m-select"])assert.equal(await viewer.locator(key(k)).count(),0,k);
  const v=await viewer.evaluate(async()=>[await window.CWLLegacy.commands.members.add("Nein"),await window.CWLLegacy.commands.members.removeOne("m1"),await window.CWLLegacy.commands.members.bulk("fixed",true,["m1"]),await window.CWLLegacy.commands.members.removeSelected(["m1"]),await window.CWLLegacy.commands.members.removeAll(),await window.CWLLegacy.commands.members.move("m1",1)]);
  assert.deepEqual(v.map(x=>x.reason),Array(6).fill("read_only"));
  await viewer.locator(key("detail:m1")).click();await viewer.waitForSelector(bare("md-note"));
  assert.equal(await viewer.locator(bare("md-remove")).count(),0);
  assert.equal((await snap(viewer)).members.length,2);
  for(const p of [owner,legacy,linked,viewer])assert.deepEqual(p.errors,[]);
 }finally{await browser.close();s.close()}
});

const world4=(role,tag,{second=false}={})=>{
 const w=world(role,tag),mk=i=>member(i,{playerTag:"#PYL"+"QGRJCUV"[i],cocOrder:i-1,...(tag?{}:{})}),strip=m=>{if(!tag){delete m.playerTag;delete m.cocOrder}return m};
 w.db.cwl_cloud_profiles[0].profile_json.members=[1,2,3,4].map(i=>strip(mk(i)));
 if(second){w.db.cwl_clans.push({id:"c2",name:"Zweitclan",clash_tag:null,owner_user_id:"u9"});
  w.db.cwl_clan_memberships.push({clan_id:"c2",user_id:"u1",role:"owner",display_name:"Olli",joined_at:"2026-01-02T00:00:00Z"});
  w.db.cwl_cloud_profiles.push({clan_id:"c2",revision:1,profile_json:{...profile(),name:"Zweitclan",members:[1,2,3,4].map(i=>strip({...mk(i),name:"Zweit "+i}))}})}
 return w};
const state_=page=>page.evaluate(()=>state.members.map(m=>[m.id,m.participating,m.fixed,m.rotationWeight||"",m.townHall]));
const sel=async(page,ids)=>{for(const id of ids)await page.locator(key("sel:"+id)).check();await idle(page)};

test("Mehrfachauswahl und Reihenfolge im Cloud- und Clash-Clan: gleiche Regeln wie die bestehende Seite, Rollen, Bestaetigung, Clanwechsel",{timeout:600000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port,pages=[];
  const open=async(w)=>{const p=await openCloud(browser,port,w);pages.push(p);return p};
  // --- Cloud-Clan ohne Clash-Verknuepfung (Besitzer)
  const u=await open(world4("owner",null));await mountShell(u);await go(u,"#/kader",bare("kader-q"));
  await u.locator(key("m-select")).click();await idle(u);
  await sel(u,["m1","m2"]);
  await u.locator(key("bulk-part-off")).click();await idle(u);
  assert.deepEqual((await state_(u)).map(r=>r[1]),[false,false,true,true],"Pause gilt nur fuer die Auswahl");
  await u.locator(key("bulk-rotation")).selectOption("less");await idle(u);
  await u.locator(key("bulk-th")).selectOption("17");await idle(u);
  await u.locator(key("bulk-fix-on")).click();await idle(u);
  assert.deepEqual(await state_(u),[["m1",false,true,"less",17],["m2",false,true,"less",17],["m3",true,false,"",15],["m4",true,false,"",15]]);
  // Loeschen: Abbrechen aendert nichts, Bestaetigen entfernt nur die Auswahl
  await u.locator(key("bulk-del")).click();await ask(u,"cancel");
  assert.equal((await state_(u)).length,4,"abgebrochen: nichts geloescht");
  await u.locator(key("bulk-del")).click();await ask(u,"confirm");
  await u.waitForFunction(()=>state.members.length===2);
  assert.deepEqual((await state_(u)).map(r=>r[0]),["m3","m4"]);
  assert.equal(await u.locator(key("bulk-count")).textContent().then(norm),"0 Mitglieder ausgewählt","nach dem Loeschen ist die Auswahl leer");
  // Vergleich mit der bestehenden Seite (gleiche Aktionen ueber ihre Leiste)
  const L=await open(world4("owner",null));await autoAnswer(L,"confirm");
  await L.evaluate(()=>{["m1","m2"].forEach(i=>selectedMembers.add(i));updateBulkBar();document.getElementById("bulkParticipatingOffBtn").click();
   const pick=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event("change"))};pick("bulkRotationSelect","less");pick("bulkTownHallSelect","17");document.getElementById("bulkFixedOnBtn").click();document.getElementById("deleteSelectedBtn").click()});
  await L.waitForFunction(()=>state.members.length===2);
  assert.deepEqual(await snap(u),await snap(L),"gleicher Stand wie die Leiste der bestehenden Seite");
  // --- Clash-verknuepfter Clan (Besitzer): Auswahl ja, was Clash verwaltet bleibt geschuetzt
  const c=await open(world4("owner",OWN));await mountShell(c);await go(c,"#/kader",bare("kader-q"));
  await c.locator(key("m-select")).click();await idle(c);await sel(c,["m1","m2"]);
  await c.locator(key("bulk-part-off")).click();await idle(c);
  assert.deepEqual((await state_(c)).map(r=>r[1]),[false,false,true,true],"Pause und Fix gelten auch im Clash-Clan");
  await c.locator(key("bulk-fix-on")).click();await idle(c);
  assert.deepEqual((await state_(c)).map(r=>r[2]),[true,true,false,false]);
  await c.locator(key("bulk-th")).selectOption("17");await idle(c);
  assert.deepEqual((await state_(c)).map(r=>r[4]),[15,15,15,15],"Rathaus kommt aus Clash: nicht geaendert");
  await c.locator(key("bulk-del")).click();
  await c.waitForTimeout(800);
  if(await c.locator('[data-key="ask:confirm"]').count())await ask(c,"confirm");
  assert.equal((await state_(c)).length,4,"Spieler aus dem Clash-Clan werden nicht ueber die Auswahl entfernt");
  await c.locator(key("bulk-del-all")).click();await c.waitForTimeout(500);
  if(await c.locator('[data-key="ask:confirm"]').count())await ask(c,"confirm");
  assert.equal((await state_(c)).length,4,"auch nicht alle auf einmal");
  assert.equal(await c.locator(key("bulk-strength")).count(),0,"3-Stern-Staerke kommt aus der Statistik: kein Feld (wie die bestehende Seite)");
  // --- Reihenfolge ("Eigene Reihenfolge"): Pfeile wie die Karte der bestehenden Seite, auch im Clash-Clan
  await go(c,"#/kader",bare("kader-q"));
  assert.equal(await c.locator(key("up:m1")).isDisabled(),true,"erster Spieler: nicht nach oben");
  assert.equal(await c.locator(key("down:m4")).isDisabled(),true,"letzter Spieler: nicht nach unten");
  await c.locator(key("down:m1")).click();await idle(c);
  assert.deepEqual(await c.evaluate(()=>state.members.map(m=>m.id)),["m2","m1","m3","m4"]);
  assert.deepEqual((await names(c)).slice(0,2),["Spieler 2","Spieler 1"]);
  await c.locator(key("m-sort")).selectOption("name");await idle(c);
  assert.equal(await c.locator(key("up:m2")).count(),0,"Pfeile nur bei der eigenen Reihenfolge");
  const notManual=await c.evaluate(()=>window.CWLLegacy.commands.members.move("m2",1));
  assert.equal(notManual.reason,"not_manual");assert.deepEqual(await c.evaluate(()=>state.members.map(m=>m.id)),["m2","m1","m3","m4"],"Befehl aendert ausserhalb der eigenen Reihenfolge nichts");
  // --- Vize und Beobachter
  const e=await open(world4("editor",null));await mountShell(e);await go(e,"#/kader",bare("kader-q"));
  assert.equal(await e.locator(key("m-select")).count(),1);assert.equal(await e.locator(key("down:m1")).count(),1);
  const v=await open(world4("viewer",null));await mountShell(v);await go(v,"#/kader",bare("kader-q"));
  assert.equal(await v.locator(key("m-select")).count(),0);assert.equal(await v.locator(key("down:m1")).count(),0);
  // Freigegebener Plan: Vize kann Teilnahme als Vorschlag ändern, aber keine Spieler löschen.
  const lockedWorld=world4("editor",null);
  lockedWorld.db.cwl_plan_review_state=[{clan_id:"c1",cycle_id:"locked",season:new Date().toISOString().slice(0,7),locked:true}];
  const locked=await open(lockedWorld);await locked.waitForFunction(()=>window.CWLCloud.isPlanLocked());await mountShell(locked);await go(locked,"#/kader",bare("kader-q"));
  await locked.locator(key("m-select")).click();await idle(locked);await sel(locked,["m1"]);
  assert.equal(await locked.locator(key("bulk-del")).isDisabled(),true);
  assert.equal(await locked.locator(key("bulk-del-all")).isDisabled(),true);
  assert.equal(await locked.locator(key("bulk-part-off")).isEnabled(),true);
  assert.match(await locked.locator(key("bulkbar")).textContent(),/Plan freigegeben/);
  assert.equal((await locked.evaluate(()=>window.CWLLegacy.commands.members.removeAll())).reason,"plan_released");
  assert.equal((await state_(locked)).length,4);
  // --- Clanwechsel: eine Auswahl gilt nie fuer den anderen Clan (gleiche IDs)
  const w=await open(world4("owner",null,{second:true}));await mountShell(w);await go(w,"#/kader",bare("kader-q"));
  await w.locator(key("m-select")).click();await idle(w);await sel(w,["m1","m2"]);
  await w.evaluate(()=>window.CWLCloud.account.commands.selectClan("c2"));
  await w.waitForFunction(()=>state.members[0]?.name==="Zweit 1",null,{timeout:20000});await idle(w);
  const cnt=await w.locator(key("bulk-count")).count()?norm(await w.locator(key("bulk-count")).textContent()):"0 Mitglieder ausgewählt";
  assert.equal(cnt,"0 Mitglieder ausgewählt","die Auswahl des ersten Clans gilt nicht im zweiten");
  if(await w.locator(key("bulk-del")).count()){assert.equal(await w.locator(key("bulk-del")).isDisabled(),true)}
  assert.equal((await state_(w)).length,4);
  for(const p of pages)assert.deepEqual(p.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Kader: kompakte Liste, Clash-Status, Vorgaben und Reihenfolge je Bildschirmbreite",{timeout:180000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const page=await openCloud(browser,s.address().port,world("owner",OWN));
  await seed(page,Array.from({length:45},(_,i)=>({id:"k"+i,name:"Spieler "+i,playerTag:"#2Q"+"0289PYLQGR"[i%10]+"0289PYLQGR"[Math.floor(i/10)],townHall:15,participating:i!==5&&i!==44,fixed:i===1,
   ...(i===2?{cocSyncState:"new"}:{}),...(i===44?{cocSyncState:"former"}:{}),...(i===3?{targetDays:3,statuses:["out","auto","must","auto","auto","auto","auto"],note:"kommt später"}:{})})));
  await mountShell(page);await go(page,"#/kader",bare("kader-q"));
  const row=id=>page.locator(S+'[data-member="'+id+'"]');
  // Clash-Status wie auf der bestehenden Seite, Normalfall ohne Abzeichen
  assert.match(norm(await row("k2").textContent()),/Spieler 2 ?Neu/);assert.match(norm(await row("k44").textContent()),/Spieler 44 ?Ausgetreten/);
  assert.doesNotMatch(await row("k0").textContent(),/Neu|Ausgetreten/);
  assert.equal(await page.locator(key("in:k44")).isDisabled(),true);
  assert.match(norm(await page.locator(S+".pl-pagehead .pl-sub").textContent()),/43 von 45 im Plan · 1 neu · 1 ausgetreten/);
  // Abweichungen stehen in der Zeile
  assert.match(norm(await row("k3").textContent()),/Ziel 3 Einsätze · T1 raus · T3 MUSS/);assert.equal(norm(await page.locator(key("note:k3")).textContent()),"kommt später");
  assert.equal(await row("k0").locator(".pl-m-info").count(),0);
  const visible=()=>page.evaluate(()=>{scrollTo(0,0);const nav=document.querySelector("#app-shell-root .pl-bottomnav").getBoundingClientRect(),bottom=nav.height?nav.top:innerHeight;return{rows:[...document.querySelectorAll("#app-shell-root [data-member]")].filter(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=bottom}).length,over:document.documentElement.scrollWidth-innerWidth,
   ul:getComputedStyle(document.querySelector("#app-shell-root .pl-kader-list")).marginTop}});
  for(const [w,h,min] of [[320,568,0],[390,844,3],[820,1180,9],[1000,800,10],[1440,900,13],[1920,1080,30],[2560,1080,30]]){
   await page.setViewportSize({width:w,height:h});await page.waitForTimeout(150);const v=await visible();
   assert.ok(v.rows>=min,w+" px: "+v.rows+" Spieler ohne Scrollen, erwartet mindestens "+min);assert.ok(v.over<=0,w+" px: kein waagrechtes Scrollen");
   assert.equal(v.ul,"0px","keine Browser-Standardabstände in der eingebetteten Oberfläche");
   const head=await page.locator(S+".pl-kader-head:visible").count();assert.equal(head,w<1000?0:w<1800?1:2,w+" px: Spaltenköpfe");
   assert.equal(await page.locator(key("down:k0")).isVisible(),w>=1000,w+" px: Pfeile");
  }
  // Kleines Handy: nichts ragt aus der Werkzeugleiste, Tippflächen mindestens 44 px, Notiz neben vielen Tagesregeln lesbar
  const small=sel=>page.locator(S+sel).evaluateAll(l=>l.filter(e=>e.getClientRects().length).map(e=>[e.dataset.key||e.textContent.trim(),e.getBoundingClientRect()]).filter(([,r])=>r.width<44||r.height<44||r.left<0||r.right>innerWidth).map(([k,r])=>`${k} ${Math.round(r.width)}×${Math.round(r.height)}`));
  for(const width of [320,390]){
   await page.setViewportSize({width,height:700});await page.waitForTimeout(150);
   assert.deepEqual(await page.locator(S+".pl-toolbar").evaluate(b=>[...b.querySelectorAll("button")].filter(e=>e.getClientRects().length&&e.getBoundingClientRect().right>b.getBoundingClientRect().right).map(e=>e.textContent)),[],width+" px: Werkzeugleiste");
   assert.deepEqual(await small('[data-key^="detail:"]'),[],width+" px: Details");
   assert.ok((await page.locator(key("note:k3")).boundingBox()).width>=80,width+" px: Notiz lesbar");
   await page.locator(key("m-select")).click();await idle(page);
   assert.deepEqual(await small(".pl-m-name .pl-check"),[],width+" px: Auswahlkästchen");
   await page.locator(key("m-select")).click();await idle(page);
  }
  // Handy: Pfeile erst nach „Reihenfolge ändern“, dieselbe Funktion wie am Desktop
  await page.setViewportSize({width:390,height:844});await page.locator(key("m-order")).click();await idle(page);
  const box=await page.locator(key("down:k0")).boundingBox();assert.ok(box.width>=44&&box.height>=44,"Pfeil gut antippbar");
  await page.locator(key("down:k0")).click();await idle(page);assert.deepEqual((await names(page)).slice(0,2),["Spieler 1","Spieler 0"]);
  await page.locator(key("m-order")).click();await idle(page);assert.equal(await page.locator(key("in:k0")).isVisible(),true);
  // Details neben der Liste (Desktop) bzw. als Dialog (Handy)
  await page.setViewportSize({width:1440,height:900});await page.locator(key("detail:k3")).click();await page.waitForTimeout(500);
  const side=await page.locator(".pl-dialog.pl-side").boundingBox();assert.ok(side.x>900&&Math.round(side.x+side.width)===1440&&side.height===900,"Seitenleiste rechts");
  await page.keyboard.press("Escape");assert.equal(await page.locator(".pl-dialog").count(),0);
  // Plan: alle sieben Tage am Handy ohne seitliches Wischen
  await go(page,"#/plan",".pl-planbar");
  for(const width of [320,390]){await page.setViewportSize({width,height:844});await page.waitForTimeout(150);
   assert.equal(await page.locator(S+'[data-key^="day:"]').count(),7);assert.deepEqual(await small('[data-key^="day:"]'),[],width+" px: Tagesleiste")}
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Bilder: Kader-Verwaltung im Rahmen der Shell",{timeout:420000,skip:!process.env.CWL_SHOT},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 const dir=process.env.CWL_SHOT;fs.mkdirSync(dir,{recursive:true});
 try{
  const shoot=async(page,name)=>{for(const [w,h] of [[390,844],[1440,900],[2560,1200]])for(const th of ["dark","light"]){await page.setViewportSize({width:w,height:h});await page.evaluate(t=>{document.documentElement.dataset.theme=t},th);await page.waitForTimeout(150);await page.screenshot({path:path.join(dir,`${name}-${w}-${th}.png`),type:"png"})}};
  const local=await openLocal(browser,s.address().port);await seed(local,SPECS);await mountShell(local);
  await go(local,"#/kader",bare("kader-q"));await shoot(local,"kader-lokal");
  await local.locator(key("m-select")).click();await idle(local);for(const id of ["a1","a2"])await local.locator(key("sel:"+id)).check();await idle(local);await shoot(local,"kader-auswahl");
  await local.locator(key("m-many")).click();await local.locator(bare("many-names")).fill("Neu A\nNeu B\nAlma");await shoot(local,"kader-mehrere");
 }finally{await browser.close();s.close()}
});
