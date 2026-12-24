"use strict";
// ClashPerk-/Statistik-Import im Statistik-Ueberblick der Shell vs. bestehende Seite: derselbe Importweg (cwl-stats.mjs importSelectedFiles),
// dieselben Dialoge, Meldungen und Schreibzugriffe. Fake-Backend, nie gegen eine echte Datenbank. XLSX-Auswertung selbst: clashperk-*-Tests.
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
const profile=()=>({id:"p1",name:"Testclan",config:{slots:15,days:7},members:[{id:"m1",name:"Spieler 1",townHall:15,participating:true,fixed:false,statuses:Array(7).fill("auto"),threeStar:"unknown",priority:0}],archives:[],locks:Array.from({length:7},()=>({locked:false,lineup:[]}))});
const world=role=>({
 session:{user:{id:"u1",email:"u1@example.invalid"}},users:[{id:"u1",email:"u1@example.invalid",password:"geheim123"}],
 db:{cwl_clans:[{id:"c1",name:"Testclan",clash_tag:OWN,owner_user_id:"u9"}],
  cwl_clan_memberships:[{clan_id:"c1",user_id:"u1",role,display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"},{clan_id:"c1",user_id:"u9",role:"owner",display_name:"Chef",joined_at:"2026-01-01T00:00:00Z"}],
  cwl_cloud_profiles:[{clan_id:"c1",revision:3,profile_json:profile()}],
  cwl_stat_wars:[],cwl_stat_attacks:[],cwl_stat_missed:[],
  cwl_group_archives:[],cwl_own_lineup_archives:[],cwl_change_events:[],cwl_plan_review_state:[],cwl_plan_suggestions:[],cwl_clan_presence:[],cwl_clan_invites:[],cwl_access_blocks:[]}
});
async function open(browser,port,role="owner"){
 const ctx=await browser.newContext({viewport:{width:1280,height:900}});
 const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
 await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());
 await fake.install(page,world(role));
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.CWLCloud?.active===true&&window.CWLCloudStats&&window.CWLLegacy?.getProfile?.()?.members?.length>0,null,{timeout:30000});
 await page.evaluate(()=>window.CWLCloudStats.load(true));
 return page;
}
const mountShell=async page=>{await page.addStyleTag({content:css});await page.evaluate(async()=>{
 const m=await import("./shell-app.mjs?v="+(window.CWLLegacy?.version||"1.74.0")),{createLegacySource}=await import("./shell-legacy-source.mjs?v="+(window.CWLLegacy?.version||"1.74.0"));
 const r=document.createElement("div");r.id="app-shell-root";document.body.append(r);
 window.__planner=await m.mountPlanner(r,{source:createLegacySource(window),expose:true})});
 await page.addStyleTag({content:"body>.app,body>nav.bottomnav{display:none!important}"})};
const go=async(page,hash,sel)=>{await page.evaluate(h=>{location.hash=h},hash);await page.waitForSelector("#app-shell-root "+sel,{timeout:15000});await page.evaluate(()=>window.__planner.whenIdle())};
const norm=t=>String(t||"").replace(/\s+/g," ").trim();
const history=(tag=OWN)=>JSON.stringify({kind:"cwl-stats-history",format:1,clanTag:tag,wars:[{war_key:"cp:1",war_type:"normal",started_at:"2026-11-01T10:00:00Z",team_size:15,opponent_tag:"#Q9QL",opponent_name:"Gegner"}],
 attacks:[{war_key:"cp:1",attacker_tag:"#G9QL",attack_order:1,attacker_name:"Spieler A",attacker_th:null,defender_tag:"#8PYL",defender_name:"Ziel",defender_th:null,stars:3,destruction:100}]});
const rows=page=>page.evaluate(()=>({wars:window.__FAKE.db.cwl_stat_wars.map(w=>w.war_key+"|"+w.clan_id+"|"+w.source),attacks:window.__FAKE.db.cwl_stat_attacks.map(a=>[a.war_key,a.attacker_tag,a.attack_order,a.stars,a.clan_id].join("|"))}));

