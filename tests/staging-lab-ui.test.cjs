const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {execFileSync}=require("node:child_process");
const {chromium,webkit}=require("playwright");
const engine=process.env.LAB_BROWSER==="webkit"?webkit:chromium;
const ORIGIN="https://cwl-planer-test.github.io";
const root=path.resolve(__dirname,"..");
function bundle(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"lab-ui-"));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const out=path.join(dir,"dist");
 execFileSync(process.execPath,["scripts/staging/build.cjs",out],{cwd:root,env:{...process.env,CWL_OFFLINE_TEST:"1",CWL_STAGING_PUBLISHABLE_KEY:"sb_publishable_synthetic_test_1234567890"}});
 return out;
}
const page=(admin,scope="practice")=>`<!doctype html><meta charset=utf-8><body><main id="view-more"><button class="more-tile" data-more-action="help">Hilfe</button></main>
<script>
window.calls=[];const clan={id:"c1",name:"Praxis Eins",tag:"#2PP",kind:"practice",createdAt:null,lastResetAt:null,snapshots:0,members:[]};const simc={id:"s1",name:"SIM Labor",tag:"#2PP0",kind:"sim",createdAt:null,snapshots:0,members:[]};
window.__cwlStagingSb={auth:{getSession:async()=>({data:{session:{}}}),onAuthStateChange(){}},
 functions:{invoke:async(n,o)=>{calls.push(["fn",n,o.body]);return{data:{ok:true,summary:{members:12,currentWar:"notInWar"}}}}},
 rpc:async(n,a)=>{calls.push([n,a]);
  if(n==="cwl_lab_whoami")return{data:{admin:${admin},scope:"${scope}",schemaVersion:"20261217190000"}};
  if(!${admin})return{error:{message:"keine Berechtigung"}};
  if(n==="cwl_lab_list_clans")return{data:window.simOnly?[simc]:(window.withSim?[clan,simc]:[clan])};
  if(n==="cwl_lab_sim_state")return{data:{rows:window.simRows||0,tables:[]}};
  if(n==="cwl_lab_sim_record"){window.recN=(window.recN||0)+1;if((window.failRec||[]).includes(window.recN))return{error:{message:"Netzwerkfehler"}};if((window.rejectRec||[]).includes(window.recN))return{data:"conflicting_attacks"};window.simRows=(window.simRows||0)+1;return{data:"saved"}}
  if(n==="cwl_lab_sim_profile"){if(window.failProf)return{error:{message:"Profil gesperrt"}};return{data:{ok:true,members:a.p_profile?a.p_profile.members.length:0,revision:1}}}
  if(n==="cwl_lab_sim_cwl_archive"){if(window.failArch)return{error:{message:"Archiv gesperrt"}};return{data:{ok:true,season:a.p_season,day:a.p_day,state:a.p_lineup.state}}}
  if(n==="cwl_lab_snapshots")return{data:[]};
  if(n==="cwl_lab_sync_status")return{data:{}};
  if(n==="cwl_lab_reset_preview")return{data:{rows:5,digest:"d1",keeps:"Konten bleiben",tables:[{table:"public.cwl_stat_wars",rows:5}]}};
  if(n==="cwl_lab_mirror_status")return{data:window.mirrors||[]};
  if(n==="cwl_lab_mirror_upload_begin"){window.header=a.p_header;return{data:"up1"}}
  if(n==="cwl_lab_mirror_upload_part")return{data:null};
  if(n==="cwl_lab_mirror_upload_preview")return{data:{sourceCreatedAt:window.header.createdAt,clans:[{tag:"#2PPP",name:"Quelle",unknown:window.unknownCols||[],tables:{"public.cwl_stat_wars":3,"public.cwl_stat_attacks":1200},existing:window.existing||null}]}};
  if(n==="cwl_lab_mirror_upload_apply"){window.mirrors=[{clanId:"m1",name:"Quelle (Spiegel)",tag:"#2PPP",changed:false,sourceCreatedAt:window.header.createdAt,importedAt:window.header.createdAt}];return{data:{ok:true,clans:[{clanId:"m1",tag:"#2PPP",rows:1203}]}}}
  if(n==="cwl_lab_mirror_delete"){window.mirrors=[];return{data:{ok:true}}}
  if(n==="cwl_lab_reset_apply")return a.p_confirm_name==="Praxis Eins"?{data:{removedRows:5,afterRows:0}}:{error:{message:"Bestätigung: Clanname stimmt nicht"}};
  return{data:null}}};
</script><script type="module" src="/cwl-test-lab.mjs"></script>`;
async function open(t,code,html){
 const b=await engine.launch();t.after(()=>b.close());
 const ctx=await b.newContext({viewport:{width:390,height:844}}),p=await ctx.newPage();
 await p.route(ORIGIN+"/**",r=>{const u=new URL(r.request().url());
  const f=path.join(code,path.basename(u.pathname));
  if(u.pathname.endsWith(".mjs")&&fs.existsSync(f))return r.fulfill({contentType:"text/javascript",body:fs.readFileSync(f,"utf8")});
  if(u.pathname==="/stand.json")return r.fulfill({contentType:"application/json",body:'{"app":"abcdef0123456789"}'});
  return r.fulfill({contentType:"text/html",body:html})});
 await p.goto(ORIGIN+"/x.html");return p;
}
test("Admin sieht das TEST-Labor; Reset verlangt Vorschau und korrekte Namensbestätigung",async t=>{
 const code=bundle(t),p=await open(t,code,page(true));
 await p.waitForSelector("#cwl-lab-tile");await p.click("#cwl-lab-tile");
 await p.waitForSelector("#cwl-lab-panel");await p.waitForSelector("text=TEST-LABOR · nur Testprojekt");
 assert.match(await p.textContent("#cwl-lab-panel"),/TEST-LABOR · nur Testprojekt/);
 await p.click("role=tab[name=\"Zurücksetzen & Wiederherstellen\"]");await p.check('[data-set="import"]');await p.click("role=button[name=\"Vorschau\"]");await p.waitForSelector("text=5 Zeilen würden gelöscht");
 await p.fill('input[placeholder^="Zur Bestätigung"]',"falsch");await p.click("text=Endgültig zurücksetzen");
 await p.waitForSelector("text=Clanname stimmt nicht");
 assert.equal(await p.isChecked('[data-set="import"]'),true,"Auswahl bleibt nach Fehler erhalten");
 await p.click("role=button[name=\"Vorschau\"]");await p.waitForSelector("text=5 Zeilen würden gelöscht");
 await p.fill('input[placeholder^="Zur Bestätigung"]',"Praxis Eins");await p.click("text=Endgültig zurücksetzen");
 await p.waitForSelector("text=Zurückgesetzt: 5 Zeilen");
 const apply=(await p.evaluate(()=>calls)).filter(c=>c[0]==="cwl_lab_reset_apply");
 assert.equal(apply.length,2);assert.equal(apply[1][1].p_digest,"d1");assert.equal(apply[1][1].p_snapshot,true);
 await p.click("role=tab[name=\"Echter Clan\"]");await p.click("text=Jetzt synchronisieren");await p.waitForSelector("text=Sync erfolgreich: 12 Mitglieder");
 assert.deepEqual((await p.evaluate(()=>calls)).find(c=>c[0]==="fn").slice(1),["coc-lab-sync",{clanId:"c1"}]);
});
test("Simulation im Labor: Szenario läuft schrittweise, Quelle synthetisch, nichts wird geschrieben",async t=>{
 const code=bundle(t),p=await open(t,code,page(true));
 await p.waitForSelector("#cwl-lab-tile");await p.click("#cwl-lab-tile");await p.click("role=tab[name=\"Simulation\"]");await p.waitForSelector("text=Hier läuft ein erfundenes Spielgeschehen");
 await p.selectOption('select[aria-label="Szenario"]',"cw-lifecycle");
 await p.click("text=Alle Schritte");await p.waitForSelector("text=Ende bestätigt");
 const text=await p.textContent("#cwl-lab-panel");
 assert.match(text,/2 mit verpasstem Angriff/);assert.match(text,/erfunden/);assert.equal(await p.locator('#cwl-lab-panel details[open]').count(),0,"technische Angaben und Erweitert sind eingeklappt");
 const writes=(await p.evaluate(()=>calls)).filter(c=>/reset_apply|restore|create_practice|set_member|delete/.test(c[0]));
 assert.equal(writes.length,0);
});
test("Simulationsclan: Schreibmodus nur mit Auswahl, schreibt über cwl_lab_sim_record in den eigenen Simulationsclan",async t=>{
 const code=bundle(t),p=await open(t,code,page(true).replace("window.calls=[];","window.calls=[];window.withSim=true;"));
 await p.waitForSelector("#cwl-lab-tile");await p.click("#cwl-lab-tile");await p.click("role=tab[name=\"Simulation\"]");await p.waitForSelector("#cwl-lab-simwrite");
 await p.selectOption('select[aria-label="Szenario"]',"cw-lifecycle");
 await p.click("text=Alle Schritte");await p.waitForSelector("text=Ende bestätigt");
 assert.equal((await p.evaluate(()=>calls)).filter(c=>c[0]==="cwl_lab_sim_record").length,0,"ohne Auswahl keine Schreibzugriffe");
 await p.click("text=Neu starten");
 await p.check("#cwl-lab-simwrite");await p.click("text=Alle Schritte");await p.waitForSelector("text=→ saved");
 const rec=(await p.evaluate(()=>calls)).filter(c=>c[0]==="cwl_lab_sim_record");
 assert.ok(rec.length>=2);assert.ok(rec.every(c=>c[1].p_clan==="s1"&&c[1].p_war.source_clash_tag==="#2PP0"),"nur Simulationsclan mit passendem Tag");
 await p.waitForSelector("text=Zeilen: "+rec.length);
});
test("Simulation: komplette CWL schreibt je Tag Krieg und Gruppen-/Aufstellungsarchiv in den eigenen Simulationsclan; Archivfehler stoppt den Schritt",async t=>{
 const code=bundle(t),p=await open(t,code,page(true).replace("window.calls=[];","window.calls=[];window.withSim=true;"));
 await p.waitForSelector("#cwl-lab-tile");await p.click("#cwl-lab-tile");await p.click("role=tab[name=\"Simulation\"]");await p.waitForSelector("#cwl-lab-simwrite");
 await p.selectOption('select[aria-label="Szenario"]',"cwl-complete");await p.check("#cwl-lab-simwrite");
 await p.evaluate(()=>{window.failArch=true});await p.click("role=button[name=\"Schritt\"]");await p.waitForSelector("text=Archiv gesperrt");
 assert.equal((await p.evaluate(()=>calls)).filter(c=>c[0]==="cwl_lab_sim_cwl_archive").length,1);
 await p.evaluate(()=>{window.failArch=false});await p.click("text=Alle Schritte");await p.waitForSelector("text=CWL Tag 7 beendet");
 const arch=(await p.evaluate(()=>calls)).filter(c=>c[0]==="cwl_lab_sim_cwl_archive");
 assert.ok(arch.length>=8,"Archiv je Tag geschrieben: "+arch.length);
 assert.ok(arch.every(c=>c[1].p_clan==="s1"&&c[1].p_group.clanTag==="#2PP0"&&c[1].p_season==="2026-12"),"nur eigener Simulationsclan");
 assert.deepEqual(arch.slice(-3).map(c=>[c[1].p_day,c[1].p_lineup.state]),[[6,"warEnded"],[7,"inWar"],[7,"warEnded"]]);
 await p.waitForSelector("text=Gruppe und Aufstellung Tag 7 archiviert");
});
test("Simulation: Mitten im CWL starten (Schritt 3), danach nächster Tag; Roster und Raid schreiben über die regulären Wege",async t=>{
 const code=bundle(t),p=await open(t,code,page(true).replace("window.calls=[];","window.calls=[];window.withSim=true;"));
 await p.waitForSelector("#cwl-lab-tile");await p.click("#cwl-lab-tile");await p.click("role=tab[name=\"Simulation\"]");await p.waitForSelector("#cwl-lab-simwrite");
 await p.selectOption('select[aria-label="Szenario"]',"cwl-7-days");await p.check("#cwl-lab-simwrite");
 await p.click('summary:has-text("Erweitert")');await p.fill('input[aria-label="Mit Schritt beginnen"]',"3");await p.dispatchEvent('input[aria-label="Mit Schritt beginnen"]',"change");
 await p.click("role=button[name=\"Schritt\"]");await p.waitForSelector("text=Zeilen: 3");
 const n=async()=>(await p.evaluate(()=>calls)).filter(c=>c[0]==="cwl_lab_sim_record");
 assert.equal((await n()).length,3,"Schritte 1 und 2 vorab, Schritt 3 sichtbar, alles geschrieben");
 const keys=(await n()).map(c=>c[1].p_war.war_key);assert.equal(new Set(keys).size,3,"drei verschiedene Kriegstage");
 await p.click("role=button[name=\"Schritt\"]");await p.waitForSelector("text=Zeilen: 4");assert.equal((await n()).length,4,"nächster Tag = genau ein weiterer Krieg");
 await p.click("text=Neu starten");
 if(!(await p.isVisible('input[aria-label="Mit Schritt beginnen"]')))await p.click('summary:has-text("Erweitert")');
 await p.fill('input[aria-label="Mit Schritt beginnen"]',"1");await p.dispatchEvent('input[aria-label="Mit Schritt beginnen"]',"change");
 await p.selectOption('select[aria-label="Szenario"]',"roster-join-leave");await p.click("role=button[name=\"Schritt\"]");
 await p.waitForFunction(()=>calls.some(c=>c[0]==="cwl_lab_sim_roster"));
 const ro=(await p.evaluate(()=>calls)).filter(c=>c[0]==="cwl_lab_sim_roster");assert.equal(ro.length,1);assert.ok(ro[0][1].p_members.length===12&&ro[0][1].p_clan==="s1"&&/^2026-12-01T/.test(ro[0][1].p_at));
 await p.selectOption('select[aria-label="Szenario"]',"raid-weekend");await p.click("role=button[name=\"Schritt\"]");await p.click("role=button[name=\"Schritt\"]");
 await p.waitForFunction(()=>calls.filter(c=>c[0]==="cwl_lab_sim_raid").length>=2);
});
test("Simulation: Speicherfehler stoppt den Fortschritt (Vorlauf und Einzelschritt), nichts läuft stillschweigend mit Lücke weiter",async t=>{
 const code=bundle(t),p=await open(t,code,page(true).replace("window.calls=[];","window.calls=[];window.withSim=true;window.failRec=[2];"));
 await p.waitForSelector("#cwl-lab-tile");await p.click("#cwl-lab-tile");await p.click("role=tab[name=\"Simulation\"]");await p.waitForSelector("#cwl-lab-simwrite");
 await p.selectOption('select[aria-label="Szenario"]',"cwl-7-days");await p.check("#cwl-lab-simwrite");
 await p.click('summary:has-text("Erweitert")');await p.fill('input[aria-label="Mit Schritt beginnen"]',"3");await p.dispatchEvent('input[aria-label="Mit Schritt beginnen"]',"change");
 await p.click("role=button[name=\"Schritt\"]");await p.waitForSelector("text=Vorlauf unvollständig bei Schritt 2");
 let rec=(await p.evaluate(()=>calls)).filter(c=>c[0]==="cwl_lab_sim_record");
 assert.equal(rec.length,2,"Tag 1 gespeichert, Tag 2 Fehler, Tag 3 nie versucht");
 // sauberer Neustart: derselbe Vorlauf läuft jetzt komplett (der Fehler war einmalig)
 await p.click("role=button[name=\"Schritt\"]");await p.waitForSelector("text=Zeilen: 4");
 rec=(await p.evaluate(()=>calls)).filter(c=>c[0]==="cwl_lab_sim_record");assert.equal(rec.length,5,"2 + erneuter Lauf mit 3 Tagen");
 // Einzelschritt: Fehler beim nächsten Tag lässt den Ablauf stehen; Wiederholen schreibt genau diesen Tag
 await p.evaluate(()=>{window.failRec=[6]});
 await p.click("role=button[name=\"Schritt\"]");await p.waitForSelector("text=konnte nicht gespeichert werden");
 await p.click("role=button[name=\"Schritt\"]");await p.waitForSelector("text=Zeilen: 5");
 const days=(await p.evaluate(()=>calls)).filter(c=>c[0]==="cwl_lab_sim_record").map(c=>c[1].p_war.war_key);
 assert.equal(days[days.length-1],days[days.length-2],"derselbe Tag wird wiederholt, kein Tag übersprungen");
 // fachliche Ablehnung im Vorlauf stoppt ebenfalls
 await p.evaluate(()=>{window.rejectRec=[8]});await p.click("text=Neu starten");await p.click("role=button[name=\"Schritt\"]");await p.waitForSelector("text=abgelehnt: conflicting_attacks");
});
test("Roll-/Szenarien-Anzeige: Raid, Ranked, Grind, CWL laufen im Labor",async t=>{
 const code=bundle(t),p=await open(t,code,page(true));
 await p.waitForSelector("#cwl-lab-tile");await p.click("#cwl-lab-tile");await p.click("role=tab[name=\"Simulation\"]");await p.waitForSelector('select[aria-label="Szenario"]');
 for(const [sc,expect] of [["raid-weekend","conflicting_season"],["ranked-weeks","identity_or_scope_mismatch"],["grind-battlelog","mehrdeutig"],["cwl-7-days","6 mit verpasstem|1 mit verpasstem"]]){
  await p.selectOption('select[aria-label="Szenario"]',sc);await p.click("text=Alle Schritte");
  await p.waitForFunction(re=>new RegExp(re).test(document.getElementById("cwl-lab-panel").textContent),expect);
 }
});
test("Kein Testadmin: keine Kachel; Layout ohne Überlauf bei 390/820/1280/2560",async t=>{
 const code=bundle(t);
 const q=await open(t,code,page(false));await q.waitForTimeout(800);
 assert.equal(await q.locator("#cwl-lab-tile").count(),0);
 const p=await open(t,code,page(true));await p.waitForSelector("#cwl-lab-tile");await p.click("#cwl-lab-tile");await p.waitForSelector("#cwl-lab-panel");
 for(const w of[320,390,820,1280,2560]){await p.setViewportSize({width:w,height:900});
  const over=await p.evaluate(()=>{const e=document.getElementById("cwl-lab-panel");return e.scrollWidth-e.clientWidth});
  assert.ok(over<=1,"Überlauf bei "+w);}
});

