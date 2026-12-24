"use strict";
// Externe UAT des TEST-Labors gegen die GitHub-TEST-Seite und das Test-Supabase (#494).
// Nur synthetische Identität labci (Scope ci, besitzt ausschließlich einen Simulationsclan); das private
// Praxiskonto und dessen Daten werden weder angemeldet noch gelesen. Keine Zugangsdaten in Ausgaben.
const fs=require("node:fs");
const assert=require("node:assert/strict");
const {chromium,webkit}=require("playwright");
const ORIGIN="https://cwl-planer-test.github.io",API="https://pstthfgrkoklqstyftnx.supabase.co";
const pw={labci:process.env.UAT_LABCI,owner:process.env.UAT_OWNER,vize:process.env.UAT_VIZE,beobachter:process.env.UAT_BEOBACHTER,"owner-b":process.env.UAT_OWNER_B};
for(const v of Object.values(pw))if(v)console.log("::add-mask::"+v);
if(!pw.labci){console.log("::notice::CWL_STAGING_UAT_LABCI fehlt – Labor-UAT NICHT ausgeführt (kein Erfolg).");process.exit(0)}
for(const k of Object.keys(pw))assert.ok(pw[k],"Missing login "+k);
let KEY="";const report=[];const log=(...a)=>{const l=a.join(" ");console.log(l);report.push(l)};
async function token(request,login){
 const r=await request.post(API+"/auth/v1/token?grant_type=password",{headers:{apikey:KEY,"Content-Type":"application/json"},data:{email:login+"@cwl.example.invalid",password:pw[login]}});
 assert.equal(r.status(),200,"Login "+login);const s=await r.json();s.expires_at=Math.floor(Date.now()/1000)+s.expires_in;return s;
}
const H=s=>({apikey:KEY,Authorization:"Bearer "+(s?.access_token||KEY),"Content-Type":"application/json"});
async function rpc(request,s,name,body){const r=await request.post(API+"/rest/v1/rpc/"+name,{headers:H(s),data:body||{}});return{status:r.status(),body:await r.json().catch(()=>null)}}
(async()=>{
 const {request}=require("playwright");
 const ctx=await request.newContext();
 KEY=(await (await fetch(ORIGIN+"/cloud-sync.mjs")).text()).match(/sb_publishable_[A-Za-z0-9_-]+/)[0];
 const stand=await (await fetch(ORIGIN+"/stand.json")).json();assert.match(stand.app,/^[a-f0-9]{40}$/);
 if(process.env.EXPECTED_APP)assert.equal(stand.app,process.env.EXPECTED_APP,"Deployed app SHA");
 else require("node:child_process").execFileSync("git",["merge-base","--is-ancestor",stand.app,"HEAD"],{stdio:"pipe"});
 log("Getestete App",stand.app);
 const {createSim,SCENARIOS}=await import("./lab-sim-entry.mjs");
 const s=await token(ctx,"labci");
 const who=await rpc(ctx,s,"cwl_lab_whoami");assert.equal(who.body.admin,true);assert.equal(who.body.scope,"ci");
 // Negativ: CI-Identität darf keine Praxisfunktionen; andere Rollen und anon haben keinen Labzugang.
 for(const [fn,body] of [["cwl_lab_create_practice_clan",{p_name:"X",p_tag:"#2PPPP"}],["cwl_lab_reset_preview",{p_clan:"00000000-0000-4000-8000-000000000001",p_datasets:["all"]}]])
  assert.notEqual((await rpc(ctx,s,fn,body)).status,200,"CI darf nicht "+fn);
 for(const l of["owner","vize","beobachter","owner-b"]){
  const o=await token(ctx,l);const w=await rpc(ctx,o,"cwl_lab_whoami");assert.equal(w.body.admin,false,l+" ist kein Testadmin");
  assert.notEqual((await rpc(ctx,o,"cwl_lab_list_clans")).status,200,l+" darf Labor nicht lesen");
 }
 assert.notEqual((await rpc(ctx,null,"cwl_lab_whoami")).status,200,"anon");
 // Clash-Abruf (0019, coc-lab-feed): nur der Testadmin mit eigenem echten Clan; niemand sonst startet oder steuert ihn.
 {const none="00000000-0000-4000-8000-00000000dead",fn=async(l,name,body)=>{const r=await ctx.post(API+"/functions/v1/"+name,{headers:{...H(l),Origin:ORIGIN},data:body});return{status:r.status(),body:await r.json().catch(()=>null)}};
  const owner=await token(ctx,"owner");
  // Vor 0019 fehlen die Funktionen: ehrlich als nicht geprüft kennzeichnen.
  if(/PGRST202/.test(JSON.stringify((await rpc(ctx,s,"cwl_lab_feed_status",{p_clan:none})).body))){const m="Clash-Abruf NICHT geprüft: Migration 0019 ist in der Test-DB nicht angewendet.";console.log("::warning::"+m);log(m)}
  else for(const [who,l] of [["labci",s],["owner",owner],["anon",null]]){
   assert.equal((await fn(l,"coc-lab-feed",{clanId:none})).status,403,who+" Abruf");
   for(const [name,body] of [["cwl_lab_feed_status",{p_clan:none}],["cwl_lab_feed_touch",{p_clan:none}],["cwl_lab_feed_switch",{p_clan:none,p_on:true}],["cwl_lab_feed_reset",{p_clan:none,p_confirm_name:"x"}],["cwl_lab_feed_begin",{}],["cwl_lab_feed_finish",{p_run:none,p_ok:true,p_summary:{}}]]){
    const r=await rpc(ctx,l,name,body),denied=/^TEST-Labor: /.test(r.body?.message||"")&&["42501","P0001"].includes(r.body?.code);
    assert.ok([401,403,404].includes(r.status)||r.status===400&&denied,who+" "+name+" "+r.status);
    if(who==="labci"&&/status|touch|switch|reset/.test(name))assert.ok(denied,name+": Ablehnung durch das Labor")}}
  // Reguläre App-Functions laufen, prüfen Anmeldung und Clan-Zugehörigkeit selbst.
  for(const [name,body] of [["coc-clan-members",{clanId:none}],["coc-cwl-status",{clanId:none}],["coc-player-profile",{clanId:none,playerTag:"#PY2"}]]){
   assert.equal((await fn(null,name,body)).status,401,name+" ohne Anmeldung");
   const r=await fn(owner,name,body);assert.equal(r.status,403,name+" fremder Clan: "+r.status+" "+JSON.stringify(r.body).slice(0,120))}
  log("Clash-Abruf und App-Functions: Zugriff nur für Berechtigte ok")}
 // Simulationsclan anlegen oder wiederverwenden; synthetische Szenarien über die echte Speicherfunktion.
 let clans=(await rpc(ctx,s,"cwl_lab_list_clans")).body;let sc=clans.find(c=>c.kind==="sim");
 if(!sc){const c=await rpc(ctx,s,"cwl_lab_sim_create_clan",{p_name:"CI"});assert.equal(c.status,200);clans=(await rpc(ctx,s,"cwl_lab_list_clans")).body;sc=clans.find(c=>c.kind==="sim")}
 assert.equal((await rpc(ctx,s,"cwl_lab_sim_reset",{p_clan:sc.id})).status,200);
 const sim=createSim("cw-lifecycle",{own:sc.tag});let saved=0;
 for(let r;(r=sim.step());)if(r.snapshot){const w=await rpc(ctx,s,"cwl_lab_sim_record",{p_clan:sc.id,p_war:r.snapshot.war,p_attacks:r.snapshot.attacks,p_missed:r.snapshot.missed});assert.equal(w.status,200);saved++;
  if(r.finalized)assert.equal(w.body,"saved")}
 assert.ok(saved>=2);
 const again=createSim("cw-lifecycle",{own:sc.tag});let last;for(let r;(r=again.step());)if(r.finalized){last=await rpc(ctx,s,"cwl_lab_sim_record",{p_clan:sc.id,p_war:r.snapshot.war,p_attacks:r.snapshot.attacks,p_missed:r.snapshot.missed})}
 assert.equal(last.body,"already_final","Wiederholung dedupliziert");
 const st=(await rpc(ctx,s,"cwl_lab_sim_state",{p_clan:sc.id})).body;assert.ok(st.rows>0);log("API-Teil ok: Simulationsclan",sc.tag,"Zeilen",st.rows);
 // CWL-Gesamtszenario + Goldpass-Testziehung (Migration 0008), nur Simulationsclan; Sollwerte aus den Rohdaten der Simulation.
 {
  assert.equal((await rpc(ctx,s,"cwl_lab_sim_reset",{p_clan:sc.id})).status,200);
  const cs=createSim("cwl-complete",{own:sc.tag}),steps=[];for(let r;(r=cs.step());)steps.push(r);assert.equal(steps.length,8);
  const gp=(a,extra={})=>rpc(ctx,s,"cwl_goldpass_manage",{p_clan:sc.id,p_season:"2026-12",p_action:a,...extra});
  const put=async r=>{const w=await rpc(ctx,s,"cwl_lab_sim_record",{p_clan:sc.id,p_war:r.snapshot.war,p_attacks:r.snapshot.attacks,p_missed:r.snapshot.missed});assert.equal(w.status,200,"Krieg Tag "+r.archive.day+": "+JSON.stringify(w.body));assert.match(String(w.body),/^(saved|already_final)$/);
   const a=await rpc(ctx,s,"cwl_lab_sim_cwl_archive",{p_clan:sc.id,p_season:r.archive.season,p_day:r.archive.day,p_group:r.archive.group,p_lineup:r.archive.lineup});assert.equal(a.status,200,"Archiv Tag "+r.archive.day+": "+JSON.stringify(a.body))};
  for(const r of steps.slice(0,6))await put(r);
  const RULES={minimumType:"none",minimum:0,base:1,one:0,two:0,three:2,perStar:0,requireDiscord:false};
  const r6=await gp("read");assert.equal(r6.status,200,"Goldpass lesen: "+JSON.stringify(r6.body));assert.equal(r6.body.evidence.complete,false);assert.equal(r6.body.evidence.ended,6);
  const sv=await gp("save",{p_expected_revision:0,p_rules:RULES,p_eligibility:{},p_organizer_confirmed:true});assert.equal(sv.status,200,"Goldpass speichern: "+JSON.stringify(sv.body));
  const early=await gp("draw",{p_expected_revision:1,p_expected_witness:sv.body.witness});assert.notEqual(early.status,200);assert.match(JSON.stringify(early.body),/goldpass_incomplete_results/,"Ziehung vor Tag-7-Ende abgelehnt");
  for(const r of steps.slice(6))await put(r);
  const r8=await gp("read");assert.equal(r8.body.evidence.complete,true);assert.equal(r8.body.evidence.players.length,15);
  const per={};for(const r of steps.filter(x=>x.archive.state==="warEnded"))for(const m of r.archive.lineup.lineup.members){const p=per[m.tag]??={three:0,attacks:0};if(m.attacks.length){p.attacks++;if(m.attacks[0].stars===3)p.three++}}
  assert.equal(Object.values(per).reduce((n,p)=>n+p.attacks,0),104);
  const total=Object.values(per).reduce((n,p)=>n+1+2*p.three,0);assert.equal(r8.body.preview.total,total,"Lose gegen Rohdaten");
  for(const row of r8.body.preview.rows)assert.equal(row.tickets,1+2*per[row.tag].three,row.tag);
  const dr=await gp("draw",{p_expected_revision:1,p_expected_witness:r8.body.witness});assert.equal(dr.status,200,"Ziehung: "+JSON.stringify(dr.body));
  assert.ok(per[dr.body.official.winnerTag],"Sieger im Pool");const again2=await gp("draw",{p_expected_revision:1,p_expected_witness:r8.body.witness});assert.deepEqual(again2.body.official,dr.body.official,"Wiederholung unverändert");
  assert.notEqual((await gp("save",{p_expected_revision:2,p_rules:RULES,p_eligibility:{},p_organizer_confirmed:true})).status,200,"nach Ziehung nicht änderbar");
  const o=await token(ctx,"owner");assert.notEqual((await rpc(ctx,o,"cwl_goldpass_manage",{p_clan:sc.id,p_season:"2026-12",p_action:"read"})).status,200,"fremder Konto kein Zugriff");
  log("CWL-Gesamtszenario + Goldpass-Testziehung ok (Gewinner",dr.body.official.winnerTag+", Lose",total+")");
  assert.equal((await rpc(ctx,s,"cwl_lab_sim_reset",{p_clan:sc.id})).status,200);
  const gone=await rpc(ctx,s,"cwl_goldpass_manage",{p_clan:sc.id,p_season:"2026-12",p_action:"read"});assert.equal(gone.body?.revision,0,"Reset räumt Goldpass-Ergebnis ab");
 }
 // Mitten-in-der-CWL (Migration 0010): Planerprofil des Simulationsclans passt zu den archivierten Aufstellungen; Praxis-/Fremdkonto wird abgewiesen.
 assert.equal((await rpc(ctx,s,"cwl_lab_sim_reset",{p_clan:sc.id})).status,200);
 const z=await rpc(ctx,s,"cwl_lab_sim_profile",{p_clan:sc.id,p_profile:null});
 if(z.status===404&&/PGRST202/.test(JSON.stringify(z.body))){
  // Migration 0010 ist (noch) nicht in der Test-DB: der Block läuft NICHT und zählt nicht als bestanden; Lauf bleibt ehrlich gekennzeichnet.
  const m="Mitten-in-der-CWL NICHT geprüft: Migration 0010 ist in der Test-DB nicht angewendet.";console.log("::warning::"+m);log(m);
 } else {
  assert.equal(z.status,200,"Profil zurücksetzen: "+JSON.stringify(z.body));
  const ms=createSim("cwl-mid",{own:sc.tag}),mst=[];for(let r;(r=ms.step());)mst.push(r);assert.equal(mst.length,4);
  for(const r of mst){
   const w=await rpc(ctx,s,"cwl_lab_sim_record",{p_clan:sc.id,p_war:r.snapshot.war,p_attacks:r.snapshot.attacks,p_missed:r.snapshot.missed});assert.equal(w.status,200,"Mid-Krieg: "+JSON.stringify(w.body));
   const a=await rpc(ctx,s,"cwl_lab_sim_cwl_archive",{p_clan:sc.id,p_season:r.archive.season,p_day:r.archive.day,p_group:r.archive.group,p_lineup:r.archive.lineup});assert.equal(a.status,200,"Mid-Archiv: "+JSON.stringify(a.body));
   const p=await rpc(ctx,s,"cwl_lab_sim_profile",{p_clan:sc.id,p_profile:r.profile});assert.equal(p.status,200,"Mid-Profil: "+JSON.stringify(p.body));assert.equal(p.body.members,20);
  }
  const rd=await ctx.get(API+"/rest/v1/cwl_cloud_profiles?clan_id=eq."+sc.id+"&select=profile_json,revision",{headers:H(s)});assert.equal(rd.status(),200);
  const [row]=await rd.json(),pj=row.profile_json,tagOf=Object.fromEntries(pj.members.map(m=>[m.id,m.playerTag]));
  assert.equal(pj.members.length,20);assert.deepEqual(pj.locks.map(l=>l.locked),[true,true,true,false,false,false,false]);
  for(const d of[1,2,3]){const exp=mst[d-1].archive.lineup.lineup.members.map(m=>m.tag).sort();assert.deepEqual(pj.locks[d-1].lineup.map(i=>tagOf[i]).sort(),exp,"Tag "+d)}
  assert.ok(row.revision>=5,"Revision läuft mit jedem Schreibvorgang");
  const o=await token(ctx,"owner");const deny=await rpc(ctx,o,"cwl_lab_sim_profile",{p_clan:sc.id,p_profile:mst[3].profile});assert.notEqual(deny.status,200,"fremdes Konto darf kein Simulationsprofil schreiben");
  log("Mitten-in-der-CWL ok (Profil mit 20 Mitgliedern, Tag 1–3 gesperrt, Revision",row.revision+")");
  assert.equal((await rpc(ctx,s,"cwl_lab_sim_profile",{p_clan:sc.id,p_profile:null})).status,200);assert.equal((await rpc(ctx,s,"cwl_lab_sim_reset",{p_clan:sc.id})).status,200);
 }
 // Fremder Clan: CI darf nicht in Aurora schreiben.
 const bad=await rpc(ctx,s,"cwl_lab_sim_record",{p_clan:"00000000-0000-4000-8000-000000000001",p_war:{},p_attacks:[],p_missed:[]});assert.notEqual(bad.status,200);
 if(process.env.API_ONLY==="1"){const m="\nNur API-Teil gegen die Test-DB ausgeführt (grün). Browserteil NICHT ausgeführt: der Kandidat ist (noch) nicht auf der Testseite bereitgestellt; er zählt nicht als bestanden. Vollständiger Lauf: Workflow manuell mit expected_sha.\n";fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY||"/dev/null",m);console.log("::notice::"+m.trim());return}
 // Browser: Das Labor ist in der neuen Oberfläche ein Eintrag (Erweiterung) für die CI-Identität, Praxisbereich nicht sichtbar;
 // die Simulation schreibt in den Simulationsclan.
 for(const [name,type] of [["chromium",chromium],["webkit",webkit]]){
  const b=await type.launch();
  for(const vp of[{width:390,height:844},{width:820,height:1100},{width:1280,height:900},{width:2560,height:1200}]){
   const c=await b.newContext({viewport:vp});const sess=await token(ctx,"labci");
   await c.addInitScript(([k,v])=>{if(location.origin==="https://cwl-planer-test.github.io")localStorage.setItem(k,v)},["cwl-staging-auth-v1",JSON.stringify(sess)]);
   const p=await c.newPage();const errs=[],gone=new Set();p.on("pageerror",e=>errs.push({m:e.message,t:Date.now()}));
   // Das Aufbauen lädt die Seite neu. WebKit meldet dabei abgebrochene Anfragen als „access control checks“; nur solche (belegt abgebrochen) zählen nicht.
   p.on("requestfailed",r=>{if(/cancell?ed|aborted/i.test(r.failure()?.errorText||""))gone.add(r.url());else log("Anfrage fehlgeschlagen:",new URL(r.url()).pathname,r.failure()?.errorText)});
   // Nicht für jede dabei abgebrochene Anfrage kommt „requestfailed“ an: Was beim Seitenwechsel noch ohne Antwort offen ist, gilt ebenso als belegt abgebrochen.
   const open=new Set();p.on("request",r=>open.add(r));for(const ev of["requestfinished","requestfailed"])p.on(ev,r=>open.delete(r));
   p.on("framenavigated",f=>{if(f!==p.mainFrame())return;for(const r of open)if(!r.isNavigationRequest())gone.add(r.url());open.clear();navs.push(Date.now())});
   // Steckt die Anfrage beim Neuladen noch in der CORS-Voranfrage, meldet Playwright sie gar nicht. Dann zählt der Fehler nur nicht, wenn er rund um das Neuladen kam
   // und genau diese Adresse auf derselben Seite erfolgreich und nie mit einem Fehlerstatus beantwortet wurde. Eine echte Sperre träfe jede Anfrage.
   const navs=[],good=new Set(),bad=new Set();p.on("response",r=>{if(r.request().method()!=="OPTIONS")(r.ok()?good:bad).add(r.url())});
   await p.goto(ORIGIN+"/cloud-app.html",{waitUntil:"load"});
   await p.locator("#app-shell-root .pl-main .pl-page").waitFor({timeout:45000});
   await p.waitForFunction(()=>!!window.CWLShellExtensions?.get("test-lab"),null,{timeout:45000});
   await p.evaluate(()=>{location.hash="#/mehr"});
   await p.locator('#app-shell-root [data-key="ext:test-lab"]').click();
   await p.locator("text=Abnahme-Checkliste").waitFor({timeout:30000});
   // Übersicht: Szenario „CWL mitten drin“ per Klick aufbauen (echte Test-DB), danach Planerprofil des Simulationsclans lesen
   await p.locator('[data-scn="cwl-mid"] button:has-text("Aufbauen")').click();
   await p.waitForSelector("text=/Szenario „CWL mitten drin.*aufgebaut/",{timeout:90000});
   const prd=await ctx.get(API+"/rest/v1/cwl_cloud_profiles?clan_id=eq."+sc.id+"&select=profile_json",{headers:H(s)});assert.equal(prd.status(),200);
   const pj=(await prd.json())[0].profile_json;assert.equal(pj.members.length,20,"Aufbauen: 20 Mitglieder");assert.deepEqual(pj.locks.map(l=>l.locked),[true,true,true,false,false,false,false],"Aufbauen: Tag 1–3 gesperrt");
   await p.getByRole("tab",{name:"Simulation"}).click();
   await p.locator("#cwl-lab-simwrite").waitFor({timeout:30000});
   assert.equal(await p.locator("text=Private Praxisclans").count(),0,"CI sieht keinen Praxisbereich");
   await p.selectOption('select[aria-label="Szenario"]',"cwl-7-days");await p.check("#cwl-lab-simwrite");await p.click("text=Alle Schritte");
   await p.waitForSelector("text=→ saved",{timeout:30000});
   const over=await p.evaluate(()=>{const e=document.querySelector(".cwl-lab");return Math.max(e.scrollWidth-e.clientWidth,document.documentElement.scrollWidth-innerWidth)});assert.ok(over<=1,"Überlauf "+vp.width);
   const AC=/ due to access control checks\.$/,urlOf=(set,m)=>[...set].some(u=>u.endsWith(m.replace(AC,"").replace(/^\/+/,"")));
   const real=errs.filter(({m,t})=>{
    if(!AC.test(m)||urlOf(gone,m))return AC.test(m)===false;
    const near=Math.min(...navs.map(n=>Math.abs(n-t)));
    log("WebKit-Abbruch ohne Meldung:",m.slice(0,120),"| Abstand zum Neuladen",near,"ms | sonst beantwortet",urlOf(good,m),"| Fehlerstatus",urlOf(bad,m));
    return !(near<3000&&urlOf(good,m)&&!urlOf(bad,m));
   }).map(e=>e.m);
   assert.deepEqual(real,[],"Seitenfehler");await c.close();
  }
  await b.close();log("Browser",name,"4 Viewports ok");
 }
 assert.equal((await rpc(ctx,s,"cwl_lab_sim_reset",{p_clan:sc.id})).status,200);log("Simulationsdaten zurückgesetzt");
 fs.writeFileSync(process.env.GITHUB_STEP_SUMMARY||"/dev/null","## TEST-Labor externe UAT\n```\n"+report.join("\n")+"\n```\n",{flag:"a"});
})().catch(e=>{console.error("FAILED:",e.message);fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY||"/dev/null","\nFAILED: "+e.message+"\n");process.exit(1)});
