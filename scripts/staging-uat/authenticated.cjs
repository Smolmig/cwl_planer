"use strict";
// External authenticated UAT against the single GitHub TEST site only (synthetic Aurora export set,
// isolated Test-Supabase). Every scenario starts from a freshly reset, ASSERTED baseline and proves the
// outcome by comparing database state before and after. Never run against LIVE. No credentials in output.
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {execFileSync}=require("node:child_process");
const {chromium,webkit}=require("playwright");
const assert=require("node:assert/strict");
// Defaults are the single TEST site/project. A later joint TEST candidate (same origin, same project) needs only EXPECTED_APP.
// Overrides exist for a differently hosted TEST candidate; the allow-list below still refuses anything that is not a TEST target.
const ORIGIN=process.env.UAT_ORIGIN||"https://cwl-planer-test.github.io";
const API=process.env.UAT_API||"https://pstthfgrkoklqstyftnx.supabase.co";
assert.ok(/^https:\/\/[a-z0-9-]+\.github\.io$/.test(ORIGIN)&&/^https:\/\/pstthfgrkoklqstyftnx\.supabase\.co$/.test(API),"TEST targets only (never LIVE)");
const CLAN_A=process.env.UAT_CLAN_A||"00000000-0000-4000-8000-000000000001",CLAN_B=process.env.UAT_CLAN_B||"00000000-0000-4000-8000-000000000002";
const logins={owner:process.env.UAT_OWNER,vize:process.env.UAT_VIZE,beobachter:process.env.UAT_BEOBACHTER,"owner-b":process.env.UAT_OWNER_B};
for(const v of Object.values(logins))if(v)console.log("::add-mask::"+v);
const expected=process.env.EXPECTED_APP;
assert.match(expected||"",/^[a-f0-9]{40}$/);
for(const l of Object.keys(logins))assert.ok(logins[l],"Missing login "+l);

// ---- synthetic fixtures -------------------------------------------------------------------------
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"aurora-"));
execFileSync("unzip",["-q",path.join(__dirname,"Aurora.zip"),"-d",dir]);
const files=fs.readdirSync(dir).filter(f=>f.endsWith(".xlsx")).sort().map(f=>path.join(dir,f));
assert.equal(files.length,11);
const byName=n=>files.find(f=>path.basename(f).startsWith(n));
// Derive a variant by replacing literal cell text/values in the first worksheet (synthetic data only).
function craft(src,name,replacements){
 const out=path.join(dir,name);
 execFileSync("python3",["-I","-c",`
import sys,zipfile,shutil
src,out=sys.argv[1],sys.argv[2];pairs=sys.argv[3:]
zin=zipfile.ZipFile(src);zout=zipfile.ZipFile(out,"w",zipfile.ZIP_DEFLATED)
for item in zin.infolist():
    data=zin.read(item.filename)
    if item.filename=="xl/worksheets/sheet1.xml":
        text=data.decode("utf8")
        for a,b in zip(pairs[0::2],pairs[1::2]):
            assert text.count(a)==1,("anchor",a)
            text=text.replace(a,b)
        data=text.encode("utf8")
    zout.writestr(item,data)
zout.close()
`,src,out,...replacements.flat()]);
 return out;
}
const capitalB=craft(byName("08-Capital"),"capital-b.xlsx",[["<t>2024-01-05</t>","<t>2024-01-12</t>"]]);   // second weekend, identical totals
const raidMismatch=craft(byName("09-Raids-1"),"raid-mismatch.xlsx",[["<v>1200</v>","<v>1201</v>"]]);         // totals match no stored weekend
const raidOtherPlayer=craft(byName("09-Raids-1"),"raid-other.xlsx",[["<t>#00000200</t>","<t>#00000300</t>"]]); // same totals, other subject

// ---- reporting ---------------------------------------------------------------------------------
const report=[];
const log=(...a)=>{const line=a.join(" ");console.log(line);report.push(line)};
const short=s=>String(s||"").replace(/\s+/g," ").slice(0,260);

