"use strict";
// Intelligenter Planer (Beta) nativ in der Shell vs. bestehende Ansicht (cwl-strategic-pilot-view.mjs): gleiche Steuerung, gleiche Modelle, gleiche Funktionen
// (Kontext, Vorschau, Einstellung, Übernahme kommen aus derselben Quelle). Kontext und Vorschau sind feste Testdaten; nie gegen eine echte Datenbank.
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
const CH="0289PYLQGRJCUV",tag=i=>"#P"+CH[Math.floor(i/14)%14]+CH[i%14];
const OWN="#8GQ2P";
const member=(i,extra={})=>({id:"m"+i,name:"Spieler "+i,playerTag:tag(i+10),townHall:19,participating:true,fixed:i===1,statuses:Array(7).fill("auto"),threeStar:"unknown",priority:0,...extra});
const profile=()=>({id:"p1",name:"Testclan",config:{slots:15,days:7},members:Array.from({length:18},(_,i)=>member(i)),archives:[],locks:Array.from({length:7},()=>({locked:false,lineup:[]}))});
const world=(role="owner")=>({
 session:{user:{id:"u1",email:"u1@example.invalid"}},users:[{id:"u1",email:"u1@example.invalid",password:"geheim123"}],
 db:{cwl_clans:[{id:"c1",name:"Testclan",clash_tag:OWN,owner_user_id:"u9"}],
  cwl_clan_memberships:[{clan_id:"c1",user_id:"u1",role,display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"},{clan_id:"c1",user_id:"u9",role:"owner",display_name:"Chef",joined_at:"2026-01-01T00:00:00Z"}],
  cwl_cloud_profiles:[{clan_id:"c1",revision:3,profile_json:profile()}],cwl_profile_snapshots:[],
  cwl_group_archives:[],cwl_own_lineup_archives:[],cwl_change_events:[],cwl_plan_review_state:[],cwl_plan_suggestions:[],cwl_clan_presence:[],cwl_clan_invites:[],cwl_access_blocks:[]}
});

// ------------------------------------------------------------------ fixtures of the stubbed release lock (context + preview + writes), identical on both pages
const STUB=()=>{
 const S=window.__S={ctx:null,modes:[],pubs:[],shown:[],loads:[],listeners:new Set(),hold:null,fail:null,result:null,setModeFail:false,notify(){for(const f of [...S.listeners])f()}};
 const row=(id,after,stars,extra={})=>({id,townHall:19,rule:"auto",targetDays:null,rotationWeight:null,played:1,before:5,after,previousPublished:5,medalStars:stars,openAttacks:1,form:{source:"matchup",referenceRh:19,index:2.4,observed:2.4,n:8},reliability:{verifiedSlots:8,missed:1},dayCost:108,currentCwlAttacks:[{day:1,stars,destruction:72,attackerTh:19,defenderTh:19}],...extra});
 S.trace=()=>({version:1,mode:"performance",observedAt:Date.now()-60000,baseRevision:17,fallback:true,ruleChanges:{mode:{before:"balanced",after:"performance"},changes:[{id:"w",field:"fixed",before:true,after:false},{id:"s",field:"dayRule",day:2,before:null,after:"must"}]},days:[
  {day:2,opponent:{known:true,n:2,average:1,pressure:.94},reference:"clash_preparation",added:["s"],removed:["g"],previous:{added:["s"],removed:["g"]},selected:["s"],players:[row("s",6,1),row("g",4,2,{rule:"fixed",targetDays:3,previousPublished:null,medalStars:null,form:null})]},
  {day:3,opponent:{known:false,n:0,average:null,pressure:1},reference:"solver_input",added:[],removed:[],previous:{added:[],removed:[]},selected:["g"],players:[]}]});
 S.daily=(mode="performance")=>({kind:"daily",mode,canApply:false,expiresAt:Date.now()+600000,historyNote:"Historie ok",previewTiming:{totalMs:2300,solverMs:1200,historyMs:500},
  display:{tableStatus:"Tabelle aktuell",dataStatus:"Datenstand 12:00",recommendation:{reason:"Förderung wäre besser",changes:[{day:3,added:["Anna"],removed:["Bert"]}],medals:"2 Spieler mehr mit 8★"},medals:[{name:"Anna",stars:"6/8★",detail:"0 bestätigte Vorbereitungseinsätze"},{name:"Bert",stars:"4/8★",detail:"0 bestätigte Vorbereitungseinsätze · 2 offen"}]},
  liveTargets:[{day:2,openAttacks:2,untripledBases:3,suggestions:[{name:"Anna",attackerPosition:1,targetPosition:4,targetTh:19,currentStars:2,evidenceN:5},{name:"Bert",attackerPosition:2,targetPosition:null}]},{day:3,openAttacks:0,untripledBases:0,suggestions:[]}],
  groupStrength:[{rank:1,name:"Alpha",own:true,meanTopRh:17.2,attack:{n:12}},{rank:2,name:"Beta",own:false,meanTopRh:null,attack:{n:0}}],
  rest:{ok:true,provisionalDays:[4,5],warnings:[{name:"Anna",day:3,alternative:"Bert"}],changes:[{day:3,added:["Bert"],removed:["Anna"]}],plan:[],decisionDetails:S.trace()},publication:{},
  changes:[{day:2,added:["X"],removed:["Y"]}],editableDays:[2],targets:[{day:2,ok:true,swaps:[{from:"Anna",to:"#3",n:4}]},{day:3,ok:false,swaps:[]}]});
 const cloud=window.CWLCloud;
 cloud.strategic={
  context:()=>S.ctx,
  load:async(mode,c,draft,report)=>{
   S.loads.push({mode,draft});
   if(S.hold)await new Promise((res,rej)=>{S.hold.release=res;S.hold.reject=rej});
   if(S.fail)throw Error(S.fail);
   report?.("Aufstellung und Empfehlungen berechnen …");
   if(c.phase==="daily")return S.result?S.result(mode):S.daily(mode);
   const {preparePilotInput,buildPilotPreview}=await import("/cwl-strategic-pilot.mjs");
   const profile=window.CWLLegacy.getProfile(),core=window.CWLPlanningCore;
   const input=preparePilotInput({context:c,profile:{config:profile.config,members:profile.members,locks:[]},currentPlan:core.planCwl({members:profile.members,slots:15,days:7}).dayPlans,draft});
   return buildPilotPreview({input,history:{kind:"current_snapshot_war_start_proxy",asOf:Date.now(),facts:[],obligations:[],audit:{}},mode,planStandard:core.planCwl,now:Date.now()});
  },
  setMode:async(v,c,e)=>{S.modes.push([v,e]);if(S.setModeFail)throw Error("x");S.ctx={...S.ctx,sharedMode:v,automatic:e};S.notify()},
  publish:async(s,c)=>{S.pubs.push(c.role);return true},
  subscribe:f=>{S.listeners.add(f);return()=>S.listeners.delete(f)},
 };
 S.members=()=>window.CWLLegacy.getProfile().members.map(m=>({id:m.id,tag:m.playerTag,name:m.name,fixed:!!m.fixed}));
 S.roster=(extra={})=>({key:"k1",token:"t1",phase:"roster",ready:true,role:"owner",clanTag:"#8GQ2P",slots:15,days:7,candidates:S.members(),...extra});
 S.dailyCtx=(extra={})=>({key:"d1",token:"r1",phase:"daily",season:"2026-12",ready:true,role:"owner",clanTag:"#8GQ2P",slots:15,days:7,sharedMode:"performance",automatic:false,canSetMode:true,settingsReady:true,canPublish:true,
  decisionPlayerNames:[{id:"w",name:"Test Weiss"},{id:"s",name:"Test S"},{id:"g",name:"Test G"}],...extra});
};

async function newPage(browser,port,vp={width:1280,height:900}){
 const ctx=await browser.newContext({viewport:vp});
 const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
 await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());
 await fake.install(page,world());
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.CWLCloud?.active===true&&window.CWLLegacy?.getProfile?.()?.members?.length>=18,null,{timeout:30000});
 await page.evaluate(STUB);
 return page;
}
const mountShell=async page=>{await page.addStyleTag({content:css});await page.evaluate(async()=>{
 const m=await import("./shell-app.mjs?v="+(window.CWLLegacy?.version||"1.74.0")),{createLegacySource}=await import("./shell-legacy-source.mjs?v="+(window.CWLLegacy?.version||"1.74.0"));
 const r=document.createElement("div");r.id="app-shell-root";document.body.append(r);
 window.__planner=await m.mountPlanner(r,{source:createLegacySource(window),expose:true})});
 await page.addStyleTag({content:"body>.app,body>nav.bottomnav{display:none!important}"})};