test("Übersicht: Statuskarten, Szenario „Aufbauen“ ersetzt die Simulationsdaten und schreibt Krieg + Archiv; Abnahme-Checkliste bleibt je Stand gespeichert",async t=>{
 const code=bundle(t),p=await open(t,code,page(true).replace("window.calls=[];","window.calls=[];window.withSim=true;"));
 await p.waitForSelector("#cwl-lab-tile");await p.click("#cwl-lab-tile");await p.waitForSelector("text=Abnahme-Checkliste");
 assert.equal(await p.getAttribute('role=tab[name="Übersicht"]',"aria-selected"),"true","Übersicht ist der Startreiter");
 assert.match(await p.textContent(".lab-status"),/Praxis Eins[\s\S]*SIM Labor/);
 // Das Schreib-Szenario steht oben; reine Anzeige-Szenarien sind eingeklappt
 assert.equal(await p.locator('[data-scn]').first().getAttribute("data-scn"),"cwl-complete");
 assert.equal(await p.locator('details:has-text("Weitere Prüfszenarien") [data-scn="ranked-weeks"] button:has-text("Aufbauen")').count(),0,"Anzeige-Szenarien haben kein Aufbauen");
 await p.click('[data-scn="cwl-complete"] button:has-text("Aufbauen")');await p.waitForSelector("text=Szenario „Komplette CWL");
 const calls=await p.evaluate(()=>calls);
 const idx=n=>calls.findIndex(c=>c[0]===n);
 assert.ok(idx("cwl_lab_sim_reset")>=0&&idx("cwl_lab_sim_reset")<idx("cwl_lab_sim_record"),"erst zurücksetzen, dann schreiben");
 assert.equal(calls.filter(c=>c[0]==="cwl_lab_sim_record").length,8);assert.equal(calls.filter(c=>c[0]==="cwl_lab_sim_cwl_archive").length,8);
 const prof=calls.filter(c=>c[0]==="cwl_lab_sim_profile");assert.equal(prof.length,9,"1× Zurücksetzen (null) + 8 Profilstände");assert.equal(prof[0][1].p_profile,null);
 assert.ok(idx("cwl_lab_sim_profile")>idx("cwl_lab_sim_reset"),"Profil erst nach dem Zurücksetzen");
 assert.deepEqual(prof.slice(1).map(c=>c[1].p_profile.locks.filter(l=>l.locked).length),[1,2,3,4,5,6,6,7],"gesperrte Tage wachsen mit dem CWL-Stand");
 assert.ok(calls.filter(c=>/sim_record|sim_cwl_archive|sim_reset|sim_profile/.test(c[0])).every(c=>c[1].p_clan==="s1"),"nur Simulationsclan");
 await p.click('role=tab[name="Übersicht"]');
 // Checkliste: abhaken, zählt, übersteht Neuladen der Ansicht (localStorage, an den Stand gebunden)
 await p.check('[data-accept="cwl"]');await p.waitForSelector("text=1 von 9 geprüft");
 assert.match(await p.evaluate(()=>Object.keys(localStorage).join(",")),/cwl-lab-accept-v1:abcdef01/);
 await p.click("text=Schließen");await p.click("#cwl-lab-tile");await p.waitForSelector("text=1 von 9 geprüft");
 assert.equal(await p.isChecked('[data-accept="cwl"]'),true);
 await p.click("text=Protokoll kopieren");await p.waitForSelector("text=/Zwischenablage kopiert|unten markieren/");
});
test("Mitten in der CWL: Szenario schreibt vier Kriegsstände samt Planerprofil (Tag 1–3 gesperrt, Reserve im Profil)",async t=>{
 const code=bundle(t),p=await open(t,code,page(true).replace("window.calls=[];","window.calls=[];window.withSim=true;"));
 await p.waitForSelector("#cwl-lab-tile");await p.click("#cwl-lab-tile");await p.waitForSelector("text=Abnahme-Checkliste");
 await p.click('[data-scn="cwl-mid"] button:has-text("Aufbauen")');await p.waitForSelector("text=/Szenario „CWL mitten drin/");
 const prof=(await p.evaluate(()=>calls)).filter(c=>c[0]==="cwl_lab_sim_profile");
 assert.equal(prof.length,5);const last=prof[4][1].p_profile;
 assert.equal(last.members.length,20);assert.deepEqual(last.locks.map(l=>l.locked),[true,true,true,false,false,false,false]);
 assert.ok(await p.textContent("#cwl-lab-panel").then(x=>/Planerprofil \(20 Mitglieder\)/.test(x)),"Protokoll nennt das geschriebene Profil");
 // Schlägt das Profil fehl, ist das Szenario sichtbar unvollständig statt stillschweigend „ok“
 await p.evaluate(()=>{window.failProf=true});await p.click('role=tab[name="Übersicht"]');await p.click('[data-scn="cwl-mid"] button:has-text("Aufbauen")');
 await p.waitForSelector("text=/Profil gesperrt|unvollständig|Fehler/");
});
test("Einbindung: mit Erweiterungsregister der neuen Oberfläche wird keine Kachel gesetzt; mountTestLab rendert nur in den Container und räumt auf",async t=>{
 const code=bundle(t),html=page(true).replace("window.calls=[];","window.calls=[];window.CWLShellExtensions={items:[],register(e){this.items.push(e)}};");
 const p=await open(t,code,html);
 await p.waitForFunction(()=>window.CWLShellExtensions.items.length===1);
 assert.equal(await p.locator("#cwl-lab-tile").count(),0,"keine eigene Kachel, wenn die Oberfläche einen Erweiterungspunkt hat");
 const e=await p.evaluate(()=>{const x=CWLShellExtensions.items[0];return{id:x.id,label:x.label,group:x.group,badge:x.badge,hasMount:typeof x.mount==="function"}});
 assert.deepEqual(e,{id:"test-lab",label:"TEST-Labor",group:"more",badge:"TEST",hasMount:true});
 await p.evaluate(()=>{const c=document.createElement("div");c.id="host";document.body.append(c);window.__cleanup=CWLShellExtensions.items[0].mount(c,{role:"owner"})});
 await p.waitForSelector("#host >> text=Abnahme-Checkliste");
 assert.equal(await p.locator("#cwl-lab-panel").count(),0,"kein Vollbild-Overlay im eingebetteten Modus");
 assert.equal(await p.locator("#host >> text=Schließen").count(),0,"kein eigener Schließen-Knopf");
 assert.equal(await p.evaluate(()=>getComputedStyle(document.getElementById("host")).position),"static","Container bleibt im Seitenfluss");
 await p.evaluate(()=>window.__cleanup());
 assert.equal(await p.evaluate(()=>document.getElementById("host").childElementCount),0,"Aufräumen leert den Container");
});