// ---- API helpers (owner/other sessions via real HTTPS) ---------------------------------------------
let KEY="";
async function token(request,login){
 const r=await request.post(API+"/auth/v1/token?grant_type=password",{headers:{apikey:KEY,"Content-Type":"application/json"},
  data:{email:login+"@cwl.example.invalid",password:logins[login]}});
 assert.equal(r.status(),200,"Login "+login);
 const s=await r.json();s.expires_at=Math.floor(Date.now()/1000)+s.expires_in;return s;
}
const authHeaders=s=>({apikey:KEY,Authorization:"Bearer "+s.access_token,"Content-Type":"application/json"});
async function rest(request,s,pathAndQuery){
 const r=await request.get(API+"/rest/v1/"+pathAndQuery,{headers:authHeaders(s)});
 assert.equal(r.status(),200,"GET "+pathAndQuery.slice(0,60));return r.json();
}
async function rpc(request,s,name,body){
 const r=await request.post(API+"/rest/v1/rpc/"+name,{headers:authHeaders(s),data:body||{}});
 return {status:r.status(),body:await r.json().catch(()=>null)};
}
// Complete observable state of one clan. Besides counts every row is covered by a content digest, so a changed value,
// a swapped attack or a touched API/collector row fails even when all counts stay equal.
const crypto=require("node:crypto");
const canon=v=>Array.isArray(v)?"["+v.map(canon).join(",")+"]":v&&typeof v==="object"?
 "{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canon(v[k])).join(",")+"}":JSON.stringify(v);
const digest=v=>crypto.createHash("sha256").update(canon(v)).digest("hex").slice(0,16);
async function snapshot(request,s,clan,canReadEvidence=true){
 const ORDER={cwl_stat_wars:"war_key",cwl_stat_attacks:"war_key,attacker_tag,attack_order",cwl_stat_missed:"war_key,player_tag"};
 const all=(t,filter="")=>rest(request,s,t+"?select=*&clan_id=eq."+clan+filter+"&order="+ORDER[t]);
 const warRows=await all("cwl_stat_wars","&war_key=like.cp:*"),attackRows=await all("cwl_stat_attacks","&war_key=like.cp:*"),
  missedRows=await all("cwl_stat_missed","&war_key=like.cp:*");
 // Everything that is NOT an imported cp: war (API/collector/live wars with their attacks and missed rows) must never move.
 const otherWars=await all("cwl_stat_wars","&war_key=not.like.cp:*"),otherAttacks=await all("cwl_stat_attacks","&war_key=not.like.cp:*"),
  otherMissed=await all("cwl_stat_missed","&war_key=not.like.cp:*");
 const profiles=await rest(request,s,"cwl_cloud_profiles?select=*&clan_id=eq."+clan);
 let hits=null,capital=null,evidence=null;
 if(canReadEvidence){
  const c=await rpc(request,s,"cwl_clashperk_stored_context",{p_clan:clan});
  assert.equal(c.status,200,"stored context");hits=c.body.hits.length;capital=c.body.capital.length;evidence=digest(c.body);
 }
 return {wars:warRows.map(x=>x.war_key),attacks:attackRows.length,missed:missedRows.length,hits,capital,
  stageWars:otherWars.length,profileRevision:profiles[0]?.revision??null,
  digests:{wars:digest(warRows),attacks:digest(attackRows),missed:digest(missedRows),evidence,
   otherWars:digest(otherWars),otherAttacks:digest(otherAttacks),otherMissed:digest(otherMissed),profiles:digest(profiles)},
  rows:{warRows,attackRows,missedRows}};
}
// Values defined from the synthetic Aurora workbook generator (scripts/staging/fixtures.py), not from app output:
// 1 regular war (#QQQ, 2 per member) + 7 CWL rounds vs #GGP #GGY #GGL #GGQ #GGG #GGR #GGJ; every own attack is
// #00000200 -> #LYQ, 3 stars, 100 %; missed log of the regular war: #00000200 x1, #00000220 x2.
function expectAurora(s){
 const w=s.rows.warRows,byType=t=>w.filter(x=>x.war_type===t);
 assert.equal(byType("normal").length,1);assert.equal(byType("cwl").length,7);
 assert.deepEqual(byType("cwl").map(x=>x.opponent_tag).sort(),["#GGG","#GGJ","#GGL","#GGP","#GGQ","#GGR","#GGY"]);
 assert.ok(byType("cwl").every(x=>x.team_size===1)&&byType("normal")[0].opponent_tag==="#QQQ"&&byType("normal")[0].team_size===2);
 assert.ok(w.every(x=>x.source==="import"));
 assert.equal(s.rows.attackRows.length,8);
 assert.ok(s.rows.attackRows.every(a=>a.attacker_tag==="#00000200"&&a.defender_tag==="#LYQ"&&a.stars===3&&a.destruction===100),"own attacks");
 assert.deepEqual(s.rows.missedRows.map(m=>[m.player_tag,m.missed_count]).sort(),[["#00000200",1],["#00000220",2]],"missed log");
 assert.deepEqual(s.rows.attackRows.map(a=>a.war_key).sort(),w.map(x=>x.war_key).sort(),"exactly one own attack per war");
}
const EMPTY={wars:[],attacks:0,missed:0,hits:0,capital:0};
async function resetBaseline(request,s){
 const r=await rpc(request,s,"cwl_staging_reset_import_baseline");
 assert.ok(r.status===200||r.status===204,"baseline reset failed: "+r.status);
 const snap=await snapshot(request,s,CLAN_A);
 assert.deepEqual({wars:snap.wars,attacks:snap.attacks,missed:snap.missed,hits:snap.hits,capital:snap.capital},EMPTY,"baseline must be empty");
 return snap;
}

