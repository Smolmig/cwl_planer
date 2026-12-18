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
 // Fremder Clan: CI darf nicht in Aurora schreiben.
 const bad=await rpc(ctx,s,"cwl_lab_sim_record",{p_clan:"00000000-0000-4000-8000-000000000001",p_war:{},p_attacks:[],p_missed:[]});assert.notEqual(bad.status,200);
 if(process.env.API_ONLY==="1"){const m="\nNur API-Teil gegen die Test-DB ausgeführt (grün). Browserteil NICHT ausgeführt: der Kandidat ist (noch) nicht auf der Testseite bereitgestellt; er zählt nicht als bestanden. Vollständiger Lauf: Workflow manuell mit expected_sha.\n";fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY||"/dev/null",m);console.log("::notice::"+m.trim());return}
 // Browser: Labor-Kachel für CI-Identität sichtbar, Praxisbereich nicht; Simulation schreibt in den Simulationsclan.
 for(const [name,type] of [["chromium",chromium],["webkit",webkit]]){
  const b=await type.launch();
  for(const vp of[{width:390,height:844},{width:820,height:1100},{width:1280,height:900},{width:2560,height:1200}]){
   const c=await b.newContext({viewport:vp});const sess=await token(ctx,"labci");
   await c.addInitScript(([k,v])=>{if(location.origin==="https://cwl-planer-test.github.io")localStorage.setItem(k,v)},["cwl-staging-auth-v1",JSON.stringify(sess)]);
   const p=await c.newPage();const errs=[];p.on("pageerror",e=>errs.push(e.message));
   await p.goto(ORIGIN+"/cloud-app.html",{waitUntil:"load"});
   await p.locator("#cwl-lab-tile").waitFor({state:"attached",timeout:45000});
   await p.evaluate(()=>document.getElementById("cwl-lab-tile").click());
   await p.locator("#cwl-lab-simwrite").waitFor({timeout:30000});
   assert.equal(await p.locator("text=Private Praxisclans").count(),0,"CI sieht keinen Praxisbereich");
   await p.selectOption('select[aria-label="Szenario"]',"cwl-7-days");await p.check("#cwl-lab-simwrite");await p.click("text=Alle Schritte");
   await p.waitForSelector("text=→ saved",{timeout:30000});
   const over=await p.evaluate(()=>{const e=document.getElementById("cwl-lab-panel");return e.scrollWidth-e.clientWidth});assert.ok(over<=1,"Überlauf "+vp.width);
   assert.deepEqual(errs,[],"Seitenfehler");await c.close();
  }
  await b.close();log("Browser",name,"4 Viewports ok");
 }
 assert.equal((await rpc(ctx,s,"cwl_lab_sim_reset",{p_clan:sc.id})).status,200);log("Simulationsdaten zurückgesetzt");
 fs.writeFileSync(process.env.GITHUB_STEP_SUMMARY||"/dev/null","## TEST-Labor externe UAT\n```\n"+report.join("\n")+"\n```\n",{flag:"a"});
})().catch(e=>{console.error("FAILED:",e.message);fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY||"/dev/null","\nFAILED: "+e.message+"\n");process.exit(1)});