test("Einbindung: antwortet das Labor vor dem Start der neuen Oberfläche, wartet der Eintrag in deren Warteschlange (Kachel bleibt für die bestehende)",async t=>{
 const code=bundle(t),p=await open(t,code,page(true));
 await p.waitForSelector("#cwl-lab-tile");
 assert.deepEqual(await p.evaluate(()=>(window.CWLShellExtensionQueue||[]).map(e=>e.id)),["test-lab"]);
 // die Oberfläche startet später und übernimmt die Warteschlange
 const source=require("node:fs").readFileSync(require("node:path").join(__dirname,"..","planner-ui","extensions.mjs"),"utf8").replace(/^import .*$/m,"const iconNames=[\"more\"];").replace(/^export /gm,"");
 assert.deepEqual(await p.evaluate(src=>new Function(src+";return installRegistry(window).visibleFor(\"owner\").map(e=>e.id)")(),source),["test-lab"]);
});

test("Labor-Reiter LIVE-Spiegel: Datei (JSON und CSV) prüfen, Übersicht, bewusstes Ersetzen, Laden, Entfernen; nicht für das CI-Konto",async t=>{
 const code=bundle(t),p=await open(t,code,page(true));
 await p.evaluate(()=>{window.fetch=async()=>({ok:true,text:async()=>"select 1 -- values ('#DEIN_CLANTAG', 'DEINE_LOGIN_EMAIL')"});
  Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async v=>{window.copied=v},readText:async()=>window.clip}})});
 await p.locator("#cwl-lab-tile").click();await p.getByRole("tab",{name:"LIVE-Spiegel"}).click();
 const copy=p.locator('[data-mirror="copy"]');
 await copy.click();await p.getByText("Bitte die E-Mail eintragen").waitFor();assert.equal(await p.evaluate(()=>window.copied),undefined);
 await p.locator('[data-mirror="mail"]').fill("o'x@example.invalid");await copy.click();await p.getByText("Abfrage kopiert").waitFor();
 assert.equal(await p.evaluate(()=>window.copied),"select 1 -- values ('*', 'o''x@example.invalid')");
 await p.getByText("Nur bestimmte Clans").click();await p.locator('[data-mirror="tags"]').fill("2ppp, #abc");await copy.click();
 await p.waitForFunction(()=>window.copied.includes("#ABC"));
 assert.equal(await p.evaluate(()=>window.copied),"select 1 -- values ('#2PPP', 'o''x@example.invalid'), ('#ABC', 'o''x@example.invalid')");
 await p.evaluate(()=>{window.clip=JSON.stringify([{mirror:JSON.stringify({format:"cwl-live-mirror",version:1,createdAt:"2026-12-22T08:00:00Z",clans:[{tag:"#2PPP",sourceRows:{"private.cwl_grind_donation_samples":1500},tables:{"private.cwl_grind_donation_samples":[{}]}}]})}])});
 await p.locator('[data-mirror="paste"]').click();await p.getByText("Quelle (#2PPP)").waitFor();
 assert.match(await p.locator('[data-mirror="omitted"]').textContent(),/^1\.499 Zeilen Sammelprotokolle bleiben in LIVE/);
 // Hochgeladen wird in Paketen: Kopf ohne Zeilen, dann je Tabelle höchstens 2000 Zeilen und rund 800 kB.
 const sent=await p.evaluate(()=>({header:window.header,part:window.calls.find(c=>c[0]==="cwl_lab_mirror_upload_part")[1]}));
 assert.deepEqual(sent.header.clans[0].tables,{});assert.deepEqual([sent.part.p_clan,sent.part.p_table,sent.part.p_part,sent.part.p_rows.length],[0,"private.cwl_grind_donation_samples",0,1]);
 const sizes=await p.evaluate(async()=>{const{mirrorParts}=await import("./cwl-test-lab.mjs");const rows=Array.from({length:5000},(_,i)=>({i,pad:"ä".repeat(i<100?5000:10)}));
  const parts=mirrorParts(rows);return{total:parts.flat().length,order:parts.flat().every((r,i)=>r.i===i),rows:Math.max(...parts.map(p=>p.length)),bytes:Math.max(...parts.map(p=>new TextEncoder().encode(JSON.stringify(p)).length))}});
 assert.equal(sizes.total,5000);assert.ok(sizes.order&&sizes.rows<=2000&&sizes.bytes<=800002,JSON.stringify(sizes));
 const file=p.locator('[data-mirror="file"]'),payload={format:"cwl-live-mirror",version:1,createdAt:"2026-12-22T08:00:00Z",clans:[]};
 const put=(name,text)=>file.setInputFiles({name,mimeType:"text/plain",buffer:Buffer.from(text)});
 await put("falsch.json",'{"format":"cwl-planner-backup"}');await p.getByText("Das ist keine Spiegel-Datei").waitFor();
 // CSV wie aus dem SQL-Editor (Spalte "mirror", Anführungszeichen verdoppelt)
 await p.evaluate(()=>{window.existing={sourceCreatedAt:"2026-12-20T08:00:00Z",importedAt:"2026-12-20T09:00:00Z",changed:true}});
 await put("mirror.csv",'mirror\n"'+JSON.stringify(payload).replaceAll('"','""')+'"\n');
 await p.getByText("Quelle (#2PPP)").waitFor();await p.getByText("1.200").waitFor();
 const apply=p.locator('[data-mirror="apply"]');assert.equal(await apply.isDisabled(),true,"geänderter Spiegel nur mit ausdrücklichem Verwerfen");
 await p.locator('[data-mirror="discard"]').check();await apply.click();await p.getByText("Spiegel geladen").waitFor();
 const call=(await p.evaluate(()=>window.calls)).find(c=>c[0]==="cwl_lab_mirror_upload_apply");
 assert.equal(call[1].p_confirm,"SPIEGELN");assert.equal(call[1].p_discard_changes,true);assert.equal(call[1].p_upload,"up1");
 // Ergebnis in Teilen (große Stände): JSON und CSV werden wieder zusammengesetzt, abgeschnittene Ergebnisse abgewiesen.
 const whole=JSON.stringify({...payload,clans:[{tag:"#2PPP",name:'Teil "A", zwei'}]}),cut=[whole.slice(0,30),whole.slice(30,71),whole.slice(71)];
 const parsed=await p.evaluate(async({whole,cut})=>{const{parseMirrorFile:f}=await import("./cwl-test-lab.mjs"),csv=rows=>"mirror\r\n"+rows.map(r=>'"'+r.replaceAll('"','""')+'"').join("\r\n")+"\r\n";
  const short=(()=>{try{f(JSON.stringify(cut.slice(0,2).map(mirror=>({mirror}))));return""}catch(e){return e.message}})();
  return[f(JSON.stringify(cut.map(mirror=>({mirror})))),f(csv(cut)),f(csv([whole])),f(whole)].map(v=>JSON.stringify(v)).concat(short)},{whole,cut});
 assert.deepEqual(parsed.slice(0,4),[whole,whole,whole,whole]);assert.match(parsed[4],/nicht vollständig/);
 // JSON-Export des SQL-Editors: [{"mirror": "..."}]; unbekannte Daten sperren das Laden
 await p.evaluate(()=>{window.existing=null;window.unknownCols=["public.neu"]});
 await put("mirror.json",JSON.stringify([{mirror:JSON.stringify(payload)}]));await p.getByText("noch nicht kennt").waitFor();assert.equal(await apply.isDisabled(),true);
 p.once("dialog",d=>d.accept());await p.getByRole("button",{name:"Entfernen"}).click();await p.getByText("Spiegel entfernt.").waitFor();
 assert.ok((await p.evaluate(()=>window.calls)).some(c=>c[0]==="cwl_lab_mirror_delete"&&c[1].p_confirm_name==="Quelle (Spiegel)"));
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,"kein Querscrollen am Telefon");
 const ci=await open(t,code,page(true,"ci"));await ci.locator("#cwl-lab-tile").click();await ci.getByRole("tab",{name:"Übersicht"}).waitFor();
 assert.equal(await ci.getByRole("tab",{name:"LIVE-Spiegel"}).count(),0);
});