// ---- browser helpers ---------------------------------------------------------------------------
async function open(browser,request,login){
 const context=await browser.newContext({viewport:{width:390,height:844}});
 const s=await token(request,login);
 await context.addInitScript(([k,v])=>{if(location.origin==="https://cwl-planer-test.github.io")localStorage.setItem(k,v)},["cwl-staging-auth-v1",JSON.stringify(s)]);
 const page=await context.newPage();
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto(ORIGIN+"/cloud-app.html",{waitUntil:"load"});
 await page.locator("#statsNav:not([hidden])").waitFor({timeout:30000});
 await page.locator("#statsNav").click();
 await page.locator("#statsImportEntry").waitFor({state:"attached",timeout:15000});
 return {context,page,errors,session:s};
}
const feedbackOf=p=>p.locator("#statsFeedback").innerText();
async function settle(page,ms=120000){
 await page.waitForFunction(()=>!document.getElementById("statsImportButton").disabled,null,{timeout:ms});
}
const panelOf=page=>page.locator("#inlineActionPanel[open], #inlineActionPanel.open").first();
async function buttonsOf(panel){return (await panel.locator("button").allInnerTexts()).map(t=>t.trim()).filter(Boolean)}
const ACCEPT=/übernehmen|ergänzen|^Importieren$/,CANCEL=/^Abbrechen$/;

// Select files; return the preview text and the exact buttons, or {panel:false} when the app shows no dialog.
async function select(page,set){
 await page.locator("#statsImportFile").setInputFiles(set);
 const panel=panelOf(page);
 const shown=await panel.waitFor({state:"visible",timeout:90000}).then(()=>true,()=>false);
 if(!shown){await settle(page);return {panel:false,preview:"",buttons:[],feedback:await feedbackOf(page)}}
 return {panel:true,preview:(await panel.innerText()).replace(/\s+/g," "),buttons:await buttonsOf(panel),feedback:""};
}
async function press(page,pattern){
 const panel=panelOf(page);
 const label=(await buttonsOf(panel)).find(t=>pattern.test(t));
 assert.ok(label,"expected button "+pattern+" not found in "+JSON.stringify(await buttonsOf(panel)));
 await panel.getByRole("button",{name:label,exact:true}).last().click();
 return label;
}
// Full delivery that MUST be accepted: preview has a real accept button; the cancel path is never a fallback.
async function importAccepted(page,set,expectPreview){
 const sel=await select(page,set);
 assert.ok(sel.panel,"no preview shown: "+sel.feedback);
 if(expectPreview)assert.match(sel.preview,expectPreview,"preview: "+short(sel.preview));
 const label=await press(page,ACCEPT);
 await settle(page);
 const fb=await feedbackOf(page);
 assert.match(fb,/✓/,"success feedback expected, got: "+short(fb));
 return {preview:sel.preview,accepted:label,feedback:fb};
}
// A delivery that must change nothing: either an info-only panel (no accept button) or no dialog at all.
async function importNoChange(page,set,expectPreview){
 const sel=await select(page,set);
 if(sel.panel){
  assert.equal(sel.buttons.some(t=>ACCEPT.test(t)),false,"unexpected accept button: "+JSON.stringify(sel.buttons));
  if(expectPreview)assert.match(sel.preview,expectPreview,"preview: "+short(sel.preview));
  const close=sel.buttons.find(t=>/Schließen|^OK$|Verstanden|Abbrechen/.test(t));
  assert.ok(close,"no way to close the info panel");
  await panelOf(page).getByRole("button",{name:close,exact:true}).last().click();
  await settle(page);
 }
 return {preview:sel.preview,feedback:await feedbackOf(page)};
}