const idle=page=>page.evaluate(()=>window.__planner.whenIdle());
const S='#app-shell-root ';
const key=k=>S+'[data-key="'+k+'"]';
const go=async(page,hash,sel)=>{await page.evaluate(h=>{location.hash=h},hash);await page.waitForSelector(S+sel,{timeout:15000});await idle(page)};
const norm=t=>String(t||"").replace(/\s+/g," ").trim();
const strip=t=>String(t||"").replace(/\s+/g,"");
const setCtx=(page,fn,arg)=>page.evaluate(([fn,arg])=>{window.__S.ctx=(new Function("S","arg","return ("+fn+")(S,arg)"))(window.__S,arg);window.__S.notify()},[fn,arg]);

/** The existing view on the existing members page (roster workspace) or plan page (daily), fed by the same stub. */
const legacyView=async(page,where)=>{
 await page.evaluate(async where=>{
  document.body.classList.add("cloud-mode");
  const {createStrategicPilotView}=await import("/cwl-strategic-pilot-view.mjs?legacy="+where);
  const strategic=window.CWLCloud.strategic;
  const view=window.__legacyView=createStrategicPilotView({anchor:document.getElementById(where==="members"?"membersStrategicAnchor":"planCwlSeasonEntry"),getContext:()=>strategic.context(),load:(...a)=>strategic.load(...a),setMode:(...a)=>strategic.setMode(...a),publish:(...a)=>strategic.publish(...a),showMember:id=>window.__S.shown.push(id)});
  strategic.subscribe(()=>view.sync());
  if(where==="members"){document.querySelectorAll(".view.active").forEach(e=>e.classList.remove("active"));document.getElementById("view-members").classList.add("active");document.getElementById("membersStrategicAnchor").hidden=false}
  else{document.querySelectorAll(".view.active").forEach(e=>e.classList.remove("active"));document.getElementById("view-plan").classList.add("active");document.getElementById("planCwlSeasonEntry").hidden=false}
 },where);
};
const L={root:"#planStrategicPilot",
 open:page=>page.evaluate(()=>{const r=document.getElementById("planStrategicPilot");r.open=true;r.dispatchEvent(new Event("toggle"))}),
 text:(page,sel)=>page.evaluate(sel=>document.querySelector(sel)?.textContent??null,sel),
};

const rowsOf=(page,scope)=>page.evaluate(scope=>[...document.querySelectorAll(scope+" tbody tr")].map(tr=>[...tr.children].map(c=>c.textContent.replace(/\s+/g," ").trim()).join("|")),scope);