test("Importanleitung: jeder Absatz und die Beschriftungen stehen unveraendert in der bestehenden Seite",async()=>{
 const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8");
 const {IMPORT_GUIDE,IMPORT_COPY}=await import(require("node:url").pathToFileURL(path.join(root,"planner-ui/components/stats-import-copy.mjs")).href);
 const i=html.indexOf('<details id="statsImportHelp"'),j=html.indexOf("</details>",i);
 const dec=t=>t.replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"');
 const legacy=[...html.slice(i,j).matchAll(/<p>(.*?)<\/p>/gs)].map(m=>norm(dec(m[1].replace(/<[^>]+>/g,""))));
 const shell=IMPORT_GUIDE.map(p=>norm(p.map(x=>x[1]).join("")));
 assert.equal(shell.length,9);assert.deepEqual(shell,legacy);
 for(const t of Object.values(IMPORT_COPY))assert.ok(html.includes(t),"fehlt: "+t);
});

test("Import: Zugriff (Besitzer/Vize sehen den Knopf, Beobachter nur die Anleitung), Abdeckungstext wie die bestehende Seite, Datei-Eingabe bleibt beim Neuzeichnen",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  for(const [role,canImport] of [["owner",true],["editor",true],["viewer",false]]){
   const page=await open(browser,s.address().port,role);await mountShell(page);
   await go(page,"#/statistik",'[data-key="stats-import-help"]');
   assert.equal(await page.locator('#app-shell-root [data-key="stats-import-pick"]').count(),canImport?1:0,role);
   const legacy=norm(await page.evaluate(()=>document.getElementById("statsMissedCoverage").textContent));
   assert.equal(norm(await page.locator('#app-shell-root [data-key="stats-coverage"]').textContent()),legacy,role+": Abdeckungstext");
   assert.equal(legacy,"Noch keine abgeschlossenen Kriege gespeichert.");
   if(canImport){
    const tag=await page.evaluate(()=>{const e=document.querySelector('#app-shell-root [data-key="stats-import-file"]');e.__mark=1;return e.multiple&&/xlsx/.test(e.accept)&&/json/.test(e.accept)});assert.equal(tag,true,"mehrere XLSX- und JSON-Dateien");
    await page.evaluate(()=>window.__planner.refresh?.("db")).catch(()=>{});
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent("cwl:stats-model")));await page.evaluate(()=>window.__planner.whenIdle());
    assert.equal(await page.evaluate(()=>!!document.querySelector('#app-shell-root [data-key="stats-import-file"]')?.__mark),true,"dieselbe Datei-Eingabe nach dem Neuzeichnen");
   }
   assert.deepEqual(page.errors,[]);await page.context().close();
  }
 }finally{await browser.close();s.close()}
});

