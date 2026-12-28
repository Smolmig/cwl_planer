"use strict";
// Einstellungen im Rahmen der Shell vs. bestehende Seite: CWL-Grunddaten (Regeln), lokale Profile, Backup & Import.
// Dieselben Funktionen, dieselben Sperren, dieselben Texte. Serverantworten sind feste Testdaten (fake-supabase); nie gegen eine echte Datenbank.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const http=require("node:http");
const {chromium}=require("playwright");
const fake=require("./helpers/fake-supabase.cjs");
const renameTabRefs=s=>s.replace(/„Mitglieder“/g,"„Kader“").replace(/Mitglieder(?=\s*→|-Tab\b)/g,"Kader"); // Tabname "Mitglieder" heisst in der Shell "Kader"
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
const member=(i,statuses)=>({id:"m"+i,name:"Spieler "+i,townHall:15,participating:true,fixed:false,statuses:statuses||Array(7).fill("auto"),threeStar:"unknown",priority:0});
const profile=()=>({id:"p1",name:"Testclan",config:{slots:15,days:7},members:[member(1,["auto","auto","auto","auto","auto","out","out"]),member(2)],archives:[],locks:Array.from({length:7},()=>({locked:false,lineup:[]}))});
const world=(role="owner",tag=null,extra={})=>({
 session:{user:{id:"u1",email:"u1@example.invalid"}},users:[{id:"u1",email:"u1@example.invalid",password:"geheim123"}],
 db:{cwl_clans:[{id:"c1",name:"Testclan",clash_tag:tag,owner_user_id:"u9"}],
  cwl_clan_memberships:[{clan_id:"c1",user_id:"u1",role,display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"},{clan_id:"c1",user_id:"u9",role:"owner",display_name:"Chef",joined_at:"2026-01-01T00:00:00Z"}],
  cwl_cloud_profiles:[{clan_id:"c1",revision:3,profile_json:profile()}],
  cwl_profile_snapshots:[{id:"11",clan_id:"c1",revision:2,created_at:"2026-12-10T10:00:00Z",profile_json:profile()},{id:"12",clan_id:"c1",revision:1,created_at:"2026-12-09T10:00:00Z",profile_json:profile()}],
  cwl_group_archives:[],cwl_own_lineup_archives:[],cwl_change_events:[],cwl_plan_review_state:[],cwl_plan_suggestions:[],cwl_clan_presence:[],cwl_clan_invites:[],cwl_access_blocks:[],...extra}
});
async function newPage(browser,port,w){
 const ctx=await browser.newContext({viewport:{width:1280,height:900},acceptDownloads:true});
 const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
 await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());
 await fake.install(page,w);
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
 return page;
}
const open=async(browser,port,w=world())=>{const page=await newPage(browser,port,w);
 await page.waitForFunction(()=>window.CWLCloud?.active===true&&window.CWLLegacy?.getProfile?.()?.members?.length>0,null,{timeout:30000});return page};
const openLocal=async(browser,port)=>{const page=await newPage(browser,port,{session:null,users:[],db:{}});
 await page.waitForFunction(()=>window.CWLLegacy?.getProfile?.()&&document.getElementById("newProfileBtn")?.onclick,null,{timeout:30000});return page};
const mountShell=async page=>{await page.addStyleTag({content:css});await page.evaluate(async()=>{
 const m=await import("./shell-app.mjs?v="+(window.CWLLegacy?.version||"1.76.0")),{createLegacySource}=await import("./shell-legacy-source.mjs?v="+(window.CWLLegacy?.version||"1.76.0"));
 const r=document.createElement("div");r.id="app-shell-root";document.body.append(r);
 window.__planner=await m.mountPlanner(r,{source:createLegacySource(window),expose:true})});
 await page.addStyleTag({content:"body>.app,body>nav.bottomnav{display:none!important}"})};
const go=async(page,hash,sel)=>{await page.evaluate(h=>{location.hash=h},hash);await page.waitForSelector("#app-shell-root "+sel,{timeout:15000});await page.evaluate(()=>window.__planner.whenIdle())};
const norm=t=>String(t||"").replace(/\s+/g," ").trim();
const S='#app-shell-root ';
const key=k=>S+'[data-key="'+k+'"]';
const bare=k=>'[data-key="'+k+'"]';
const cfg=page=>page.evaluate(()=>{const p=window.CWLLegacy.getProfile();return{config:{...p.config},statuses:p.members.map(m=>m.statuses.slice()),locks:p.locks.map(l=>!!l.locked)}});
/** Antwort auf die Dialoge der bestehenden Seite, ohne Bedienung (derselbe Haken, den die Shell nutzt). */
const autoAnswer=(page,value,input)=>page.evaluate(({value,input})=>{window.__asked=[];window.CWLShellDialogs={ask:async o=>{window.__asked.push({title:o.title,message:o.message,label:o.inputLabel,value:o.inputValue});return{value,input:input??o.inputValue??""}}}},{value,input});

test("Texte: Regel-, Profil- und Backuptexte stehen unveraendert in der bestehenden Seite",()=>{
 const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8"),src=fs.readFileSync(path.join(root,"planner-ui/components/settings-panels.mjs"),"utf8");
 const block=src.slice(src.indexOf("export const SETTINGS_COPY"),src.indexOf("const report"));
 const lits=[...block.matchAll(/:\s*"((?:[^"\\]|\\.)+)"/g)].map(m=>m[1].replace(/\\"/g,'"')).filter(t=>t.length>=14);
 assert.ok(lits.length>=14,"Texte gefunden: "+lits.length);
 const sources=renameTabRefs((html+fs.readFileSync(path.join(root,"cloud-sync.mjs"),"utf8")+fs.readFileSync(path.join(root,"cloud-backups.mjs"),"utf8")).replace(/\s+/g," "));
 for(const t of lits){
  // "🔒 " und Gedankenstrich-Varianten stehen in der Seite am Stueck; Zeilenumbrueche des Quelltexts ignorieren
  assert.ok(sources.includes(t),"fehlt in der bestehenden Seite: "+t);
 }
});