const area=async page=>{await page.locator(key("kader-area:planung")).click();await idle(page)};   // Kader → Planungsmodus
test("Kader-Phase: Kaderempfehlung nativ = bestehende Ansicht (Teilnahme, Vorschau, Filter, Sprung in die Mitgliederliste, Kontextwechsel); ohne Freigabe kein Bereich",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const a=await newPage(browser,s.address().port);await legacyView(a,"members");
  const b=await newPage(browser,s.address().port);await mountShell(b);await go(b,"#/kader",'[data-key="kader-q"]');
  // release lock: without a context there is no panel at all (the same context function decides on both pages)
  assert.equal(await b.locator(key("strategic")).count(),0,"ohne Freigabe kein Bereich");
  assert.equal(await a.locator("#planStrategicPilot").evaluate(n=>n.hidden),true);
  for(const p of [a,b])await setCtx(p,"S=>S.roster()");
  await b.waitForSelector(key("kader-area:planung"),{timeout:10000});assert.equal(await b.locator(key("strategic")).count(),0,"zuerst die Mitgliederliste");await area(b);
  assert.equal(await b.locator(key("kader-q")).count(),0,"im Planungsmodus keine Liste darunter");
  assert.match(await b.locator(key("strat-summary")).textContent(),/^CWL-Kaderempfehlungen · Beta$/);
  assert.equal(await b.locator(key("strat-summary")).textContent(),await L.text(a,"#planStrategicPilot > summary"));
  // open both: same subtitle, status, button, steps
  await a.evaluate(()=>{document.getElementById("membersRosterTab").click()});await idle(b);
  const same=async(label,pa,pb)=>assert.equal(norm(await pb()),norm(await pa()),label);
  await same("Untertitel",()=>L.text(a,".strategic-roster-intro"),()=>b.locator(key("strat-subtitle")).textContent());
  await same("Statuszeile",()=>L.text(a,"#strategicPilotStatus"),()=>b.locator(key("strat-status")).textContent());
  await same("Schaltfläche",()=>L.text(a,"#strategicPilotCalculate"),()=>b.locator(key("strat-calc")).textContent());
  await same("Schritte",()=>a.evaluate(()=>[...document.querySelectorAll("[data-roster-step]")].map(x=>x.textContent).join("|")),()=>b.evaluate(()=>[...document.querySelectorAll('#app-shell-root [data-key^="strat-step:"]')].map(x=>x.textContent).join("|")));
  assert.equal(await b.locator(key("strat-step:result")).isDisabled(),true,"Ergebnis erst nach der Vorschau");
  // Teilnahme: 15 Zusagen (Fixspieler inklusive), Suche
  await a.evaluate(()=>document.querySelector('[data-roster-step="participation"]').click());await b.locator(key("strat-step:participation")).click();await idle(b);
  assert.equal(await b.locator(key("strat-counts")).textContent(),"0 zugesagt · 0 abgesagt · 18 offen");await same("Zähler",()=>L.text(a,".strategic-roster-participation-pane p[role=status]"),()=>b.locator(key("strat-counts")).textContent());
  for(let i=0;i<15;i++){
   await a.evaluate(i=>{const sel=document.querySelectorAll(".strategic-participation-answers select")[i];sel.value="yes";sel.dispatchEvent(new Event("change",{bubbles:true}))},i);
   await b.locator(key("strat-answer:m"+i)).selectOption("yes");
  }
  await idle(b);
  assert.equal(await b.locator(key("strat-counts")).textContent(),"15 zugesagt · 0 abgesagt · 3 offen","absolut: 15 von 18 zugesagt");
  await same("Zähler nach Zusagen",()=>L.text(a,".strategic-roster-participation-pane p[role=status]"),()=>b.locator(key("strat-counts")).textContent());
  await a.evaluate(()=>{const e=document.querySelector("input[type=search]");e.value="spieler 1";e.dispatchEvent(new Event("input",{bubbles:true}))});await b.locator(key("strat-search")).fill("spieler 1");await idle(b);
  const answers=page=>page.evaluate(()=>[...document.querySelectorAll(".strategic-participation-answers > div, #app-shell-root [data-key=strat-answers] .pl-strat-answer")].map(r=>r.querySelector("label,span").textContent+"="+r.querySelector("select").value));
  assert.deepEqual(await answers(b),await answers(a),"gefilterte Antworten");assert.equal((await answers(b)).length,9,"Spieler 1 und 10 bis 17");
  await a.evaluate(()=>{const e=document.querySelector("input[type=search]");e.value="";e.dispatchEvent(new Event("input",{bubbles:true}))});await b.locator(key("strat-search")).fill("");
  // Vorschau
  await a.evaluate(()=>document.querySelector('[data-roster-step="config"]').click());await b.locator(key("strat-step:config")).click();
  await a.locator("#strategicPilotCalculate").click();await b.locator(key("strat-calc")).click();
  await a.waitForSelector(".strategic-roster-comparison");await b.waitForSelector(key("strat-table"));await idle(b);
  assert.deepEqual(await rowsOf(b,"#app-shell-root"),await rowsOf(a,"#planStrategicPilot"),"Tabelle gleich");assert.equal((await rowsOf(b,"#app-shell-root")).length,18);
  await same("Format",()=>L.text(a,".strategic-format-hint"),()=>b.locator(key("strat-format-hint")).textContent());
  assert.equal(norm(await b.locator(key("strat-format-hint")).textContent()),"Annahme: 15 gegen 15 · 7 Kriegstage. Das tatsächliche Format steht noch nicht fest.");
  const metrics=page=>page.evaluate(()=>[...document.querySelectorAll(".strategic-roster-metric, #app-shell-root [data-key=strat-metric]")].map(m=>m.children[0].textContent+"="+m.children[1].textContent));
  assert.deepEqual(await metrics(b),await metrics(a));
  assert.deepEqual(await metrics(b).then(x=>x.filter(m=>/Reserve|Teilnahme offen|Zusagen/.test(m))),["Bestätigte Reserve (mind.)=0","Teilnahme offen=3"],"absolut: 15 Zusagen bei 15 Plätzen, 3 offen");
  await same("Statuszeile nach Vorschau",()=>L.text(a,"#strategicPilotStatus"),()=>b.locator(key("strat-status")).textContent());
  assert.match(await b.locator(key("strat-status")).textContent(),/Beta: Empfehlungen manuell prüfen\. Dein Plan bleibt unverändert\./);
  assert.match(await b.locator(key("strat-status")).textContent(),/^Formdaten: letzte 30 Tage, soweit erfasst\./,"Historienhinweis steht vor dem Betahinweis");
  // Filter
  for(const v of ["changes","review","all"]){
   await a.selectOption('select[aria-label="Spieler filtern"]',v);await b.locator(key("strat-filter")).selectOption(v);await idle(b);
   assert.deepEqual(await rowsOf(b,"#app-shell-root"),await rowsOf(a,"#planStrategicPilot"),"Filter "+v);
  }
  // Sprung in die Mitgliederliste (nur solange die Vorschau aktuell ist)
  const firstName=await b.locator('[data-key^="strat-jump:"]').first().textContent(),firstId=await b.locator('[data-key^="strat-jump:"]').first().getAttribute("data-key");
  assert.equal(await a.locator(".strategic-roster-jump").first().textContent(),firstName,"gleiche erste Zeile");
  await a.locator(".strategic-roster-jump").first().click();
  await b.locator('[data-key^="strat-jump:"]').first().click();await idle(b);
  assert.deepEqual(await a.evaluate(()=>window.__S.shown),[firstId.slice("strat-jump:".length)],"die Altansicht springt zu derselben Person");
  assert.equal(await b.locator(key("kader-q")).inputValue(),tag(Number(firstName.replace("Spieler ",""))+10),"Suche in der Mitgliederliste auf den Tag des Spielers gesetzt");
  await area(b);assert.equal(await b.locator(key("strat-step:result")).getAttribute("aria-pressed"),"true","Ergebnis bleibt erhalten");
  // Planstand ändert sich: Vorschau wird verworfen, mit demselben Text
  for(const p of [a,b])await setCtx(p,"S=>({...S.ctx,token:'t2'})");await idle(b);
  await same("Planstand geändert",()=>L.text(a,"#strategicPilotStatus"),()=>b.locator(key("strat-status")).textContent());
  assert.equal(norm(await b.locator(key("strat-status")).textContent()),"Planstand geändert oder nicht verfügbar. Bitte neu berechnen.");
  assert.equal(await b.locator(key("strat-table")).count(),0,"Ergebnis verworfen");
  // Verlust unmittelbar nach einer Statusmeldung: keine alte Meldung im ausgeblendeten DOM.
  for(const p of [a,b])await setCtx(p,"S=>null");await idle(b);
  assert.equal(await L.text(a,"#strategicPilotStatus"),"");
  // anderer Clan/Kontext: Eingaben und Ergebnis weg, Format neu aus dem Kontext
  for(const p of [a,b])await setCtx(p,"S=>S.roster({key:'k2',slots:30,days:5})");await idle(b);
  assert.equal(await b.locator(key("strat-format")).inputValue(),"30");assert.equal(await b.locator(key("strat-days")).inputValue(),"5");
  assert.equal(await b.locator(key("strat-counts")).textContent(),"0 zugesagt · 0 abgesagt · 18 offen","Antworten gehören zum alten Kontext");
  // Freigabe entzogen: der Bereich verschwindet ohne Neuladen
  const cleared=["#strategicPilotStatus",".strategic-config-feedback",".strategic-participation-count","#planStrategicPilot .strategic-roster-fields details p[role=status], #planStrategicPilot .strategic-roster-participation-pane details p[role=status]"];
  assert.match(await L.text(a,cleared[2]),/18 offen/,"Teilnahmezähler vor Kontextverlust befüllt");
  for(const p of [a,b])await setCtx(p,"S=>null");await idle(b);
  assert.equal(await b.locator(key("strategic")).count(),0,"Bereich weg");
  assert.equal(await a.locator(L.root).isHidden(),true);
  for(const selector of cleared)assert.equal(await L.text(a,selector),"","Altansicht leert "+selector);
  assert.equal(await a.locator("#strategicPilotStatus").getAttribute("title"),null);
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Gemeinsame Teilnahme und Einstellungen: Modus, Automatik, Entwurf, gesperrt bei veralteten Daten = bestehende Ansicht; Schreibaufrufe gleich",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const a=await newPage(browser,s.address().port);await legacyView(a,"members");
  const b=await newPage(browser,s.address().port);await mountShell(b);await go(b,"#/kader",'[data-key="kader-q"]');
  const shared="S=>S.roster({sharedParticipation:true,sharedMode:'balanced',canSetMode:true,settingsReady:true,automatic:false})";
  for(const p of [a,b])await setCtx(p,shared);
  await b.waitForSelector(key("kader-area:planung"));await a.evaluate(()=>document.getElementById("membersRosterTab").click());await area(b);
  const same=async(label,pa,pb)=>assert.equal(norm(await pb()),norm(await pa()),label);
  const both=async fn=>{await fn(a,"a");await fn(b,"b")};
  const text=(sa,sb)=>[()=>L.text(a,sa),()=>b.locator(key(sb)).textContent()];
  await same("Untertitel",...text(".strategic-roster-intro","strat-subtitle"));
  assert.equal(norm(await b.locator(key("strat-subtitle")).textContent()),"Kaderempfehlung aus euren gemeinsamen Mitgliedervorgaben. Anmeldung in Clash noch nicht bestätigt.");
  await same("Modus-Hinweis",...text(".strategic-field + small.statusline","strat-mode-note"));
  assert.equal(norm(await b.locator(key("strat-mode-note")).textContent()),"Gemeinsame Clan-Einstellung · gilt bis zur nächsten Änderung.");
  await same("Automatik-Status",...text(".strategic-auto-status","strat-auto-status"));
  await same("Automatik-Knopf",...text("#strategicAutoToggle","strat-auto"));
  assert.equal(norm(await b.locator(key("strat-auto")).textContent()),"Automatische Planung aus");assert.equal(await b.locator(key("strat-auto")).getAttribute("aria-checked"),"false");
  assert.equal(await b.locator(key("strat-step:participation")).isHidden(),true,"Teilnahme kommt aus der Mitgliederliste");
  assert.equal(norm(await b.locator(key("strat-step:config")).textContent()),"Konfiguration");assert.equal(norm(await b.locator(key("strat-step:result")).textContent()),"Ergebnis");
  assert.equal(await b.locator(key("strat-shared-members")).isVisible(),true);
  // Modus ändern: gleicher Schreibaufruf, gleiche Rückmeldung
  await a.selectOption("#strategicPilotMode","performance");await b.locator(key("strat-mode")).selectOption("performance");await idle(b);
  await a.waitForFunction(()=>/Einstellung gespeichert/.test(document.querySelector("#planStrategicPilot .statusline[role=status]").textContent));await b.waitForFunction(()=>/Einstellung gespeichert/.test(document.querySelector('#app-shell-root [data-key="strat-settings-status"]').textContent));
  assert.deepEqual(await b.evaluate(()=>window.__S.modes),[["performance",false]]);assert.deepEqual(await a.evaluate(()=>window.__S.modes),[["performance",false]]);
  assert.equal(await b.locator(key("strat-mode")).inputValue(),"performance");assert.match(await b.locator(key("strat-summary")).textContent(),/Planungsmodus|CWL-Kaderempfehlungen/);
  await a.locator("#strategicAutoToggle").click();await b.locator(key("strat-auto")).click();await idle(b);
  await b.waitForFunction(()=>window.__S.modes.length===2&&/Automatik aktiv/.test(document.querySelector('#app-shell-root [data-key="strat-auto-status"]').textContent));await a.waitForFunction(()=>window.__S.modes.length===2);
  assert.deepEqual(await b.evaluate(()=>window.__S.modes),[["performance",false],["performance",true]]);assert.deepEqual(await a.evaluate(()=>window.__S.modes),await b.evaluate(()=>window.__S.modes));
  assert.equal(norm(await b.locator(key("strat-auto")).textContent()),"Automatische Planung an");assert.equal(await b.locator(key("strat-auto")).getAttribute("aria-checked"),"true");
  await same("Automatik-Status an",...text(".strategic-auto-status","strat-auto-status"));
  assert.match(await b.locator(key("strat-auto-status")).textContent(),/^Automatik aktiv · Berechnung auf dem Server\./);
  // Speichern scheitert: Hinweis, Auswahl springt auf den gespeicherten Stand zurück
  for(const p of [a,b])await p.evaluate(()=>{window.__S.setModeFail=true});
  await a.selectOption("#strategicPilotMode","development");await b.locator(key("strat-mode")).selectOption("development");await idle(b);
  await b.waitForFunction(()=>/nicht bestätigt/.test(document.querySelector('#app-shell-root [data-key="strat-settings-status"]').textContent));await a.waitForFunction(()=>/nicht bestätigt/.test(document.querySelector("#planStrategicPilot .statusline[role=status]").textContent));
  assert.equal(norm(await b.locator(key("strat-settings-status")).textContent()),"Einstellung nicht bestätigt. Bitte Cloud-Stand prüfen.");
  assert.equal(await b.locator(key("strat-mode")).inputValue(),"performance");assert.equal(await a.locator("#strategicPilotMode").inputValue(),"performance");
  for(const p of [a,b])await p.evaluate(()=>{window.__S.setModeFail=false});
  // Entwurf eines Vize: anderer Hinweis
  for(const p of [a,b])await setCtx(p,"S=>({...S.ctx,role:'vice',modeDraft:true})");await idle(b);
  await same("Entwurf Hinweis",...text(".strategic-field + small.statusline","strat-mode-note"));await same("Entwurf Status",...text(".strategic-auto-status","strat-auto-status"));
  assert.equal(norm(await b.locator(key("strat-auto-status")).textContent()),"Änderung vorgeschlagen · noch nicht gemeinsam freigegeben");
  assert.equal(norm(await b.locator(key("strat-mode-note")).textContent()),"Dein Vorschlag · noch nicht gemeinsam gespeichert.");
  // veraltete Daten: Einstellungen bleiben sichtbar; ohne Berechtigung gesperrt
  for(const p of [a,b])await setCtx(p,"S=>({...S.ctx,modeDraft:false,stale:true,ready:false,settingsReady:true})");await idle(b);
  await same("stale",...text(".strategic-auto-status","strat-auto-status"));
  assert.match(await b.locator(key("strat-auto-status")).textContent(),/Die Einstellungen sind verfügbar; die Vorschau wartet auf aktuelle Daten\./);
  assert.equal(await b.locator(key("strat-calc")).isDisabled(),true);assert.equal(await b.locator(key("strat-mode")).isDisabled(),false);
  for(const p of [a,b])await setCtx(p,"S=>({...S.ctx,settingsReady:false})");await idle(b);
  await same("stale gesperrt",...text(".strategic-auto-status","strat-auto-status"));assert.match(await b.locator(key("strat-auto-status")).textContent(),/Änderungen sind vorübergehend gesperrt\./);
  assert.equal(await b.locator(key("strat-mode")).isDisabled(),true);assert.equal(await b.locator(key("strat-auto")).isDisabled(),true);
  for(const p of [a,b])await setCtx(p,"S=>({...S.ctx,stale:false,ready:true,settingsReady:true,automatic:false})");await idle(b);
  // Vorschau mit gemeinsamer Teilnahme: keine Antworten im Entwurf, Reserve statt Zusagen
  await a.locator("#strategicPilotCalculate").click();await b.locator(key("strat-calc")).click();await a.waitForSelector(".strategic-roster-comparison");await b.waitForSelector(key("strat-table"));await idle(b);
  assert.deepEqual(await b.evaluate(()=>window.__S.loads.at(-1).draft.answers),[],"die Antworten stammen aus der Mitgliederliste");assert.deepEqual(await a.evaluate(()=>window.__S.loads.at(-1).draft.answers),[]);
  const metrics=page=>page.evaluate(()=>[...document.querySelectorAll(".strategic-roster-metric, #app-shell-root [data-key=strat-metric]")].map(m=>m.children[0].textContent+"="+m.children[1].textContent));
  assert.deepEqual(await metrics(b),await metrics(a));assert.deepEqual((await metrics(b)).filter(x=>/Reserve|Clash/.test(x)),["Geplante Reserve=3","Clash-Anmeldung=Offen"],"absolut: 18 Spieler bei 15 Plätzen");
  const notes=page=>page.evaluate(()=>[...document.querySelectorAll(".strategic-roster-notes p, #app-shell-root [data-key=strat-notes] p")].map(p=>p.textContent));
  assert.deepEqual(await notes(b),await notes(a));assert.match((await notes(b))[0],/^Dabei, Fix und Tagesregeln stammen aus der gemeinsamen Mitgliederliste\./);
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Plan-Phase: Planungsmodus und Tagesstrategie nativ = bestehende Ansicht (Begründung, Ziele, Vorschlag, Übernahme, Fehler, Ablauf); Zustand überlebt Neuzeichnen",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const a=await newPage(browser,s.address().port);await legacyView(a,"plan");
  const b=await newPage(browser,s.address().port);await mountShell(b);await go(b,"#/kader",'[data-key="kader-q"]');
  assert.equal(await b.locator(key("strategic")).count(),0,"ohne Freigabe kein Bereich im Kader");
  for(const p of [a,b])await setCtx(p,"S=>S.dailyCtx()");
  await b.waitForSelector(key("kader-area:planung"));await area(b);await L.open(a);
  const same=async(label,pa,pb)=>assert.equal(norm(await pb()),norm(await pa()),label);
  const text=(sa,sb)=>[()=>L.text(a,sa),()=>b.locator(key(sb)).textContent()];
  await same("Titel",...text("#planStrategicPilot > summary","strat-summary"));assert.equal(norm(await b.locator(key("strat-summary")).textContent()),"Planungsmodus · Leistung");
  await same("Untertitel",...text(".strategic-roster-intro","strat-subtitle"));assert.equal(norm(await b.locator(key("strat-subtitle")).textContent()),"Automatik und Modus · Beta");
  assert.equal(await b.locator(key("strat-draft")).isHidden(),true,"keine Kaderfelder im Spiel");
  // Vorschau
  await a.locator("#strategicPilotCalculate").click();await b.locator(key("strat-calc")).click();
  await a.waitForSelector("#strategicPilotResults .strategic-decision-details");await b.waitForSelector(key("strat-decision"));await idle(b);
  const clean=t=>norm(String(t).replace(/[⚠✓]/g,"")).replace(/\s/g,"");
  const results=async()=>({a:clean(await L.text(a,"#strategicPilotResults")),b:clean(await b.locator(key("strat-results")).textContent())});
  let r=await results();assert.equal(r.b,r.a,"Ergebnis gleicher Text");
  const detail=async page=>clean(await page.evaluate(()=>document.querySelector("#strategicPilotDetails")?.textContent.replace(/^Spielerdetails/,"")??document.querySelector('#app-shell-root [data-key="strat-rows"]').textContent));
  assert.equal(clean(await b.locator(key("strat-rows")).textContent()),(await detail(a)),"Spielerdetails gleicher Text");
  await same("Statuszeile",...text("#strategicPilotStatus","strat-status"));assert.match(await b.locator(key("strat-status")).textContent(),/^Historie ok · Beta: Empfehlungen manuell prüfen\. Dein Plan bleibt unverändert\. · Berechnet in 2,3 s$/);
  assert.match(await b.locator(key("strat-status")).getAttribute("title"),/Berechnungsmodul: 1,2 s/);
  // absolute Werte der Fixture
  const res=norm(await b.locator(key("strat-results")).textContent());
  for(const t of ["Tagesstrategie","Tabelle aktuell","Datenstand 12:00","Warum diese Aufstellung?","Rechenfaktoren der aktuellen Vorschau, noch nicht veröffentlicht.","Tag 2 · Offene Angriffe","2 offen · 3 Basen unter 3★","Tag 3 · Offene Angriffe","Alle Angriffe erfasst","Unverbindliche Zielvorschläge.","Anna · #1","Ziel #4 · RH19 · bisher 2★ · 5 passende AG","Kein klares Ziel","Stärkeeinschätzung der CWL-Gruppe","1. Alpha · Eigener Clan","Ø RH 17.2 · 12 AG","Kader unbekannt","Vorschlag für alle verbleibenden Tage","Tag 4, 5: Paarung noch unbekannt – vorläufig geplant.","Einsatzvorgabe prüfen","Anna · Tag 3: Bert hat eine höhere vergleichbare Angriffsleistung. Fix/MUSS bleibt erhalten.","↓ Raus: Anna","↑ Rein: Bert","Moduswechsel prüfen","Förderung wäre besser","2 Spieler mehr mit 8★","Aufstellung übernehmen"])assert.ok(res.includes(t),"fehlt: "+t);
  const dayOpts=await b.locator(key("strat-day")+" option").allTextContents();assert.deepEqual(dayOpts,["Tag 2 · Gegner bekannt","Tag 3 · vorläufig"]);assert.equal(await b.locator(key("strat-day")).inputValue(),"2","Standard: erster Tag mit Wechsel");
  const host=strip(await b.locator(key("strat-day-host")).textContent());
  for(const t of ["Gegnerdaten bei dieser Berechnung","2 vergleichbare Angriffe · Ø 1★ · geringe Datenbasis, keine sichere Stärkeeinschätzung.","Gegnerfaktor: 0,94","Geänderte Vorgaben seit der vorherigen Veröffentlichung","Planungsmodus Ausgewogen → Leistung","Test Weiss · Fix Ja → Nein","Test S · Tagesregel Automatisch → MUSS","Gegenüber der erfassten Clash-Aufstellung","Mindestteilnahme hat Vorrang","Rein / dabei · Test S","Einsätze vorher → jetzt 5 → 6","Verpasste belegte Angriffe 1 / 8","Sterne bisher 1 / 8★","Offene Angriffe 1","CWL Tag 1 · RH19 gegen RH19 1★ · 72 %","Raus / nicht gesetzt · Test G","Einsätze Ausgangsplan → jetzt 5 → 4","Nicht vollständig belegt","Harte Vorgabe – keine freie Tagesauswahl.","Passende Angriffe · Vergleich RH19","RH19 · FIX · Ziel 3 Einsätze","Tageskosten (kleiner ist günstiger) 108"])assert.ok(host.includes(strip(t)),"Begründung: "+t);
  await a.selectOption("#strategicDecisionDay","3");await b.locator(key("strat-day")).selectOption("3");await idle(b);
  assert.match(strip(await b.locator(key("strat-day-host")).textContent()),/GegnernochunbekanntKeinbestätigterGegnerfürdiesenTag\.DiePlanungistvorläufig\./);
  r=await results();assert.equal(r.b,r.a,"Ergebnis nach Tageswechsel");
  // Detailreiter: 8-Sterne-Ziele / Angriffsziele
  const rows=strip(await b.locator(key("strat-rows")).textContent());assert.ok(rows.includes("Anna6/8★")&&rows.includes("Bert4/8★2offen"),"Sterne: "+rows);
  assert.equal(await b.locator(key("strat-targets")).isHidden(),true);await a.evaluate(()=>{document.querySelector("#strategicPilotDetails").open=true});await b.locator(key("strat-details")+" > summary").click();await a.locator(".strategic-detail-nav button").nth(1).click();await b.locator(key("strat-tab:targets")).click();
  assert.equal(await b.locator(key("strat-targets")).isVisible(),true);const tg=strip(await b.locator(key("strat-targets")).textContent());
  assert.ok(tg.includes("Tag21Zieltausch-Vorschläge")&&tg.includes("AngreiferAnna→Ziel#34passendeAngriffe")&&tg.includes("Tag3KeineZielvorschau"),tg);
  // Zustand übersteht das Neuzeichnen der Seite (Auswahl, Reiter, Ergebnis)
  await b.evaluate(()=>window.__planner.store.set({selectedDay:3}));await idle(b);
  assert.equal(await b.locator(key("strat-day")).inputValue(),"3","Tagesauswahl bleibt");assert.equal(await b.locator(key("strat-tab:targets")).getAttribute("aria-pressed"),"true","Reiter bleibt");
  // Übernehmen: derselbe Aufruf, danach ist das Ergebnis weg
  await a.locator("#strategicPublish").click();await b.locator(key("strat-publish")).click();
  await b.waitForFunction(()=>window.__S.pubs.length===1&&/übernommen/.test(document.querySelector('#app-shell-root [data-key="strat-status"]').textContent));await a.waitForFunction(()=>window.__S.pubs.length===1);
  assert.deepEqual(await b.evaluate(()=>window.__S.pubs),["owner"]);assert.deepEqual(await a.evaluate(()=>window.__S.pubs),["owner"]);
  await same("Übernommen",...text("#strategicPilotStatus","strat-status"));assert.equal(norm(await b.locator(key("strat-status")).textContent()),"Strategische Aufstellung übernommen. Prüfe den gemeinsamen Plan.");
  assert.equal(await b.locator(key("strat-decision")).count(),0,"Ergebnis nach Übernahme weg");
  // Vize im Entwurf: andere Beschriftung
  for(const p of [a,b])await setCtx(p,"S=>({...S.ctx,role:'vice',modeDraft:true,token:'r2'})");await idle(b);
  await a.locator("#strategicPilotCalculate").click();await b.locator(key("strat-calc")).click();await a.waitForSelector("#strategicPublish");await b.waitForSelector(key("strat-publish"));
  assert.equal(norm(await b.locator(key("strat-publish")).textContent()),"In Entwurf übernehmen");assert.equal(norm(await a.locator("#strategicPublish").textContent()),"In Entwurf übernehmen");
  // keine Übernahme ohne Recht
  for(const p of [a,b])await setCtx(p,"S=>({...S.ctx,canPublish:false,token:'r3'})");await idle(b);
  await a.locator("#strategicPilotCalculate").click();await b.locator(key("strat-calc")).click();await a.waitForSelector(".strategic-decision-details");await b.waitForSelector(key("strat-decision"));
  assert.equal(await b.locator(key("strat-publish")).count(),0);assert.equal(await a.locator("#strategicPublish").count(),0);
  // Ablauf der Vorschau
  for(const p of [a,b])await p.evaluate(()=>{window.__S.result=m=>({...window.__S.daily(m),expiresAt:Date.now()+700})});
  await a.locator("#strategicPilotCalculate").click();await b.locator(key("strat-calc")).click();await b.waitForSelector(key("strat-decision"));
  await b.waitForFunction(()=>/nicht mehr aktuell/.test(document.querySelector('#app-shell-root [data-key="strat-status"]').textContent),null,{timeout:8000});await a.waitForFunction(()=>/nicht mehr aktuell/.test(document.querySelector("#strategicPilotStatus").textContent),null,{timeout:8000});
  assert.equal(norm(await b.locator(key("strat-status")).textContent()),"Die Vorschau ist nicht mehr aktuell. Bitte neu berechnen.");assert.equal(await b.locator(key("strat-decision")).count(),0);
  for(const p of [a,b])await p.evaluate(()=>{window.__S.result=null});
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Veröffentlichte Begründung, Berechnung läuft, Fehler: wie die bestehende Ansicht; Planstand- und Clanwechsel verwerfen alles",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const a=await newPage(browser,s.address().port);await legacyView(a,"plan");
  const b=await newPage(browser,s.address().port);await mountShell(b);await go(b,"#/kader",'[data-key="kader-q"]');
  const published="S=>S.dailyCtx({automatic:true,canPublish:false,publishedDecision:S.trace(),publishedRepair:{day:2,startAt:Date.now()+600000,lastChange:{observedAt:Date.now()-5000,added:['s'],removed:['g'],explanation:{minimumSwaps:3,requiredRemovals:[{id:'g',reason:'not_eligible'}],requiredAdditions:[{id:'s',reason:'fixed'}],otherNecessarySwaps:1}}}})";
  for(const p of [a,b])await setCtx(p,published);
  await b.waitForSelector(key("kader-area:planung"));await area(b);await L.open(a);
  const clean=t=>norm(String(t).replace(/[⚠✓]/g,"")).replace(/\s/g,"");
  const text=(sa,sb)=>[()=>L.text(a,sa),()=>b.locator(key(sb)).textContent()];
  assert.equal(norm(await b.locator(key("strat-summary")).textContent()),"Planungsmodus · Leistung · Auto");assert.equal(norm(await a.evaluate(()=>document.querySelector("#planStrategicPilot > summary").textContent)),"Planungsmodus · Leistung · Auto");
  assert.equal(norm(await b.locator(key("strat-calc")).textContent()),"Berechnungsdetails prüfen");
  // Berechnung läuft: veröffentlichte Begründung steht schon da, Knopf gesperrt
  for(const p of [a,b])await p.evaluate(()=>{window.__S.hold={}});
  await a.locator("#strategicPilotCalculate").click();await b.locator(key("strat-calc")).click();
  await b.waitForSelector(key("strat-decision"));await a.waitForSelector(".strategic-decision-details");
  assert.equal(norm(await b.locator(key("strat-calc")).textContent()),"Wird verarbeitet …");assert.equal(await b.locator(key("strat-calc")).isDisabled(),true);assert.equal(await b.locator(key("strategic")).getAttribute("aria-busy"),"true");
  const dec=clean(await b.locator(key("strat-results")).textContent());assert.equal(dec,clean(await L.text(a,"#strategicPilotResults")),"gleiche Begründung während der Berechnung");
  const t=strip(await b.locator(key("strat-decision")).textContent());
  for(const x of ["Rechenfaktoren der veröffentlichten Aufstellung","Aufstellung geschützt · Tag 2","3 notwendige Wechsel","Test G Nicht verfügbar","Test S FIX-Vorgabe","1 weitere notwendige Wechsel","Die Aufstellung im Spiel muss weiterhin manuell angepasst werden."])assert.ok(t.includes(strip(x)),"fehlt: "+x);
  for(const p of [a,b])await p.evaluate(()=>{window.__S.fail="strategic_live_unavailable";window.__S.hold.release()});
  await b.waitForFunction(()=>/Aktuelle CWL-Daten konnten nicht bestätigt werden/.test(document.querySelector('#app-shell-root [data-key="strat-status"]').textContent));await a.waitForFunction(()=>/Aktuelle CWL-Daten/.test(document.querySelector("#strategicPilotStatus").textContent));
  await idle(b);
  assert.equal(norm(await b.locator(key("strat-status")).textContent()),"Aktuelle CWL-Daten konnten nicht bestätigt werden. Dein Plan bleibt unverändert.");
  assert.equal(await b.locator(key("strat-decision")).count(),1,"die veröffentlichte Begründung bleibt");assert.equal(clean(await b.locator(key("strat-results")).textContent()),clean(await L.text(a,"#strategicPilotResults")));
  assert.equal(await b.locator(key("strat-calc")).isDisabled(),false);
  // jede Fehlerart hat ihren Text
  for(const [code,msg] of [["strategic_access","Zugriff oder Clan-Verknüpfung konnte nicht bestätigt werden."],["pilot_plan_conflict","Planungsregeln oder aktuelle Aufstellung verhindern eine sichere Empfehlung."],["strategic_preview_timeout","Die Berechnung hat das Zeitlimit erreicht. Bitte erneut versuchen."],["other","Berechnungsdetails derzeit nicht verfügbar."]]){
   for(const p of [a,b])await p.evaluate(c=>{window.__S.fail=c;window.__S.hold=null},code);
   await a.locator("#strategicPilotCalculate").click();await b.locator(key("strat-calc")).click();
   await b.waitForFunction(m=>document.querySelector('#app-shell-root [data-key="strat-status"]').textContent.startsWith(m),msg);await a.waitForFunction(m=>document.querySelector("#strategicPilotStatus").textContent.startsWith(m),msg);
   assert.equal(norm(await b.locator(key("strat-status")).textContent()),msg+" Dein Plan bleibt unverändert.");
  }
  // anderer Clan: nichts bleibt stehen (auch nicht die Begründung des alten Clans)
  for(const p of [a,b])await setCtx(p,"S=>S.dailyCtx({key:'d2',token:'x1'})");await idle(b);
  assert.equal(await b.locator(key("strat-decision")).count(),0);assert.doesNotMatch(await b.locator(key("strategic")).textContent(),/Test S|Test G|Test Weiss/);
  assert.equal(norm(await b.locator(key("strat-status")).textContent()),"");
  // Daten nicht bereit
  for(const p of [a,b])await setCtx(p,"S=>({...S.ctx,ready:false})");await idle(b);
  await text("#strategicPilotStatus","strat-status")[0]();assert.equal(norm(await b.locator(key("strat-status")).textContent()),"Vorschau derzeit nicht verfügbar. Bitte Planstand prüfen.");assert.equal(norm(await L.text(a,"#strategicPilotStatus")),"Vorschau derzeit nicht verfügbar. Bitte Planstand prüfen.");assert.equal(await b.locator(key("strat-calc")).isDisabled(),true);
  for(const p of [a,b])await setCtx(p,"S=>({...S.ctx,ready:true})");await idle(b);
  assert.equal(norm(await b.locator(key("strat-status")).textContent()),"","Hinweis verschwindet, sobald der Planstand bereit ist");
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Echte Cloud-Brücke: Beta-Freigabe ist clan- und rollenbezogen; fremder Kontext kann nicht schreiben",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  for(const scenario of [
   {role:"owner",grant:{ok:true,enabled:false,clanTag:OWN}},
   {role:"owner",grant:{ok:true,enabled:true,clanTag:"#P02"}},
   {role:"viewer",grant:{ok:true,enabled:true,clanTag:OWN}},
   {role:"guest",grant:{ok:true,enabled:true,clanTag:OWN}},
   {role:"owner",grant:{ok:true,enabled:true,clanTag:OWN},allowed:true},
   {role:"editor",grant:{ok:true,enabled:true,clanTag:OWN},allowed:true}
  ]){
   const ctx=await browser.newContext({viewport:{width:1280,height:900}}),page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
   const w=world(scenario.role==="guest"?"owner":scenario.role);if(scenario.role==="guest")w.session=null;
   await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());await fake.install(page,w);
   await page.addInitScript(grant=>{
    const seed=v=>{v.fn={"coc-cwl-strategy-beta":()=>grant,"coc-cwl-status":()=>({ok:true,active:false})};return v};
    if(window.__FAKE)seed(window.__FAKE);
    else{let state;Object.defineProperty(window,"__FAKE",{configurable:true,get:()=>state,set:v=>{state=seed(v)}})}
   },scenario.grant);
   await page.goto("http://127.0.0.1:"+s.address().port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
   if(scenario.role==="guest")await page.waitForFunction(()=>window.CWLLegacy?.getProfile?.()&&window.CWLCloud?.strategic,null,{timeout:30000});
   else{
    await page.waitForFunction(()=>window.CWLCloud?.active===true&&window.CWLLegacy?.getProfile?.()?.members?.length>=18,null,{timeout:30000});
    await page.evaluate(()=>window.CWLCloud.refreshLive());
    if(scenario.role!=="viewer")await page.waitForFunction(()=>window.__FAKE.invokes?.some(x=>x.name==="coc-cwl-strategy-beta"&&x.body.action==="capability"));
   }
   if(scenario.allowed)await page.waitForFunction(()=>window.CWLCloud.strategic.context()?.phase==="roster",null,{timeout:30000});
   else assert.equal(await page.evaluate(()=>window.CWLCloud.strategic.context()),null,JSON.stringify(scenario));
   await mountShell(page);
   for(const [hash,sel] of [["#/kader",'[data-key="kader-q"]'],["#/plan",'h1:has-text("CWL-Plan")']]){
    await go(page,hash,sel);
    assert.equal(await page.locator(key("kader-area:planung")).count(),scenario.allowed&&hash==="#/kader"?1:0,JSON.stringify(scenario)+" "+hash);
   }
   assert.deepEqual(await page.evaluate(async()=>{
    const api=window.CWLCloud.strategic,expected={key:"fremder-clan",token:"fremd",settingsToken:"fremd",sharedMode:"balanced"};
    const reject=call=>call().then(()=>"ok",e=>e.message);
    return [await reject(()=>api.setMode("balanced",expected)),await reject(()=>api.publish({kind:"daily",mode:"balanced",expiresAt:Date.now()+60000,rest:{ok:true}},expected)),await reject(()=>api.load("balanced",expected,null))];
   }),["strategic_mode_unavailable","strategic_publish_stale","strategic_context_changed"]);
   assert.deepEqual(page.errors,[]);
   await ctx.close();
  }
 }finally{await browser.close();s.close()}
});