test("Import ueber die Shell: gleicher Dialog, gleiche Schreibzugriffe und Meldungen wie die bestehende Seite; Abbruch, falscher Clan, kaputte XLSX schreiben nichts",{timeout:300000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const run=async kind=>{
   const page=await open(browser,s.address().port,"owner");
   const feedback=()=>kind==="legacy"?page.evaluate(()=>document.getElementById("statsFeedback").textContent):page.locator('#app-shell-root [data-key="stats-import-feedback"]').textContent();
   const pick=async(name,buf)=>{if(kind==="legacy")await page.locator("#statsImportFile").setInputFiles({name,mimeType:"application/octet-stream",buffer:Buffer.from(buf)});
    else await page.locator('#app-shell-root [data-key="stats-import-file"]').setInputFiles({name,mimeType:"application/octet-stream",buffer:Buffer.from(buf)})};
   const r={};
   if(kind==="shell"){await mountShell(page);await go(page,"#/statistik",'[data-key="stats-import-pick"]')}
   else await page.evaluate(()=>{window.__asked=[];window.CWLShellDialogs={ask:async o=>{window.__asked.push(o);return{value:"cancel",input:""}}}});
   // falscher Clan-Tag und kaputte XLSX: Meldung, nichts geschrieben
   await pick("a.json",history("#9GQ2R"));await page.waitForFunction(()=>true);await page.waitForTimeout(500);r.wrongClan=norm(await feedback());
   await pick("b.xlsx","kein xlsx");await page.waitForTimeout(900);r.badXlsx=norm(await feedback());
   r.rowsAfterErrors=await rows(page);
   // gueltige Datei: Abbruch im Dialog
   if(kind==="shell"){await pick("c.json",history());await page.waitForSelector('[data-key="ask:cancel"]');r.dialog=norm(await page.locator("dialog[open], .pl-dialog").first().textContent());await page.locator('[data-key="ask:cancel"]').click();await page.waitForTimeout(400)}
   else{await pick("c.json",history());await page.waitForTimeout(500);r.dialog=await page.evaluate(()=>window.__asked.at(-1).title+"|"+window.__asked.at(-1).message);await page.evaluate(()=>{window.CWLShellDialogs={ask:async()=>({value:"confirm",input:""})}})}
   r.rowsAfterCancel=await rows(page);
   // bestaetigt
   await pick("c.json",history());
   if(kind==="shell"){await page.waitForSelector('[data-key="ask:confirm"]');await page.locator('[data-key="ask:confirm"]').click()}
   await page.waitForFunction(()=>window.__FAKE.db.cwl_stat_wars.length===1,null,{timeout:15000});await page.waitForTimeout(600);
   r.rowsAfter=await rows(page);r.done=norm(await feedback());
   assert.deepEqual(page.errors,[]);await page.context().close();return r;
  };
  const legacy=await run("legacy"),shell=await run("shell");
  assert.match(shell.wrongClan,/^Import fehlgeschlagen: Ungültige Statistik-Datei oder falscher Clan-Tag\.$/);assert.equal(shell.wrongClan,legacy.wrongClan);
  assert.match(shell.badXlsx,/^Import fehlgeschlagen: /);assert.equal(shell.badXlsx,legacy.badXlsx);
  assert.deepEqual([shell.rowsAfterErrors,shell.rowsAfterCancel],[{wars:[],attacks:[]},{wars:[],attacks:[]}],"nichts geschrieben");
  assert.deepEqual(legacy.rowsAfterCancel,shell.rowsAfterCancel);
  assert.match(shell.dialog,/Kampfverlauf importieren.*1 Kriege, 1 Angriffe und 0 dokumentierte verpasste Angriffe in 0 Einträgen übernehmen\? Bereits vorhandene Einträge werden aktualisiert statt doppelt angelegt\. Der CWL-Plan bleibt unverändert\..*Importieren/);
  assert.ok(legacy.dialog.includes("Kampfverlauf importieren")&&legacy.dialog.includes("1 Kriege, 1 Angriffe"));
  assert.deepEqual(shell.rowsAfter,legacy.rowsAfter);assert.equal(shell.rowsAfter.wars.length,1);assert.equal(shell.rowsAfter.attacks.length,1);
  assert.equal(shell.done,legacy.done);assert.match(shell.done,/^✓ Historie importiert: 1 Kriege, 1 Angriffe, 0 verpasste Angriffe \(0 Einträge\)\.$/);
 }finally{await browser.close();s.close()}
});

test("Import: Beobachter wird vom Statistikmodul abgelehnt (Befehl ohne Knopf)",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const page=await open(browser,s.address().port,"viewer");
  const r=await page.evaluate(async t=>await window.CWLCloudStats.importFiles([new File([t],"a.json")]),history());
  assert.equal(r.ok,false);assert.match(r.message,/Nur Besitzer\/Vize können importieren\./);
  assert.deepEqual((await rows(page)),{wars:[],attacks:[]});assert.equal((await page.evaluate(()=>window.CWLCloudStats.getImportInfo())).canImport,false);
 }finally{await browser.close();s.close()}
});