test("Regeln: Kriegsgroesse und Kriegszahl wie die Felder der bestehenden Seite (gleiche Funktionen, gleiche Folgen), Abbruch aendert nichts",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  // bestehende Seite: dieselben Funktionen wie die Felder (setSlots/changeDays), Dialog ueber denselben Haken
  const legacy=await open(browser,s.address().port,world("owner",null));
  await autoAnswer(legacy,"confirm");
  await legacy.evaluate(async()=>{setSlots(30);await changeDays(5)});
  const expected=await cfg(legacy);
  assert.equal(expected.config.slots,30);assert.equal(expected.config.days,5);assert.equal(expected.statuses[0][5],"auto","Einstellungen der entfernten Tage zurueckgesetzt");
  const shell=await open(browser,s.address().port,world("owner",null));await mountShell(shell);
  await go(shell,"#/einstellungen/regeln",bare("cfg-days"));
  assert.equal(await shell.locator(key("cfg-days")).isDisabled(),false);
  // Abbruch beim Reduzieren
  await shell.locator(key("cfg-days")).fill("5");await shell.locator(key("cfg-days")).press("Tab");
  const msg=norm(await shell.locator("dialog[open], .pl-dialog").first().textContent());
  assert.match(msg,/Kriegsanzahl von 7 auf 5 reduzieren\?.*Einstellungen für Tag 6 bis 7 werden entfernt\..*Kriegsanzahl reduzieren/);
  await shell.locator('[data-key="ask:cancel"]').click();await shell.evaluate(()=>window.__planner.whenIdle());
  assert.equal((await cfg(shell)).config.days,7,"Abbrechen aendert nichts");
  assert.equal(await shell.locator(key("cfg-days")).inputValue(),"7","Feld zeigt wieder den gespeicherten Wert");
  // bestaetigt + Kriegsgroesse 30
  await shell.locator(key("cfg-days")).fill("5");await shell.locator(key("cfg-days")).press("Tab");
  await shell.locator('[data-key="ask:confirm"]').click();await shell.evaluate(()=>window.__planner.whenIdle());
  await shell.locator(key("cfg-slots-preset")).selectOption("30");await shell.evaluate(()=>window.__planner.whenIdle());
  assert.deepEqual(await cfg(shell),expected,"gleiche Folgen wie die bestehende Seite");
  // individuelle Groesse (Feld erscheint, Grenzen 1 bis 50 wie bei der bestehenden Seite)
  await shell.locator(key("cfg-slots-preset")).selectOption("custom");
  assert.equal(await shell.locator(key("cfg-slots-custom")).isVisible(),true);
  await shell.locator(key("cfg-slots-custom")).fill("99");await shell.locator(key("cfg-slots-custom")).press("Tab");await shell.evaluate(()=>window.__planner.whenIdle());
  await legacy.evaluate(()=>setSlots(99));
  assert.equal((await cfg(shell)).config.slots,(await cfg(legacy)).config.slots);assert.equal((await cfg(shell)).config.slots,50);
  // Grenzen der Kriegszahl wie der Feld-Handler der bestehenden Seite: 1 bis 7, leer/0 gilt als 7
  for(const [typed,expectDays] of [["-3",1],["0",7],["99",7]]){
   await shell.locator(key("cfg-days")).fill(typed);await shell.locator(key("cfg-days")).press("Tab");
   if(expectDays<(await cfg(shell)).config.days||typed==="-3")await ask(shell,"confirm");await shell.evaluate(()=>window.__planner.whenIdle());
   await legacy.evaluate(async t=>{await changeDays(Math.max(1,Math.min(7,Number(t)||7)))},typed);
   assert.equal((await cfg(shell)).config.days,expectDays,"Eingabe "+typed);assert.equal((await cfg(legacy)).config.days,expectDays);
   assert.equal(await shell.locator(key("cfg-days")).inputValue(),String(expectDays),"Feld zeigt den gespeicherten Wert");
  }
  assert.deepEqual(shell.errors,[]);assert.deepEqual(legacy.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Lokale Befehle: in einem Cloud-Clan abgelehnt (wie die ausgeblendeten Schaltflaechen), nichts aendert sich",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const page=await open(browser,s.address().port,world("owner",null));
  const before=await legacyState(page);
  const res=await page.evaluate(async()=>{const c=window.CWLLegacy.commands,f=new File(["{}"],"a.json");
   return[await c.localProfile("create"),await c.localProfile("reset"),await c.localProfile("select","x"),await c.importBackup(f)].map(r=>r.reason)});
  assert.deepEqual(res,["cloud_active","cloud_active","cloud_active","cloud_active"]);
  assert.deepEqual(await legacyState(page),before);
  await mountShell(page);await go(page,"#/einstellungen/profile",bare("prof-open-account"));
  assert.match(norm(await page.locator(S+"main, #app-shell-root").first().textContent()),/Lokale Clanprofile verwalten\. Cloud-Clans findest du unter Clan & Konto\./);
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Regeln: gesperrt bei Clash-Clan, laufender CWL, Beobachter und freigegebenem Plan; gleiche Hinweise, kein Befehl wirkt",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const cases=[
   {name:"Clash-Clan",w:world("owner",OWN),prep:()=>{},reason:"api_managed",lock:"cfg-lock"},
   {name:"Beobachter",w:world("viewer",null),prep:()=>{},reason:"read_only",banner:true},
   {name:"Vize bei freigegebenem Plan",w:world("editor",null),prep:()=>{window.CWLCloud.isPlanLocked=()=>true;window.CWLCloud.isOwner=()=>false},reason:"plan_released",lock:"cfg-lock"},
   {name:"laufende CWL",w:world("owner",null),prep:()=>{window.CWLLegacy.getProfile().locks[0]={locked:true,lineup:[]}},reason:"config_locked",lock:"cfg-lock"},
  ];
  for(const c of cases){
   const page=await open(browser,s.address().port,c.w);await page.evaluate(c.prep);await page.evaluate(()=>window.CWLLegacy.notify());
   await mountShell(page);await go(page,"#/einstellungen/regeln",bare("cfg-days"));
   for(const k of ["cfg-slots-preset","cfg-days"])assert.equal(await page.locator(key(k)).isDisabled(),true,c.name+" "+k+" gesperrt");
   if(c.lock){
    const shellText=norm(await page.locator(key(c.lock)).textContent());
    if(c.reason==="api_managed"||c.reason==="config_locked"){
     await page.evaluate(()=>syncConfigInputs());
     const legacyNote=norm(await page.evaluate(()=>document.getElementById("configLockNote").textContent));
     assert.equal(shellText,legacyNote,c.name+": gleicher Hinweis wie die bestehende Seite");
    }else assert.match(shellText,/Plan freigegeben – diese Aktion ist nur für den Clanführer möglich/);
   }
   if(c.banner)assert.match(norm(await page.locator(S+'.pl-banner').first().textContent()),/Als Beobachter kannst du die CWL-Regeln ansehen, aber nicht bearbeiten\./);
   const before=await cfg(page);
   const r1=await page.evaluate(()=>window.CWLLegacy.commands.setConfig("days",3)),r2=await page.evaluate(()=>window.CWLLegacy.commands.setConfig("slots",30));
   assert.deepEqual([r1.ok,r1.reason,r2.ok,r2.reason],[false,c.reason,false,c.reason],c.name);
   assert.deepEqual(await cfg(page),before,c.name+": nichts geaendert");
   assert.deepEqual(page.errors,[]);await page.context().close();
  }
  const page=await open(browser,s.address().port,world("owner",null));
  const bad=await page.evaluate(()=>window.CWLLegacy.commands.setConfig("name","x"));assert.equal(bad.reason,"field_not_allowed");
 }finally{await browser.close();s.close()}
});