// ---- scenarios ---------------------------------------------------------------------------------
async function runEngine(name,type){
 const browser=await type.launch();
 try{
  const request=(await browser.newContext()).request;
  const ownerSession=await token(request,"owner");
  const bSession=await token(request,"owner-b");
  const clanBBefore=await snapshot(request,bSession,CLAN_B);

  // R. Roles in the real UI (+ one server-side proof per role)
  for(const [login,can] of [["owner",true],["vize",true],["beobachter",false],["owner-b",true]]){
   const h=await open(browser,request,login);
   if(can)await h.page.locator("#statsImportButton").waitFor({state:"visible",timeout:20000});
   else await h.page.waitForTimeout(3000);
   assert.equal(await h.page.locator("#statsImportButton").isVisible(),can,login+" import button");
   assert.equal(await h.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,"no horizontal overflow");
   assert.deepEqual(h.errors,[],login+" page errors");
   log(name,"R Rolle",login,"Importknopf",can?"sichtbar":"verborgen","OK");
   await h.context.close();
  }

  // 1. Cancel: real preview with an importable selection, explicit Abbrechen, state identical.
  let h=await open(browser,request,"owner");
  let before=await resetBaseline(request,ownerSession);
  let sel=await select(h.page,files);
  assert.ok(sel.panel&&sel.buttons.some(t=>ACCEPT.test(t))&&sel.buttons.some(t=>CANCEL.test(t)),"importable preview with accept and cancel expected: "+JSON.stringify(sel.buttons));
  assert.match(sel.preview,/Neue Kriege: [1-9]/,"preview offers new wars: "+short(sel.preview));
  const cancelled=await press(h.page,CANCEL);await settle(h.page);
  assert.equal(cancelled,"Abbrechen");
  let after=await snapshot(request,ownerSession,CLAN_A);
  assert.deepEqual(after,before,"cancel must not change the database");
  log(name,"1 Abbruch: Vorschau mit Übernehmen/Abbrechen, Zustand vorher=nachher",JSON.stringify({wars:after.wars.length,hits:after.hits}),"OK");

  // 2. Browser tab switch while a preview is open (visibility change): nothing is written, no auto-confirm.
  sel=await select(h.page,files);
  assert.ok(sel.panel&&sel.buttons.some(t=>ACCEPT.test(t)),"preview open before tab switch");
  const other=await h.context.newPage();
  await other.goto("about:blank");await other.bringToFront();
  await h.page.evaluate(()=>{window.dispatchEvent(new Event("blur"));document.dispatchEvent(new Event("visibilitychange"))});
  await h.page.waitForTimeout(4000);
  await h.page.bringToFront();await other.close();
  await h.page.waitForTimeout(2000);
  assert.deepEqual(await snapshot(request,ownerSession,CLAN_A),before,"tab switch must not write");
  const stillOpen=await panelOf(h.page).isVisible().catch(()=>false);
  if(stillOpen){await press(h.page,CANCEL);await settle(h.page)}
  assert.deepEqual(await snapshot(request,ownerSession,CLAN_A),before,"state after closing the preview");
  log(name,"2 Tabwechsel mit offener Vorschau (Vorschau danach",stillOpen?"weiter offen, abgebrochen":"geschlossen","): Zustand unverändert OK");
  await h.context.close();

  // 3. First import with fresh baseline, 4. repeat, 5. reversed order.
  h=await open(browser,request,"owner");
  before=await resetBaseline(request,ownerSession);
  const first=await importAccepted(h.page,files,/Neue Kriege: 8/);
  const s1=await snapshot(request,ownerSession,CLAN_A);
  assert.equal(s1.wars.length,8,"8 wars stored");assert.ok(s1.hits>0&&s1.attacks>0,"attacks/evidence stored");
  expectAurora(s1);
  assert.ok(s1.stageWars===before.stageWars&&s1.profileRevision===before.profileRevision,"unrelated rows and profile untouched");
  log(name,"3 Erstimport:",short(first.feedback),JSON.stringify({wars:s1.wars.length,attacks:s1.attacks,missed:s1.missed,hits:s1.hits,capital:s1.capital}));
  const again=await importNoChange(h.page,files,/identisch|bereits/i);
  assert.deepEqual(await snapshot(request,ownerSession,CLAN_A),s1,"repeat must not change the database");
  log(name,"4 Wiederholung: keine Übernahme möglich, Zustand identisch",short(again.feedback)," OK");
  await importNoChange(h.page,[...files].reverse());
  assert.deepEqual(await snapshot(request,ownerSession,CLAN_A),s1,"reversed order must converge");
  log(name,"5 Umgekehrte Reihenfolge: Zustand identisch OK");
  assert.deepEqual(h.errors,[],"owner page errors");
  await h.context.close();

  // 6. Delivery in parts: CW/CWL/Missed first, then every supplementary export incl. CWL Stats.
  h=await open(browser,request,"owner");
  before=await resetBaseline(request,ownerSession);
  await importAccepted(h.page,files.slice(0,3),/Neue Kriege: 8/);
  const part1=await snapshot(request,ownerSession,CLAN_A);
  assert.equal(part1.wars.length,8);
  const second=await importAccepted(h.page,files.slice(3),/CWL Stats · 1 Zeile · [\d-]+ – [\d-]+ · 7 abgeglichene Runden/);
  const part2=await snapshot(request,ownerSession,CLAN_A);
  assert.ok(part2.hits>=part1.hits&&part2.capital===1,"supplementary evidence stored");
  assert.deepEqual(part2.wars,part1.wars,"no war added by supplementary delivery");
  await importNoChange(h.page,files);
  assert.deepEqual(await snapshot(request,ownerSession,CLAN_A),part2,"full set after parts must be identical to parts");
  log(name,"6 Getrennte Lieferung: Kriege zuerst,",short(second.feedback),"; danach alles = identisch OK");
  await h.context.close();

  // 7. Single-weekend Raid against stored Clankapital: unique, mismatching, repeat, server guard, ambiguous.
  h=await open(browser,request,"owner");
  await resetBaseline(request,ownerSession);
  await importAccepted(h.page,[byName("08-Capital")],/Clankapital · 1 Zeile · 2024-01-05/);
  const cap1=await snapshot(request,ownerSession,CLAN_A);assert.equal(cap1.capital,1);
  await importNoChange(h.page,[raidMismatch],/nicht übernommen|Clankapital-Export/);
  assert.deepEqual(await snapshot(request,ownerSession,CLAN_A),cap1,"mismatching totals must not be stored");
  const uniq=await importAccepted(h.page,[byName("09-Raids-1")],/Raids · 1 Zeile · 2024-01-05/);
  assert.deepEqual(await snapshot(request,ownerSession,CLAN_A),cap1,"raid does not create wars/capital");
  await importNoChange(h.page,[byName("09-Raids-1")],/identisch|bereits/i);
  // Server guard: a second weekend with identical totals would make the STORED raid ambiguous -> rejected atomically.
  const sel2=await select(h.page,[capitalB]);
  assert.ok(sel2.panel&&sel2.buttons.some(t=>ACCEPT.test(t)),"capital B preview");
  await press(h.page,ACCEPT);await settle(h.page);
  const rejected=await feedbackOf(h.page);
  assert.doesNotMatch(rejected,/✓/,"server must refuse the ambiguous weekend: "+short(rejected));
  assert.match(rejected,/Raid-Wochenende passt zu mehreren gespeicherten Clankapital-Wochenenden.*Nichts wurde übernommen/s,"understandable refusal is shown: "+short(rejected));
  assert.deepEqual(await snapshot(request,ownerSession,CLAN_A),cap1,"refused import changed nothing");
  log(name,"7a Einzel-Raid: abweichende Summen ausgelassen;",short(uniq.feedback),"; Wiederholung identisch; Server lehnt zweites gleiches Wochenende atomar ab (",short(rejected),") OK");
  await resetBaseline(request,ownerSession);
  await importAccepted(h.page,[byName("08-Capital")],/2024-01-05/);
  await importAccepted(h.page,[capitalB],/2024-01-12/);
  const two=await snapshot(request,ownerSession,CLAN_A);assert.equal(two.capital,2);
  await importNoChange(h.page,[byName("09-Raids-1")],/nicht übernommen|Clankapital-Export/);
  await importNoChange(h.page,[raidOtherPlayer],/nicht übernommen|Clankapital-Export/);
  assert.deepEqual(await snapshot(request,ownerSession,CLAN_A),two,"ambiguous raids must stay out");
  log(name,"7b Zwei gleiche Wochenenden gespeichert: Einzel-Raid mehrdeutig, ausgelassen, Zustand unverändert OK");
  await h.context.close();

  // 8. Observer: UI hides the importer, upload attempt is rejected, server refuses direct calls, nothing written.
  before=await resetBaseline(request,ownerSession);
  const viewer=await open(browser,request,"beobachter");
  assert.equal(await viewer.page.locator("#statsImportButton").isVisible(),false);
  await viewer.page.locator("#statsImportFile").setInputFiles(files).catch(()=>{});
  await viewer.page.waitForFunction(()=>/Nur Besitzer und Vize/.test(document.getElementById("statsFeedback")?.textContent||""),null,{timeout:30000});
  assert.equal(await panelOf(viewer.page).isVisible().catch(()=>false),false,"observer must never get an import preview");
  const direct=await rpc(request,viewer.session,"cwl_clashperk_batch",{p_clan:CLAN_A,p_revision:null,p_payload:{clanTag:"#000002",wars:[],attacks:[],missed:[],facts:[]}});
  assert.ok(direct.status===403||direct.status===401,"viewer batch RPC refused, got "+direct.status);
  const ctx=await rpc(request,viewer.session,"cwl_clashperk_stored_context",{p_clan:CLAN_A});
  assert.ok(ctx.status===403||ctx.status===401,"viewer stored-context RPC refused, got "+ctx.status);
  const baselineCall=await rpc(request,viewer.session,"cwl_staging_reset_import_baseline");
  assert.ok(baselineCall.status>=400,"viewer must not reset the baseline");
  assert.deepEqual(await snapshot(request,ownerSession,CLAN_A),before,"observer attempts must not change the database");
  log(name,"8 Beobachter: UI-Meldung, kein Dialog, RPC batch/stored_context/reset abgewiesen (",direct.status,ctx.status,baselineCall.status,"), Zustand unverändert OK");
  await viewer.context.close();

  // 9. Other clan unchanged by everything above.
  assert.deepEqual(await snapshot(request,bSession,CLAN_B),clanBBefore,"clan B must be unchanged");
  log(name,"9 Clan B (Borealis) unverändert OK");

  // 10. Reproducible PWA part: service worker active, update check clean, offline shell reload keeps working.
  const pwa=await open(browser,request,"owner");
  await pwa.page.waitForFunction(()=>!!navigator.serviceWorker?.controller,null,{timeout:30000});
  const update=await pwa.page.evaluate(async()=>{
   const reg=await navigator.serviceWorker.getRegistration();
   await reg.update();
   return {active:!!reg.active,waiting:!!reg.waiting,caches:(await caches.keys()).length};
  });
  assert.equal(update.active,true);assert.equal(update.waiting,false,"no pending service worker update for an unchanged build");
  log(name,"10 PWA: Service Worker aktiv, update() ohne wartende Version, Cache-Einträge:",update.caches,"(Staging-Build cached bewusst nicht) OK");
  await pwa.context.close();

  // Leave a deterministic baseline for the next engine / manual testers.
  await resetBaseline(request,ownerSession);
 }finally{await browser.close()}
}

(async()=>{
 const sync=await (await fetch(ORIGIN+"/cloud-sync.mjs")).text();
 KEY=sync.match(/sb_publishable_[A-Za-z0-9_-]+/)[0];
 const build=await (await fetch(ORIGIN+"/stand.json")).json();
 assert.equal(build.app,expected,"Deployed app SHA");
 log("App",build.app,"Schema",build.stagingSchema);
 for(const [name,type] of [["chromium",chromium],["webkit",webkit]])await runEngine(name,type);
 fs.writeFileSync(process.env.GITHUB_STEP_SUMMARY||"/dev/null","## Authenticated staging UAT\n```\n"+report.join("\n")+"\n```\n",{flag:"a"});
})().catch(e=>{
 console.error("FAILED:",e.message);
 fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY||"/dev/null","\nFAILED: "+e.message+"\n```\n"+report.join("\n")+"\n```\n");
 process.exitCode=1;
});