test("Freigabe-Sperre der bestehenden App gilt unverändert: ohne Freigabe liefert die Quelle keinen Kontext und die Shell keinen Bereich; Schreibwege fehlen ohne Brücke",{timeout:180000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  for(const role of ["owner","editor","viewer"]){
   const ctx=await browser.newContext({viewport:{width:1280,height:900}}),page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
   await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());await fake.install(page,world(role));
   await page.goto("http://127.0.0.1:"+s.address().port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
   await page.waitForFunction(()=>window.CWLCloud?.active===true&&window.CWLLegacy?.getProfile?.()?.members?.length>=18,null,{timeout:30000});
   assert.equal(await page.evaluate(()=>typeof window.CWLCloud.strategic?.context),"function","Brücke vorhanden");
   assert.equal(await page.evaluate(()=>window.CWLCloud.strategic.context()),null,"ohne Staging-Schalter und Serverfreigabe kein Kontext ("+role+")");
   await mountShell(page);
   for(const [hash,sel] of [["#/kader",'[data-key="kader-q"]'],["#/plan",".pl-planbar"]]){await go(page,hash,sel);assert.equal(await page.locator(key("strategic")).count()+await page.locator(key("kader-area:planung")).count(),0,"kein Bereich auf "+hash+" ("+role+")")}
   assert.equal(await page.evaluate(async()=>{const {createLegacySource}=await import("./shell-legacy-source.mjs?v="+window.CWLLegacy.version);const src=createLegacySource(window);const w={};delete window.CWLCloud.strategic;const c=src.strategic.context();const p=await src.strategic.load().then(()=>"ok",e=>e.message);return [c,p].join("|")}),"|strategic_unavailable","ohne Brücke: kein Kontext, Aufrufe lehnen ab");
   assert.deepEqual(page.errors,[]);await ctx.close();
  }
 }finally{await browser.close();s.close()}
});