test("Importvorschau am iPhone: Zahlen als Zeilen, Dateiliste eingeklappt, keine Zeile verloren, Knopf erreichbar",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const page=await open(browser,s.address().port,"owner");await page.setViewportSize({width:390,height:740});await mountShell(page);
  const files=Array.from({length:19},(_,i)=>"testclan_normal_war_attacks_2026_"+String(i+1).padStart(2,"0")+"_lange_dateibezeichnung.xlsx · Angriffe CW · 3 Kriege");
  const message="Übersicht\nDateien: 19\n\nTestclan · 12 normale CWs · 14 CWL-Tage\nNeue Kriege: 4 · bereits vorhanden: 22\nKonflikte: 0\n\nGeprüfte Dateien\n"+files.join("\n")+"\n\nHinweis: Zeiträume bleiben getrennt.";
  await page.evaluate(m=>{window.__answer=window.CWLShellDialogs.ask({title:"ClashPerk-Historie prüfen",message:m,buttons:[{value:"confirm",text:"Geprüfte Kriege übernehmen",primary:true},{value:"cancel",text:"Abbrechen"}]})},message);
  const dlg=page.locator("dialog.pl-dialog[open]");await dlg.waitFor();
  const info=await dlg.evaluate(d=>{const b=d.querySelector('[data-key="ask:confirm"]').getBoundingClientRect(),files=d.querySelector("details.pl-msg-files");
   return{text:d.querySelector(".pl-msg").textContent,open:files.open,count:files.querySelectorAll("li").length,blocks:d.querySelectorAll(".pl-msg-block").length,
    reachable:b.top>=0&&b.bottom<=innerHeight,overflow:d.scrollWidth-d.clientWidth}});
  for(const line of message.split("\n").filter(Boolean).filter(l=>l!=="Geprüfte Dateien"))assert.ok(norm(info.text).replace(/ /g,"").includes(line.replace(/ /g,"")),"Zeile fehlt: "+line);
  assert.equal(info.open,false);assert.equal(info.count,19);assert.equal(info.blocks,3);
  assert.equal(info.reachable,true,"Übernehmen ohne Scrollen erreichbar");assert.ok(info.overflow<=0,"kein seitliches Scrollen");
  await dlg.locator("details.pl-msg-files summary").click();assert.equal(await dlg.locator("details.pl-msg-files li").first().isVisible(),true);
  if(process.env.CWL_SHOT){fs.mkdirSync(process.env.CWL_SHOT,{recursive:true});await page.screenshot({path:path.join(process.env.CWL_SHOT,"import-dialog-390.png")})}
  await dlg.locator('[data-key="ask:cancel"]').click();assert.equal((await page.evaluate(()=>window.__answer)).value,"cancel");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Bilder: Import im Statistik-Ueberblick",{timeout:300000,skip:!process.env.CWL_SHOT},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 const dir=process.env.CWL_SHOT;fs.mkdirSync(dir,{recursive:true});
 try{
  const page=await open(browser,s.address().port,"owner");await mountShell(page);await go(page,"#/statistik",'[data-key="stats-import-help"]');
  const shoot=async name=>{for(const [w,h] of [[390,844],[1440,900],[2560,1200]])for(const th of ["dark","light"]){await page.setViewportSize({width:w,height:h});await page.evaluate(t=>{document.documentElement.dataset.theme=t},th);await page.waitForTimeout(250);await page.screenshot({path:path.join(dir,"p11-"+name+"-"+w+"-"+th+".png"),fullPage:true})}};
  await page.evaluate(()=>document.querySelector('#app-shell-root [data-key="stats-import-help"]').open=true);await shoot("import-leer");
  await page.locator('#app-shell-root [data-key="stats-import-file"]').setInputFiles({name:"c.json",mimeType:"application/json",buffer:Buffer.from(history())});
  await page.waitForSelector('[data-key="ask:confirm"]');await page.locator('[data-key="ask:confirm"]').click();
  await page.waitForFunction(()=>window.__FAKE.db.cwl_stat_wars.length===1,null,{timeout:15000});await page.waitForTimeout(1500);await page.evaluate(()=>window.__planner.whenIdle());
  await shoot("import-danach");
 }finally{await browser.close();s.close()}
});