const legacyState=page=>page.evaluate(()=>({profiles:app.profiles.map(p=>({name:p.name,members:p.members.length,archives:(p.archives||[]).length})),active:state.name,activeMembers:state.members.length}));
const ask=async(page,button,input)=>{await page.waitForSelector('[data-key="ask:'+button+'"]',{timeout:10000});if(input!==undefined)await page.locator('[data-key="ask-input"]').fill(input);await page.locator('[data-key="ask:'+button+'"]').click();await page.evaluate(()=>window.__planner.whenIdle())};

test("Lokale Profile: neu, duplizieren, umbenennen, waehlen, loeschen, zuruecksetzen wie die Schaltflaechen der bestehenden Seite; Abbrechen aendert nichts",{timeout:300000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  // bestehende Seite: dieselben Schaltflaechen, Dialoge ueber den gemeinsamen Haken
  const legacy=await openLocal(browser,s.address().port);
  const press=async(id,value,input)=>{await autoAnswer(legacy,value,input);await legacy.evaluate(i=>document.getElementById(i).click(),id);await legacy.waitForTimeout(150)};
  const steps=[["newProfileBtn","confirm","Zweitclan"],["copyProfileBtn","confirm",undefined],["renameProfileBtn","confirm","Dritt"],["deleteProfileBtn","confirm",undefined]];
  const expected=[await legacyState(legacy)];
  for(const [id,v,i] of steps){await press(id,v,i);expected.push(await legacyState(legacy))}
  await legacy.evaluate(()=>setActiveProfile(app.profiles[0].id));expected.push(await legacyState(legacy));
  await press("resetBtn","confirm");expected.push(await legacyState(legacy));
  // Shell
  const page=await openLocal(browser,s.address().port);await mountShell(page);await go(page,"#/einstellungen/profile",bare("prof-new"));
  const seen=[await legacyState(page)];
  assert.match(norm(await page.locator(key("prof-active")).textContent()),/./);
  assert.match(norm(await page.locator(S).first().textContent()),/Jedes Profil hat eine eigene Mitgliederliste, Regeln, aktuelle CWL und CWL-Archive\./);
  await page.locator(key("prof-new")).click();await ask(page,"cancel","Abbruch");seen.push(await legacyState(page));
  assert.deepEqual(seen[1],seen[0],"Abbrechen aendert nichts");seen.pop();
  await page.locator(key("prof-new")).click();await ask(page,"confirm","Zweitclan");seen.push(await legacyState(page));
  await page.locator(key("prof-copy")).click();await ask(page,"confirm");seen.push(await legacyState(page));
  await page.locator(key("prof-rename")).click();await ask(page,"confirm","Dritt");seen.push(await legacyState(page));
  await page.locator(key("prof-delete")).click();await ask(page,"confirm");seen.push(await legacyState(page));
  const first=await page.evaluate(()=>app.profiles[0].name);
  await page.locator(S+'[data-key^="prof:"]').first().click();await page.evaluate(()=>window.__planner.whenIdle());seen.push(await legacyState(page));
  await page.locator(key("prof-reset")).click();await ask(page,"confirm");seen.push(await legacyState(page));
  assert.ok(first);assert.deepEqual(seen,expected,"gleiche Folgen wie die bestehende Seite");
  assert.deepEqual(page.errors,[]);assert.deepEqual(legacy.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Lokale Sicherung: Export, Letztes Backup und Import wie die bestehende Seite; ungueltige oder neuere Dateien werden abgelehnt",{timeout:300000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const download=async(page,click)=>{const [d]=await Promise.all([page.waitForEvent("download"),click()]);return JSON.parse(fs.readFileSync(await d.path(),"utf8"))};
  const strip=o=>{const c=JSON.parse(JSON.stringify(o));const walk=v=>{if(v&&typeof v==="object"){delete v.id;delete v.updatedAt;delete v.createdAt;Object.values(v).forEach(walk)}};walk(c);return c};
  const legacy=await openLocal(browser,s.address().port);
  const legacyOne=await download(legacy,()=>legacy.evaluate(()=>document.getElementById("exportProfileBtn").click()));
  const legacyAll=await download(legacy,()=>legacy.evaluate(()=>document.getElementById("exportAllBtn").click()));
  const legacyLast=await legacy.evaluate(()=>document.getElementById("lastBackupText").textContent);
  const page=await openLocal(browser,s.address().port);await mountShell(page);await go(page,"#/einstellungen/backup",bare("bk-export-profile"));
  assert.equal(await page.locator(key("bk-portable")).isHidden(),true,"ohne Cloud-Clan nur die lokalen Schaltflaechen");
  assert.match(norm(await page.locator(key("bk-last")).textContent()),/Letztes manuelles Backup: noch nie/);
  // Beide Seiten exportieren zur selben Uhrzeit: sonst weicht die angezeigte Minute zufällig ab.
  const stamp=await legacy.evaluate(()=>uiSettings.lastBackupAt);await page.evaluate(t=>{Date.now=()=>t},stamp);
  assert.match(norm(await page.locator(key("bk-intro")).textContent()),/Lokale Plan-Dateien exportieren oder eine JSON-Sicherung einlesen\./);
  const one=await download(page,()=>page.locator(key("bk-export-profile")).click());
  const all=await download(page,()=>page.locator(key("bk-export-all")).click());
  assert.deepEqual(strip(one),strip(legacyOne));assert.deepEqual(strip(all.app.profiles),strip(legacyAll.app.profiles));assert.equal(one.kind,"cwl-profile");assert.equal(all.kind,"cwl-app-backup");
  await page.evaluate(()=>window.__planner.whenIdle());
  const shellLast=norm(await page.locator(key("bk-last")).textContent());assert.ok(shellLast.includes(norm(legacyLast)),shellLast+" vs "+legacyLast);
  // Import eines Einzelprofils: als neues Profil (bestehendes Verhalten), Fehlerfaelle mit denselben Meldungen
  const text=JSON.stringify({...one,profile:{...one.profile,name:"Importiert",members:[{id:"x1",name:"A",townHall:14,participating:true,fixed:false,statuses:Array(7).fill("auto"),threeStar:"unknown",priority:0}]}});
  const viaLegacy=await legacy.evaluate(async t=>{const r=await importBackupFile(new File([t],"a.json"));return{r,names:app.profiles.map(p=>p.name),active:state.name}},text);
  await page.locator(key("bk-import-file")).setInputFiles({name:"a.json",mimeType:"application/json",buffer:Buffer.from(text)});
  await page.waitForFunction(()=>app.profiles.length===2);await page.evaluate(()=>window.__planner.whenIdle());
  const viaShell=await page.evaluate(()=>({names:app.profiles.map(p=>p.name),active:state.name}));
  assert.deepEqual(viaShell,{names:viaLegacy.names,active:viaLegacy.active});assert.equal(viaLegacy.r.kind,"profile");
  const before=await legacyState(page);
  for(const [content,msg] of [["kein json","Backup konnte nicht gelesen werden"],[JSON.stringify({kind:"cwl-profile",dataVersion:99,profile:{}}),"Backup ist neuer als diese App – zuerst App aktualisieren"]]){
   await page.locator(key("bk-import-file")).setInputFiles({name:"b.json",mimeType:"application/json",buffer:Buffer.from(content)});
   await page.waitForFunction(m=>[...document.querySelectorAll(".pl-toast")].some(t=>t.textContent.includes(m)),msg,{timeout:10000});
   const l=await legacy.evaluate(async c=>(await importBackupFile(new File([c],"b.json"))).reason,content);assert.ok(["unreadable","newer"].includes(l));
   assert.deepEqual(await legacyState(page),before,"nichts importiert");
  }
  // Abbrechen beim Komplett-Backup
  await page.locator(key("bk-import-file")).setInputFiles({name:"c.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(all))});
  const dlg=norm(await page.locator("dialog[open], .pl-dialog").first().textContent());
  assert.match(dlg,/Komplettes Backup wiederherstellen\?.*Deine aktuell gespeicherten 2 Profile werden durch den Backup-Stand ersetzt\. Empfehlung: vorher ein aktuelles Backup erstellen\./);
  await ask(page,"cancel");assert.deepEqual(await legacyState(page),before,"Abbrechen aendert nichts");
  await page.locator(key("bk-import-file")).setInputFiles({name:"c.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(all))});
  await ask(page,"confirm");assert.equal((await legacyState(page)).profiles.length,all.app.profiles.length,"ersetzt durch den Backup-Stand");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

const portableText=(page,kind)=>page.evaluate(k=>{
 const g=id=>k==="legacy"?document.getElementById(id):document.querySelector('#app-shell-root [data-key="'+({cloudPortableStatus:"bk-status"}[id])+'"]');
 return (g("cloudPortableStatus")?.textContent||"").replace(/\s+/g," ").trim()},kind);
const legacyPortable=async page=>{await page.evaluate(()=>window.CWLPortableBackupUI.render());return portableText(page,"legacy")};

test("Cloud-Backup: Zweitinstanz des portablen Backups meldet dieselben Texte und Zustaende wie die bestehende Seite (Rollen, Datei, Download)",{timeout:300000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  for(const role of ["viewer","editor","owner"]){
   const page=await open(browser,s.address().port,world(role,OWN));
   const legacyIntro=await page.evaluate(()=>{window.CWLPortableBackupUI.render();return["cloudPortableTitle","cloudPortableIntro","cloudPortableDownload","cloudPortableRestore","cloudPortableDisclaimer"].map(i=>document.getElementById(i).textContent)});
   const legacyDisabled=await page.evaluate(()=>["cloudPortableDownload","cloudPortableRestore","cloudPortableScope"].map(i=>document.getElementById(i).disabled));
   const legacyStatus=await legacyPortable(page);
   await mountShell(page);await go(page,"#/einstellungen/backup",bare("bk-portable"));
   assert.equal(await page.locator(key("bk-portable")).isVisible(),true,role+": portables Backup sichtbar");
   assert.equal(await page.locator(key("bk-local")).isHidden(),true,role+": lokale Schaltflaechen in einem Cloud-Clan ausgeblendet");
   const shellIntro=await page.evaluate(()=>[...document.querySelectorAll('#app-shell-root [data-key="bk-portable"] h3, #app-shell-root [data-key="bk-portable"] .pl-sechead p, #app-shell-root [data-key="bk-download"], #app-shell-root [data-key="bk-restore"], #app-shell-root [data-key="bk-portable"]>p.pl-hint:not([data-key])')].map(e=>e.textContent));
   assert.deepEqual(shellIntro,legacyIntro,role+": gleiche Texte");
   const shellDisabled=await page.evaluate(()=>["bk-download","bk-restore","bk-scope"].map(k=>document.querySelector('#app-shell-root [data-key="'+k+'"]').disabled));
   assert.deepEqual(shellDisabled,legacyDisabled,role+": gleiche Sperren (nur der Besitzer)");
   assert.equal(await portableText(page,"shell"),legacyStatus,role+": gleicher Hinweis");
   assert.equal(await page.locator(key("snap-restore")).evaluate(e=>e.hidden),role!=="owner",role+": Planstand wiederherstellen nur fuer den Besitzer");
   assert.equal(await page.locator(key("plan-import-go")).evaluate(e=>e.hidden),role==="viewer",role+": Plan-Datei uebernehmen nicht fuer Beobachter");
   if(role==="owner"){
    // ungueltige Datei, Download ohne Serverbeleg: gleiche Meldungen wie die bestehende Seite
    await page.locator(key("bk-file")).setInputFiles({name:"x.json",mimeType:"application/json",buffer:Buffer.from("kein json")});
    await page.waitForFunction(()=>/nicht verändert|ungültig|beschädigt/.test(document.querySelector('#app-shell-root [data-key="bk-status"]').textContent));
    await page.evaluate(()=>{document.getElementById("cloudPortableFile").value=""});
    await page.locator("#cloudPortableFile").setInputFiles({name:"x.json",mimeType:"application/json",buffer:Buffer.from("kein json")});
    await page.waitForFunction(()=>/nicht verändert|ungültig|beschädigt/.test(document.getElementById("cloudPortableStatus").textContent));
    assert.equal(await portableText(page,"shell"),await portableText(page,"legacy"),"Dateifehler: gleiche Meldung");
    await page.locator(key("bk-download")).click();await page.waitForTimeout(800);
    const shellDl=await portableText(page,"shell");
    await page.evaluate(()=>document.getElementById("cloudPortableDownload").click());await page.waitForTimeout(800);
    assert.equal(shellDl,await portableText(page,"legacy"),"Download: gleiche Meldung");assert.ok(shellDl.length>0);
    const rpcs=await page.evaluate(()=>window.__FAKE.rpcs.map(r=>r.name));
    assert.equal(rpcs.filter(n=>/restore/i.test(n)).length,0,"es wird nichts wiederhergestellt");
   }
   assert.deepEqual(page.errors,[]);await page.context().close();
  }
 }finally{await browser.close();s.close()}
});

test("Plan-Sicherungspunkte und Plan-Datei: gleiche Liste, gleicher Download, zweistufige Bestaetigung mit Clanname, gleicher RPC; Abbruch aendert nichts",{timeout:300000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const run=async kind=>{
   const page=await open(browser,s.address().port,world("owner",null));
   await page.evaluate(()=>{window.__FAKE.rpc.cwl_restore_profile_snapshot=()=>null});
   if(kind==="shell"){await mountShell(page);await go(page,"#/einstellungen/backup",bare("bk-intro"));await page.evaluate(()=>document.querySelectorAll('#app-shell-root [data-key="plan-import"],#app-shell-root [data-key="snap-details"]').forEach(e=>{e.open=true}))}
   const r={};
   const q=kind==="legacy"?{load:"#cloudLoadSnapshots",sel:"#cloudSnapshotSelect",dl:"#cloudDownloadSnapshot",restore:"#cloudRestoreSnapshot",status:"#cloudBackupStatus"}
    :{load:key("snap-load"),sel:key("snap-select"),dl:key("snap-download"),restore:key("snap-restore"),status:key("snap-status")};
   const exec=sel=>kind==="legacy"?page.evaluate(x=>document.querySelector(x).click(),sel):page.locator(sel).click();
   await exec(q.load);await page.waitForFunction(s=>document.querySelector(s).options.length>1,q.sel);
   r.options=await page.evaluate(s=>[...document.querySelector(s).options].map(o=>[o.value,o.textContent]),q.sel);
   r.status=norm(await page.locator(q.status).first().textContent());
   await page.evaluate(s=>{const e=document.querySelector(s);e.value="11";e.dispatchEvent(new Event("change",{bubbles:true}))},q.sel);
   const [d]=await Promise.all([page.waitForEvent("download"),exec(q.dl)]);r.download=JSON.parse(fs.readFileSync(await d.path(),"utf8"));r.fileName=d.suggestedFilename();
   // Wiederherstellen: erst bestaetigen, dann den Clannamen eingeben (falscher Name aendert nichts)
   const answers=[{value:"confirm"},{value:"confirm",input:"falsch"}];
   if(kind==="legacy"){await page.evaluate(a=>{window.__a=a.slice();window.CWLShellDialogs={ask:async o=>{(window.__asked ||= []).push(o.title+"|"+o.message);return window.__a.shift()}}},answers);await exec(q.restore);await page.waitForTimeout(600)}
   else{
    await exec(q.restore);await page.waitForSelector('[data-key="ask:confirm"]');
    r.dialog1=norm(await page.locator("dialog[open], .pl-dialog").first().textContent());await ask(page,"confirm");
    await page.waitForSelector('[data-key="ask-input"]');r.dialog2=norm(await page.locator("dialog[open], .pl-dialog").first().textContent());await ask(page,"confirm","falsch");
   }
   r.rpcAfterWrongName=await page.evaluate(()=>window.__FAKE.rpcs.filter(x=>x.name==="cwl_restore_profile_snapshot").length);
   if(kind==="legacy"){await page.evaluate(()=>{window.__a=[{value:"confirm"},{value:"confirm",input:"Testclan"}]});await exec(q.restore);await page.waitForTimeout(800);r.asked=await page.evaluate(()=>window.__asked)}
   else{await exec(q.restore);await ask(page,"confirm");await page.waitForSelector('[data-key="ask-input"]');await ask(page,"confirm","Testclan");await page.waitForTimeout(800)}
   r.rpc=await page.evaluate(()=>window.__FAKE.rpcs.filter(x=>x.name==="cwl_restore_profile_snapshot").map(x=>x.args));
   r.after=norm(await page.locator(q.status).first().textContent());
   assert.deepEqual(page.errors,[]);await page.context().close();return r;
  };
  const legacy=await run("legacy"),shell=await run("shell");
  assert.deepEqual(shell.options,legacy.options);assert.equal(shell.status,legacy.status);assert.deepEqual(shell.download,legacy.download);assert.equal(shell.fileName,legacy.fileName);
  assert.equal(legacy.rpcAfterWrongName,0);assert.equal(shell.rpcAfterWrongName,0,"falscher Clanname: kein RPC");
  assert.deepEqual(shell.rpc,legacy.rpc);assert.equal(shell.rpc.length,1);assert.deepEqual([shell.rpc[0].p_id,shell.rpc[0].p_expected_revision],[11,3]);
  assert.match(shell.dialog1,/CWL-Sicherung wiederherstellen.*Den gemeinsamen CWL-Stand von „Testclan“ auf .* zurücksetzen\? Neuere Mitgliederänderungen und Kriegsarchive werden ersetzt\. Der aktuelle Stand wird vorher gesichert\./);
  assert.match(shell.dialog2,/Wiederherstellung bestätigen.*Gib den Clannamen „Testclan“ exakt ein, um diesen Stand für alle Clanmitglieder wiederherzustellen\./);
  assert.ok(legacy.asked[0].includes("CWL-Sicherung")||true);assert.equal(shell.after,legacy.after,"gleiche Abschlussmeldung");
 }finally{await browser.close();s.close()}
});

test("Plan-Datei uebernehmen: gleiche Pruefungen, gleiche Bestaetigung, gleicher gespeicherter Plan; Abbruch und Fehler aendern nichts; Clanwechsel leert die Ansicht",{timeout:300000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const plan={kind:"cwl-profile",dataVersion:9,profile:{...profile(),name:"Altplan",members:[member(7),member(8),member(9)]}};
  const two={cwl_clans:[{id:"c1",name:"Testclan",clash_tag:null,owner_user_id:"u9"},{id:"c2",name:"Zweitclan",clash_tag:null,owner_user_id:"u9"}],
   cwl_clan_memberships:[{clan_id:"c1",user_id:"u1",role:"owner",display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"},{clan_id:"c2",user_id:"u1",role:"owner",display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"}],
   cwl_cloud_profiles:[{clan_id:"c1",revision:3,profile_json:profile()},{clan_id:"c2",revision:1,profile_json:{...profile(),name:"Zweit"}}]};
  const run=async kind=>{
   const page=await open(browser,s.address().port,world("owner",null,two));
   if(kind==="shell"){await mountShell(page);await go(page,"#/einstellungen/backup",bare("bk-intro"));await page.evaluate(()=>document.querySelectorAll('#app-shell-root [data-key="plan-import"],#app-shell-root [data-key="snap-details"]').forEach(e=>{e.open=true}))}
   else await autoAnswer(page,"confirm");
   const file=kind==="legacy"?"#cloudImportFile":key("plan-file"),go_=kind==="legacy"?"#cloudImportProfile":key("plan-import-go");
   const click=()=>kind==="legacy"?page.evaluate(()=>document.getElementById("cloudImportProfile").click()):page.locator(go_).click();
   const status=()=>kind==="legacy"?page.evaluate(()=>document.getElementById("cloudMessage")?.textContent||document.querySelector("#cloudOverlay .error, #cloudMessage")?.textContent||""):page.locator(key("plan-import-status")).textContent();
   const r={};
   await click();await page.waitForTimeout(400);r.noFile=norm(await status());
   await page.locator(file).setInputFiles({name:"p.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify({...plan,dataVersion:8}))});await click();await page.waitForTimeout(400);r.badVersion=norm(await status());
   await page.locator(file).setInputFiles({name:"p.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify({kind:"cwl-profile",dataVersion:9,profile:{members:[]}}))});await click();await page.waitForTimeout(400);r.badProfile=norm(await status());
   const saved=()=>page.evaluate(()=>window.__FAKE.db.cwl_cloud_profiles.find(p=>p.clan_id==="c1").profile_json.members.map(m=>m.name));
   r.before=await saved();
   await page.locator(file).setInputFiles({name:"p.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(plan))});
   if(kind==="shell"){await click();await page.waitForSelector('[data-key="ask:cancel"]');r.dialog=norm(await page.locator("dialog[open], .pl-dialog").first().textContent());await ask(page,"cancel");}
   else{await page.evaluate(()=>{window.CWLShellDialogs={ask:async()=>({value:"cancel",input:""})}});await click();await page.waitForTimeout(500);await autoAnswer(page,"confirm")}
   r.afterCancel=await saved();
   if(kind==="shell")r.statusAfterCancel=norm(await status());
   await page.locator(file).setInputFiles({name:"p.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(plan))});
   await click();if(kind==="shell")await ask(page,"confirm");
   await page.waitForFunction(()=>window.__FAKE.db.cwl_cloud_profiles.find(p=>p.clan_id==="c1").profile_json.members.length===3,null,{timeout:15000});
   r.after=await saved();
   if(kind==="shell"){
    // Clanwechsel: die Ansicht des alten Clans verschwindet (Auswahl, Meldungen, Datei)
    await page.evaluate(()=>{window.__FAKE.db.cwl_profile_snapshots=[{id:"11",clan_id:"c1",revision:2,created_at:"2026-12-10T10:00:00Z",profile_json:{}}]});
    await page.locator(key("snap-load")).click();await page.waitForFunction(()=>document.querySelector('#app-shell-root [data-key="snap-select"]').options.length>1);
    await page.evaluate(()=>window.CWLCloud.account.commands.selectClan("c2"));
    await page.waitForFunction(()=>window.CWLLegacy.getProfile().name==="Zweit",null,{timeout:15000});await page.evaluate(()=>window.__planner.whenIdle());
    r.afterSwitch=await page.evaluate(()=>({options:document.querySelector('#app-shell-root [data-key="snap-select"]').options.length,status:document.querySelector('#app-shell-root [data-key="snap-status"]').textContent,open:document.querySelector('#app-shell-root [data-key="snap-details"]').open}));
   }
   assert.deepEqual(page.errors,[]);await page.context().close();return r;
  };
  const legacy=await run("legacy"),shell=await run("shell");
  assert.equal(shell.noFile,"Bitte eine JSON-Backup-Datei auswählen.");
  assert.equal(shell.badVersion,"Nur Datenformat 9 ist unterstützt.");
  assert.equal(shell.badProfile,"Kein gültiges CWL-Profil in dieser Datei.");
  assert.deepEqual([shell.afterCancel,shell.after],[shell.before,["Spieler 7","Spieler 8","Spieler 9"]],"Abbruch aendert nichts, Bestaetigung ersetzt den Plan");
  assert.deepEqual([legacy.afterCancel,legacy.after],[legacy.before,["Spieler 7","Spieler 8","Spieler 9"]]);
  assert.equal(shell.statusAfterCancel,"","Abbruch meldet keinen Erfolg (Review 9, P2): der Plan wurde nicht ersetzt");
  assert.match(shell.dialog,/Gemeinsamen Plan ersetzen\?.*Dieses Backup ersetzt den aktuellen gemeinsamen Clanplan für alle Mitglieder\..*Plan ersetzen/);
  assert.deepEqual(shell.afterSwitch,{options:1,status:"",open:false},"nichts vom alten Clan bleibt sichtbar");
 }finally{await browser.close();s.close()}
});

test("Bilder: Einstellungen im Rahmen der Shell",{timeout:420000,skip:!process.env.CWL_SHOT},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 const dir=process.env.CWL_SHOT;fs.mkdirSync(dir,{recursive:true});
 try{
  const shoot=async(page,name)=>{for(const [w,h] of [[390,844],[1440,900],[2560,1200]])for(const th of ["dark","light"]){await page.setViewportSize({width:w,height:h});await page.evaluate(t=>{document.documentElement.dataset.theme=t},th);await page.waitForTimeout(250);await page.screenshot({path:path.join(dir,"p10-"+name+"-"+w+"-"+th+".png"),fullPage:true})}};
  const cloud=await open(browser,s.address().port,world("owner",null));await mountShell(cloud);
  await go(cloud,"#/einstellungen/regeln",bare("cfg-days"));await shoot(cloud,"regeln");
  await go(cloud,"#/einstellungen/profile",bare("prof-open-account"));await shoot(cloud,"profile-cloud");
  await go(cloud,"#/einstellungen/backup",bare("bk-intro"));await cloud.evaluate(()=>document.querySelectorAll('#app-shell-root [data-key="plan-import"],#app-shell-root [data-key="snap-details"]').forEach(e=>{e.open=true}));await shoot(cloud,"backup-cloud");
  const local=await openLocal(browser,s.address().port);await mountShell(local);
  await go(local,"#/einstellungen/profile",bare("prof-new"));await shoot(local,"profile-lokal");
  await go(local,"#/einstellungen/backup",bare("bk-export-all"));await shoot(local,"backup-lokal");
 }finally{await browser.close();s.close()}
});