test("Randfälle der Steuerung (absolute Sollwerte): Reserve nie negativ, Antworten verfallen mit dem Kader, Wechsel auf gemeinsame Teilnahme, Moduswechsel, Sperren, Übernahme-Beschriftung, harte Vorgaben",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const b=await newPage(browser,s.address().port);await mountShell(b);await go(b,"#/kader",'[data-key="kader-q"]');
  const st=k=>b.locator(key(k));
  const metrics=()=>b.evaluate(()=>[...document.querySelectorAll('#app-shell-root [data-key=strat-metric]')].map(m=>m.children[0].textContent+"="+m.children[1].textContent));
  await setCtx(b,"S=>S.roster()");await b.waitForSelector(key("kader-area:planung"));await area(b);
  // 10 von 18 zugesagt, 15 Plätze: die bestätigte Reserve ist 0, nie negativ
  await st("strat-step:participation").click();await idle(b);
  for(let i=0;i<10;i++)await st("strat-answer:m"+i).selectOption("yes");await idle(b);
  assert.equal(await st("strat-counts").textContent(),"10 zugesagt · 0 abgesagt · 8 offen");
  await st("strat-step:config").click();await st("strat-calc").click();await b.waitForSelector(key("strat-table"));await idle(b);
  assert.ok((await metrics()).includes("Bestätigte Reserve (mind.)=0"),"Reserve ohne Minuszeichen: "+(await metrics()).join(" | "));
  // Rückschritt zur Teilnahme; der Kader ändert sich (Spieler 0 hat einen anderen Tag): seine Antwort verfällt, die übrigen bleiben
  await st("strat-step:participation").click();await idle(b);
  await setCtx(b,"S=>S.roster({candidates:S.members().map(m=>m.id==='m0'?{...m,tag:'#PZZZ'}:m)})");await idle(b);
  assert.equal(await st("strat-counts").textContent(),"9 zugesagt · 0 abgesagt · 9 offen","die Antwort zu Spieler 0 gilt nicht für den neuen Tag");
  // Kontext wird zur gemeinsamen Teilnahme: der Schritt „Teilnahme“ entfällt, lokale Antworten gehen nicht in die Berechnung
  await setCtx(b,"S=>S.roster({candidates:S.ctx.candidates,sharedParticipation:true,sharedMode:'balanced',canSetMode:true,settingsReady:true,automatic:false})");await idle(b);
  assert.equal(await st("strat-step:participation").isHidden(),true);assert.equal(await st("strat-step:config").getAttribute("aria-pressed"),"true","zurück auf Konfiguration");
  await st("strat-calc").click();await b.waitForSelector(key("strat-table"));await idle(b);
  assert.deepEqual(await b.evaluate(()=>window.__S.loads.at(-1).draft.answers),[],"gemeinsame Teilnahme: keine lokalen Antworten");
  // Einstellungen gesperrt: eine erzwungene Änderung wird nicht geschrieben
  await setCtx(b,"S=>({...S.ctx,settingsReady:false})");await idle(b);
  await b.evaluate(()=>{const e=document.querySelector('#app-shell-root [data-key="strat-mode"]');e.value="development";e.dispatchEvent(new Event("change",{bubbles:true}))});await idle(b);
  assert.deepEqual(await b.evaluate(()=>window.__S.modes),[],"gesperrt: kein Schreibaufruf");assert.equal(await st("strat-mode").inputValue(),"balanced");
  await setCtx(b,"S=>({...S.ctx,settingsReady:true})");await idle(b);
  // Während des Speicherns ist die Automatik gesperrt
  await b.evaluate(()=>{window.CWLCloud.strategic.setMode=()=>new Promise(r=>{window.__release=r})});
  await st("strat-auto").click();await b.waitForFunction(()=>document.querySelector('#app-shell-root [data-key="strat-auto"]').disabled===true);
  assert.equal(await st("strat-mode").isDisabled(),true);
  await b.evaluate(()=>window.__release());await b.waitForFunction(()=>document.querySelector('#app-shell-root [data-key="strat-auto"]').disabled===false);
  // veraltete Daten: eine aktive Automatik wird nicht als laufend angezeigt
  await setCtx(b,"S=>({...S.ctx,automatic:true})");await idle(b);assert.equal(await st("strat-auto-status").getAttribute("data-active"),"true");
  await setCtx(b,"S=>({...S.ctx,stale:true,ready:false})");await idle(b);assert.equal(await st("strat-auto-status").getAttribute("data-active"),"false");
  await setCtx(b,"S=>({...S.ctx,stale:false,ready:true})");await idle(b);
  // Sprung aus der Tabelle: die Mitgliederliste zeigt alle Spieler (ein zuvor gesetzter Filter „Nicht dabei“ wird aufgehoben)
  await st("strat-calc").click();await b.waitForSelector('[data-key^="strat-jump:"]');await idle(b);
  await st("kader-area:list").click();await idle(b);await st("kader-f:out").click();await idle(b);assert.equal(await st("kader-f:out").getAttribute("aria-selected"),"true");await area(b);
  await b.locator('[data-key^="strat-jump:"]').first().click();await idle(b);
  assert.equal(await st("kader-f:all").getAttribute("aria-selected"),"true","Filter auf „Alle“");await area(b);
  // Moduswechsel setzt zurück: anderer Clan, Auswahl wieder „Ausgewogen“
  await setCtx(b,"S=>S.roster({key:'k3'})");await idle(b);
  await st("strat-mode").selectOption("performance");assert.equal(await st("strat-mode").inputValue(),"performance");
  await setCtx(b,"S=>S.roster({key:'k4'})");await idle(b);
  assert.equal(await st("strat-mode").inputValue(),"balanced","neuer Clan: Standardmodus");
  assert.deepEqual(b.errors,[]);

  // ---- Plan-Phase: Beschriftung, harte Vorgaben, Formangabe, Singular, Übernahme gesperrt solange sie läuft
  await go(b,"#/kader",'[data-key="kader-q"]');
  await setCtx(b,"S=>S.dailyCtx({role:'vice',canPublish:true})");await area(b);
  await b.evaluate(()=>{window.__S.result=m=>{const d=window.__S.daily(m);const ps=d.rest.decisionDetails.days[0].players;ps[0].rule="not_eligible";ps[1].rule="fixed";return d}});
  await st("strat-calc").click();await b.waitForSelector(key("strat-publish"));await idle(b);
  assert.equal(norm(await st("strat-publish").textContent()),"Aufstellung übernehmen","Vize ohne Entwurf: normale Übernahme");
  const rows=strip(await st("strat-day-host").textContent());
  assert.ok(rows.includes("Angriffsform(Rechenindex)2,4·8AG"),"Formangabe mit Anzahl: "+rows.slice(0,300));
  assert.equal(rows.split(strip("Harte Vorgabe – keine freie Tagesauswahl.")).length-1,2,"beide Regeln gelten als hart: Nicht verfügbar und FIX");
  await b.evaluate(()=>{window.__release=null;window.CWLCloud.strategic.publish=()=>new Promise(r=>{window.__release=r})});
  await st("strat-publish").click();await b.waitForFunction(()=>document.querySelector('#app-shell-root [data-key="strat-publish"]')?.disabled===true);
  await b.evaluate(()=>window.__release(true));await b.waitForFunction(()=>/übernommen/.test(document.querySelector('#app-shell-root [data-key="strat-status"]').textContent));
  // Singular und „kein weiterer Wechsel“ der veröffentlichten Begründung
  for(const [n,txt] of [[1,"1 notwendiger Wechsel"],[0,"Kein weiterer Wechsel notwendig."]]){
   await setCtx(b,"S=>S.dailyCtx({key:'d"+n+"',automatic:true,canPublish:false,publishedDecision:S.trace(),publishedRepair:{day:2,startAt:Date.now()+600000,lastChange:{observedAt:Date.now()-5000,added:['s'],removed:['g'],explanation:{minimumSwaps:"+n+",requiredRemovals:[],requiredAdditions:[],otherNecessarySwaps:0}}}})");await idle(b);
   await b.evaluate(()=>{window.__S.hold={};window.__S.fail="strategic_live_unavailable"});await st("strat-calc").click();await b.waitForSelector(key("strat-decision"));
   assert.ok(norm(await st("strat-results").textContent()).includes(txt),"Text: "+txt+" ← "+norm(await st("strat-results").textContent()).slice(0,400));
   await b.evaluate(()=>{const h=window.__S.hold;window.__S.hold=null;h.release()});await b.waitForFunction(()=>!document.querySelector('#app-shell-root [data-key="strat-calc"]').disabled);
  }
  assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});

// Bilder fuer die Abnahme (nur mit CWL_SHOT=<Pfadpraefix>): Kaderempfehlung (Kader) und Planungsmodus mit Tagesstrategie (Plan), dunkel/hell, 390/1440/2560 px
test("Bilder: Intelligenter Planer im Rahmen der Shell",{timeout:420000,skip:!process.env.CWL_SHOT},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const b=await newPage(browser,s.address().port);await mountShell(b);await go(b,"#/kader",'[data-key="kader-q"]');
  const shoot=async name=>{for(const [w,h] of [[390,844],[1440,900],[2560,1200]])for(const th of ["dark","light"]){await b.setViewportSize({width:w,height:h});await b.evaluate(t=>{document.documentElement.dataset.theme=t},th);await b.waitForTimeout(250);
   await b.locator(key("strategic")).screenshot({path:process.env.CWL_SHOT+"-"+name+"-"+w+"-"+th+".png"})}};
  await setCtx(b,"S=>S.roster()");await b.waitForSelector(key("kader-area:planung"));await area(b);
  await b.locator(key("strat-step:participation")).click();await idle(b);for(let i=0;i<15;i++)await b.locator(key("strat-answer:m"+i)).selectOption("yes");await idle(b);await shoot("kader-teilnahme");
  await b.locator(key("strat-step:config")).click();await b.locator(key("strat-calc")).click();await b.waitForSelector(key("strat-table"));await idle(b);await shoot("kader-ergebnis");
  await setCtx(b,"S=>S.dailyCtx()");await b.waitForSelector(key("strategic"));await idle(b);
  await b.locator(key("strat-calc")).click();await b.waitForSelector(key("strat-decision"));await idle(b);await shoot("plan-tagesstrategie");
 }finally{await browser.close();s.close()}
});
