"use strict";
// Clanverwaltung im Rahmen der Shell vs. bestehende Seite: dieselbe Datenquelle (gleiche Antwort von fetchManagementRoster), dieselbe Fachlogik, dieselben Texte,
// Zustände und Schreibaufrufe. Der Cloud-Abruf wird mit festen Testdaten ersetzt (keine Netzwerk- oder Supabase-Schreibzugriffe); Rollen kommen aus dem Fake-Backend.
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
const world=(role="owner",tag=OWN)=>({
 session:{user:{id:"u1",email:"u1@example.invalid"}},
 users:[{id:"u1",email:"u1@example.invalid",password:"geheim123"}],
 db:{
  cwl_clans:[{id:"c1",name:"Testclan",clash_tag:tag,owner_user_id:"u9"},{id:"c2",name:"Zweitclan",clash_tag:"#9GQ2R",owner_user_id:"u9"}],
  cwl_clan_memberships:[{clan_id:"c1",user_id:"u1",role,display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"},{clan_id:"c2",user_id:"u1",role,display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"},{clan_id:"c1",user_id:"u9",role:"owner",display_name:"Chef",joined_at:"2026-01-01T00:00:00Z"}],
  cwl_cloud_profiles:[{clan_id:"c1",revision:1,profile_json:{id:"p1",name:"Testclan",config:{slots:15,days:7},members:[],archives:[]}},{clan_id:"c2",revision:1,profile_json:{id:"p2",name:"Zweitclan",config:{slots:15,days:7},members:[],archives:[]}}],
  cwl_group_archives:[],cwl_own_lineup_archives:[],cwl_change_events:[],cwl_plan_review_state:[],cwl_plan_suggestions:[],cwl_clan_presence:[],cwl_clan_invites:[],cwl_access_blocks:[]}
});
// Feste Antwort wie sie fetchManagementRoster liefert: Anna (Leistungspruefung offen), Bert (Aeltester, zwei aufeinanderfolgende CWL-Fehlangriffe), Chris, Vize, Dora (Aeltester), normale CW 0/2 fuer Anna.
const roster=()=>{
 const NOW=Date.now(),day=86400000,cwl=NOW-3*day;
 const cwlWar=(key,start)=>({war_key:"cwl:"+key,war_type:"cwl",source:"api",started_at:new Date(start).toISOString(),finalized:true,missed_log_complete:true,team_size:5,roster_tags:["#2PYL","#2PYQ","#2PYR","#2PYJ","#2PYG"]});
 const nwar={war_key:"normal:W1",war_type:"normal",source:"api",source_clash_tag:OWN,finalized:true,missed_log_complete:true,started_at:new Date(NOW-2*day).toISOString(),team_size:5,roster_tags:["#2PYL","#2PYQ","#2PYR","#2PYJ","#2PYG"]};
 return {clanId:"c1",clashTag:OWN,checkedAt:Date.parse("2026-12-20T09:00:00Z"),
  members:[{tag:"#2PYL",name:"Anna",role:"member",donations:90},{tag:"#2PYQ",name:"Bert",role:"admin",donations:10},{tag:"#2PYR",name:"Chris",role:"member",donations:5},{tag:"#2PYJ",name:"Vize",role:"coLeader",donations:0},{tag:"#2PYG",name:"Dora",role:"admin",donations:3}],
  tenure:[{player_tag:"#2PYL",confirmed_seconds:15*day/1000,last_observed_at:new Date(NOW-3000).toISOString(),is_present:true,observed_visits:1},{player_tag:"#2PYQ",confirmed_seconds:40*day/1000,last_observed_at:new Date(NOW-3000).toISOString(),is_present:true,observed_visits:3}],
  ruleRevision:null,evidence:[{player_tag:"#2PYL",attack_count:10,three_star_count:8,relevant_wars:5}],loyalty:null,reviewDecisions:[],
  missedReview:{wars:[cwlWar("#2PYR",cwl),cwlWar("#2PYJ",cwl+day)],missed:[{war_key:"cwl:#2PYR",player_tag:"#2PYQ",missed_count:1},{war_key:"cwl:#2PYJ",player_tag:"#2PYQ",missed_count:1}],decisions:[]},
  normalCwReview:{wars:[nwar],missed:[{war_key:"normal:W1",player_tag:"#2PYL",missed_count:2}],decisions:[]}};
};
async function open(browser,port,w=world(),data=roster()){
 const ctx=await browser.newContext({viewport:{width:1280,height:900}});
 const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
 await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());
 await fake.install(page,w);
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.CWLCloud?.active===true&&window.CWLLegacy?.getProfile?.()?.members!==undefined,null,{timeout:30000});
 await page.evaluate(d=>{
  const C=window.CWLCloud;window.__data=d;window.__calls={fetch:0,reviews:[],rules:[],normal:[],members:[]};window.__members=[{tag:"#2PYL",name:"Anna",present:true,discord:true,primaryTag:null},{tag:"#2PYQ",name:"Bert",present:true,discord:null,primaryTag:null},{tag:"#2PYC",name:"Anna Zweit",present:true,discord:null,primaryTag:"#2PYL"}];
  C.fetchManagementRoster=async()=>{__calls.fetch++;const x=JSON.parse(JSON.stringify(window.__data));if(window.__gate&&__calls.fetch===window.__gateOn)await window.__gate;x.rules=window.CWLClanManagement.DEFAULT_RULES;return x};
  C.saveManagementReview=async(...a)=>{__calls.reviews.push(a);return{revision:(a[4]||0)+1}};
  C.saveManagementRules=async(r,rev)=>{__calls.rules.push([r,rev]);return{revision:(rev||0)+1,rules:r}};
  C.saveManagementNormalCwDecision=async(...a)=>{__calls.normal.push(a);return{id:9,war_key:a[0],player_tag:a[1],decision:a[2],note:a[3],created_at:"2026-12-20T08:00:00Z"}};
  C.activityMemberRequest=async r=>{__calls.members.push(r.action);(__calls.memberCtx||(__calls.memberCtx=[])).push(r.context?.clanId);const rows=JSON.parse(JSON.stringify(window.__membersByClan?.[r.context?.clanId]||window.__members));if(window.__memberGate&&r.action===window.__memberGateAction)await window.__memberGate;return rows};
 },data);
 return page;
}
const mountShell=async page=>{await page.addStyleTag({content:css});await page.evaluate(async()=>{
 const m=await import("./shell-app.mjs?v="+(window.CWLLegacy?.version||"1.76.0")),{createLegacySource}=await import("./shell-legacy-source.mjs?v="+(window.CWLLegacy?.version||"1.76.0"));
 const r=document.createElement("div");r.id="app-shell-root";document.body.append(r);
 window.__planner=await m.mountPlanner(r,{source:createLegacySource(window),expose:true})})};
const go=async(page,hash,sel)=>{await page.evaluate(h=>{location.hash=h},hash);await page.waitForSelector("#app-shell-root "+sel,{timeout:15000});await page.evaluate(()=>window.__planner.whenIdle())};
const RULES={min_days:"performance_min_days",min_attacks:"performance_min_attacks",percent:"performance_three_star_percent",lookback:"performance_lookback_days",loyalty:"loyalty_min_days",donations:"loyalty_min_donations",donationDays:"loyalty_min_active_days",window:"loyalty_lookback_days",reset:"absence_reset_days"};
const LEGACY_IDS={performance_min_days:"clanRuleDays",performance_min_attacks:"clanRuleAttacks",performance_three_star_percent:"clanRulePercent",performance_lookback_days:"clanRuleLookback",loyalty_min_days:"clanRuleLoyalty",absence_reset_days:"clanRuleReset",loyalty_min_donations:"clanRuleDonations",loyalty_min_active_days:"clanRuleDonationDays",loyalty_lookback_days:"clanRuleDonationWindow"};
// Gleiche Bedienung auf beiden Seiten: gleiche Elemente, einmal ueber die Ids der bestehenden Seite, einmal ueber die Schluessel der Shell.
const SEL={
 legacy:{status:"#clanManagementStatus",refresh:"#clanManagementRefresh",summary:"#clanManagementSummary",oHead:"#clanManagementActionHeading",oList:"#clanManagementActionList",coverage:"#clanManagementActionCoverage",query:"#managementActionQuery",matches:"#managementActionMatches",
  rank:"#clanManagementList",filters:"#clanManagementFilters",fOpen:"#clanManagementFilterOpen",fAll:"#clanManagementFilterAll",mHead:"#clanManagementMissedHeading",mList:"#clanManagementMissedList",nHead:"#clanManagementNormalHeading",nList:"#clanManagementNormalList",
  rStatus:"#clanRulesStatus",draft:"#clanRulesDraftSummary",save:"#clanRulesSave",section:k=>'#view-clan-management [data-management-section="'+k+'"]',source:k=>'#view-clan-management [data-management-source="'+k+'"]',field:k=>"#"+LEGACY_IDS[k],perfToggle:"#clanRuleEnabled",loyToggle:"#clanRuleLoyaltyEnabled",perfState:"#clanPerformanceState",loyState:"#clanLoyaltyState",scope:"#view-clan-management"},
 shell:{status:'[data-key="cm-status"]',refresh:'[data-key="cm-refresh"]',summary:'[data-key="cm-summary"]',oHead:'[data-key="cm-overview"] > summary',oList:'[data-key="cm-action-list"]',coverage:'[data-key="cm-overview"] details > p',query:'[data-key="cm-action-query"]',matches:'[data-key="cm-overview"] .management-search > .statusline',
  rank:'[data-key="cm-rank-list"]',filters:'[data-key="cm-filter:open"]',fOpen:'[data-key="cm-filter:open"]',fAll:'[data-key="cm-filter:all"]',mHead:'[data-key="cm-cwl-list"]',mList:'[data-key="cm-cwl-list"]',nHead:'[data-key="cm-normal-list"]',nList:'[data-key="cm-normal-list"]',
  rStatus:'[data-key="cm-rules-status"]',draft:'[data-key="cm-rules-draft"]',save:'[data-key="cm-rules-save"]',section:k=>'[data-key="cm-section:'+k+'"]',source:k=>'[data-key="cm-source:'+k+'"]',field:k=>'[data-key="cm-rule:'+k+'"]',perfToggle:'[data-key="cm-rule:performance_enabled"]',loyToggle:'[data-key="cm-rule:loyalty_enabled"]',perfState:'.clan-rule-group-heading .clan-rule-path-state',loyState:'.clan-rule-future > summary .clan-rule-path-state',scope:""}
};
const S=(kind,key,arg)=>{const m=SEL[kind][key];const sel=typeof m==="function"?m(arg):m;return kind==="legacy"?sel:"#app-shell-root "+sel};
const resolved=kind=>{const m=SEL[kind],o={};for(const k of Object.keys(m))if(typeof m[k]==="string")o[k]=m[k];
 o.sources=["overview","rank","cw","cwl"].map(k=>m.source(k));o.sections=["actions","members","rules"].map(k=>m.section(k));o.fields=Object.fromEntries(Object.keys(LEGACY_IDS).map(k=>[k,m.field(k)]));return o};
const read=(page,kind)=>page.evaluate(({kind,R})=>{
 const norm=t=>String(t||"").replace(/\s+/g," ").trim();
 const q=sel=>document.querySelector((kind==="legacy"?"":"#app-shell-root ")+sel);
 const txt=key=>{const e=q(R[key]);return e?norm(e.textContent):null};
 const out={};
 for(const key of ["status","summary","oHead","oList","coverage","matches","rank","rStatus","draft","perfState","loyState"])out[key]=txt(key);
 const parentHead=key=>{const list=q(R[key]);const det=list?.closest("details");return det?norm(det.querySelector(":scope>summary")?.textContent):null};
 out.mHead=kind==="legacy"?txt("mHead"):parentHead("mList");out.nHead=kind==="legacy"?txt("nHead"):parentHead("nList");
 out.mList=txt("mList");out.nList=txt("nList");
 out.fields=Object.fromEntries(Object.entries(R.fields).map(([k,sel])=>[k,q(sel)?.value]));
 out.toggles=[q(R.perfToggle)?.checked,q(R.loyToggle)?.checked];
 out.saveDisabled=q(R.save)?.disabled;out.refreshDisabled=q(R.refresh)?.disabled;
 out.summaryHidden=q(R.summary)?.hidden;out.filtersHidden=q(R.filters)?.closest(".clan-management-filter")?.hidden??null;
 out.filterPressed=[q(R.fOpen)?.getAttribute("aria-pressed"),q(R.fAll)?.getAttribute("aria-pressed")];
 out.sourcePressed=R.sources.map(sel=>q(sel)?.getAttribute("aria-pressed"));
 out.sectionPressed=R.sections.map(sel=>q(sel)?.getAttribute("aria-pressed"));
 out.rows=[...(q(R.rank)?.querySelectorAll(".clan-management-person")||[])].map(r=>[r.dataset.playerTag,norm(r.textContent)]);
 return out;
},{kind,R:resolved(kind)});
const openView=async(page,kind)=>{
 if(kind==="legacy"){await page.evaluate(()=>window.CWLClanManagementView.open());await page.waitForFunction(()=>/Clash zuletzt geprüft/.test(document.getElementById("clanManagementStatus").textContent),null,{timeout:15000})}
 else{await mountShell(page);await page.addStyleTag({content:"body>.app,body>nav.bottomnav{display:none!important}"});await go(page,"#/clan-tools/verwaltung",'[data-key="cm-panel"]');await page.waitForFunction(()=>/Clash zuletzt geprüft/.test(document.querySelector('#app-shell-root [data-key="cm-status"]').textContent),null,{timeout:15000})}
};
const click=(page,kind,key,arg)=>page.locator(S(kind,key,arg)).click();
const ROLE_BTN=(page,kind,name,exact)=>page.locator(kind==="legacy"?"#view-clan-management":"#app-shell-root").getByRole("button",{name,exact:!!exact});

test("Lesen: Handlungsbedarf, Raenge, CWL, normale Clankriege und Regeln zeigen dieselben Texte und Zahlen wie die bestehende Seite",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const seen={};
  for(const kind of ["legacy","shell"]){
   const page=await open(browser,s.address().port);await openView(page,kind);
   const snaps={};
   snaps.start=await read(page,kind);
   await click(page,kind,"source","rank");snaps.rankOpen=await read(page,kind);
   await click(page,kind,"fAll");snaps.rankAll=await read(page,kind);
   await click(page,kind,"source","cw");snaps.cw=await read(page,kind);
   await click(page,kind,"source","cwl");snaps.cwl=await read(page,kind);
   await click(page,kind,"section","rules");snaps.rules=await read(page,kind);
   await click(page,kind,"section","actions");await click(page,kind,"source","overview");
   await page.locator(S(kind,"query")).fill("anna");snaps.search=await read(page,kind);
   await page.locator(S(kind,"query")).fill("#2pyq");snaps.searchTag=await read(page,kind);
   await page.locator(S(kind,"query")).fill("gibtesnicht");snaps.nomatch=await read(page,kind);
   assert.deepEqual(page.errors,[],kind);
   seen[kind]=snaps;await page.context().close();
  }
  for(const key of Object.keys(seen.legacy))assert.deepEqual(seen.shell[key],seen.legacy[key],"Schritt "+key);
  // Absolute Gegenproben: die Daten liefern wirklich offene Faelle (die Paritaet wird nicht durch zwei leere Ansichten erfuellt)
  const st=seen.shell.start;
  assert.match(st.oHead,/\d+ Spieler zu prüfen · \d+ offene/);
  assert.match(st.summary,/5 Spieler in Clash/);
  assert.match(st.status,/Clash zuletzt geprüft: .*Clanzeit zählt nur für bestätigte Zeiträume/);
  assert.match(seen.shell.cwl.mHead,/1 Spieler prüfen · 1 Ranghinweis/);
  assert.match(seen.shell.cw.nHead,/1 offener Fall/);
  assert.match(seen.shell.rankOpen.rows.map(r=>r[1]).join(" "),/Anna/);
  assert.ok(seen.shell.rankAll.rows.length>seen.shell.rankOpen.rows.length||seen.shell.rankAll.rows.length>=4,"gesamte Liste zeigt mehr als die offenen Vorschlaege");
  assert.equal(seen.shell.rules.fields.performance_min_days,"14");assert.equal(seen.shell.rules.fields.absence_reset_days,"10");
  assert.match(seen.shell.search.matches,/1 von \d+ Spielern/);assert.match(seen.shell.searchTag.oList,/Bert/);assert.doesNotMatch(seen.shell.searchTag.oList,/Anna/);assert.match(seen.shell.nomatch.oList,/Keine passenden Spieler/);
 }finally{await browser.close();s.close()}
});

test("Schreiben: Pruefentscheidung, normale-CW-Entscheidung und Regeln rufen dieselben Funktionen mit denselben Werten auf wie die bestehende Seite",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const seen={};
  for(const kind of ["legacy","shell"]){
   const page=await open(browser,s.address().port);await openView(page,kind);
   const r={};
   // Rang-Pruefung: als geprueft markieren, wieder oeffnen, ausblenden
   await click(page,kind,"source","rank");
   const detail=page.locator(S(kind,"rank")+' .clan-management-person[data-player-tag="#2PYL"] details');
   if(!(await detail.evaluate(e=>e.open)))await detail.locator("summary").click();
   await ROLE_BTN(page,kind,"Leistungsprüfung für Anna: Als geprüft markieren",true).click();
   await page.waitForFunction(()=>window.__calls.reviews.length===1);
   r.afterAck=await read(page,kind);
   await click(page,kind,"fAll");
   await ROLE_BTN(page,kind,"Leistungsprüfung für Anna: Prüfung wieder öffnen",true).click();
   await page.waitForFunction(()=>window.__calls.reviews.length===2);
   await ROLE_BTN(page,kind,"Leistungsprüfung für Anna: Vorschlag ausblenden",true).click();
   await page.waitForFunction(()=>window.__calls.reviews.length===3);
   r.afterHide=await read(page,kind);
   // normale CW: entschuldigen mit Notiz
   await click(page,kind,"source","cw");
   const note=page.locator(S(kind,"nList")+" input.clan-management-cw-note").first();
   const nDetails=page.locator(S(kind,"nList")+" details.clan-management-evidence").first();
   if(!(await nDetails.evaluate(e=>e.open)))await nDetails.locator(":scope>summary").click();
   await note.fill("Urlaub");
   await page.locator(S(kind,"nList")).getByRole("button",{name:/Entschuldigen/}).first().click();
   await page.waitForFunction(()=>window.__calls.normal.length===1);
   r.afterNormal=await read(page,kind);
   // Regeln: Entwurf, ungueltig, speichern
   await click(page,kind,"section","rules");
   await page.locator(S(kind,"field","performance_min_days")).fill("21");
   r.draft=await read(page,kind);
   await page.locator(S(kind,"field","performance_min_attacks")).fill("");
   r.invalid=await read(page,kind);
   await page.locator(S(kind,"field","performance_min_attacks")).fill("12");
   await page.locator(S(kind,"perfToggle")).uncheck();
   r.perfOff=await read(page,kind);
   await page.locator(S(kind,"perfToggle")).check();
   await page.locator(S(kind,"save")).click();
   await page.waitForFunction(()=>window.__calls.rules.length===1&&window.__calls.fetch>=2);
   await page.waitForFunction(()=>true);
   r.saved=await read(page,kind);
   r.calls=await page.evaluate(()=>({reviews:window.__calls.reviews,rules:window.__calls.rules,normal:window.__calls.normal,fetch:window.__calls.fetch}));
   assert.deepEqual(page.errors,[],kind);
   seen[kind]=r;await page.context().close();
  }
  for(const key of Object.keys(seen.legacy))assert.deepEqual(seen.shell[key],seen.legacy[key],"Schritt "+key);
  const c=seen.shell.calls;
  assert.deepEqual(c.reviews.map(a=>[a[0],a[2]]),[["#2PYL","acknowledged"],["#2PYL","open"],["#2PYL","exception"]]);
  assert.deepEqual(c.normal.map(a=>[a[1],a[2],a[3]]),[["#2PYL","excused","Urlaub"]]);
  assert.equal(c.rules.length,1);assert.equal(c.rules[0][0].performance_min_days,21);assert.equal(c.rules[0][0].performance_min_attacks,12);assert.equal(c.rules[0][1],null);
  assert.ok(c.fetch>=2,"nach dem Speichern der Regeln wird neu bewertet");
  assert.match(seen.shell.draft.draft,/^Entwurf: Leistung: ab 21 Clantagen/);
  assert.match(seen.shell.draft.rStatus,/Ungespeicherte Änderungen/);assert.equal(seen.shell.draft.saveDisabled,false);
  assert.match(seen.shell.invalid.draft,/Bitte gültige Grenzwerte/);
  assert.match(seen.shell.perfOff.perfState,/Inaktiv/);
  assert.match(seen.shell.saved.rStatus,/Standardwerte|Kriterien gespeichert|Gespeichert/);
 }finally{await browser.close();s.close()}
});

test("Fehlende Quellen: nicht abrufbare Nachweise, Entscheidungen und Clanzeit erscheinen als nicht verfuegbar, nie als 0 oder 'keine Faelle'",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const data=roster();data.missedReview=null;data.normalCwReview=null;data.reviewDecisions=null;data.tenure=null;data.evidence=null;
  const seen={};
  for(const kind of ["legacy","shell"]){
   const page=await open(browser,s.address().port,world(),data);await openView(page,kind);
   const r={};r.start=await read(page,kind);
   await click(page,kind,"source","rank");r.rank=await read(page,kind);
   await click(page,kind,"fAll");r.all=await read(page,kind);
   await click(page,kind,"source","cwl");r.cwl=await read(page,kind);
   await click(page,kind,"source","cw");r.cw=await read(page,kind);
   r.reviewButtons=await page.locator(S(kind,"rank")+" .clan-management-review-actions button").count();
   assert.deepEqual(page.errors,[],kind);seen[kind]=r;await page.context().close();
  }
  for(const key of Object.keys(seen.legacy))assert.deepEqual(seen.shell[key],seen.legacy[key],"Schritt "+key);
  const x=seen.shell;
  assert.match(x.cwl.mHead,/Prüfung nicht verfügbar/);assert.match(x.cw.nHead,/Nachweise nicht verfügbar/);
  assert.match(x.start.summary,/gespeicherte Prüfstände nicht abrufbar/);assert.match(x.start.status,/Clanzeit derzeit nicht abrufbar.*gespeicherte Entscheidungen nicht verfügbar/);
  assert.match(x.start.coverage,/CWL: nicht verfügbar/);assert.match(x.start.coverage,/Normale Clankriege: nicht verfügbar/);
  assert.doesNotMatch(x.start.coverage,/CWL: 0 Spieler/);assert.equal(x.reviewButtons,0,"ohne lesbare Entscheidungen gibt es keine Schaltflaechen zum Aendern");
  assert.match(x.rank.rank,/nicht verfügbar|Vorläufig|nicht bestätigt|Keine/);
 }finally{await browser.close();s.close()}
});

test("Vize: liest Vorschlaege, Nachweise, Entscheidungen und Regeln wie auf der bestehenden Seite, ohne jede Schreibmoeglichkeit; Rollenwechsel laedt neu",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const page=await open(browser,s.address().port,world("editor"));
  // bestehende Seite als Sollwert
  await page.evaluate(()=>window.CWLClanManagementView.open());
  await page.waitForFunction(()=>/Clash zuletzt/.test(document.querySelector("#clanManagementStatus").textContent));
  const shape=(root,list)=>page.evaluate(([r,l])=>{const e=document.querySelector(r),t=[...e.querySelectorAll(l+" .clan-management-person")];
   return {rows:t.map(x=>x.querySelector("strong").textContent),buttons:t.flatMap(x=>[...x.querySelectorAll(".clan-management-review-actions button")]).length,states:t.flatMap(x=>[...x.querySelectorAll(".review-state")].map(y=>y.textContent))}},[root,list]);
  const L=await shape("#view-clan-management","#clanManagementList");assert.ok(L.rows.length>0&&L.states.length>0);assert.equal(L.buttons,0);
  const legacyNote=await page.locator("#clanManagementReadOnly").textContent();
  await mountShell(page);await go(page,"#/clan-tools/verwaltung",'[data-key="cm-panel"]');
  await page.waitForFunction(()=>/Clash zuletzt/.test(document.querySelector('#app-shell-root [data-key="cm-status"]').textContent));
  const A="#app-shell-root ";
  assert.deepEqual(await shape("#app-shell-root",'[data-key="cm-rank-list"]'),L,"gleiche Spieler und Pruefstaende, keine Schaltflaechen");
  assert.equal(await page.locator(A+'[data-key="cm-read-only"]').textContent(),legacyNote);assert.equal(await page.locator(A+'[data-key="cm-read-only"]').isVisible(),true);
  assert.equal(await page.locator(A+'[data-key="cm-section:members"]').isVisible(),false,"Mitgliedsmerkmale bleiben beim Clanfuehrer");
  await page.locator(A+'[data-key="cm-section:rules"]').click();
  assert.equal(await page.locator(A+'[data-key="cm-rules-save"]').isVisible(),false);
  assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#app-shell-root [data-key^="cm-rule:"]')].map(i=>i.disabled)),Array(11).fill(true),"alle Regelfelder gesperrt");
  await page.evaluate(()=>document.querySelector('#app-shell-root [data-key="cm-rules-form"]').dispatchEvent(new Event("submit",{cancelable:true})));
  await page.locator(A+'[data-key="cm-section:actions"]').click();await page.locator(A+'[data-key="cm-source:cw"]').click();
  assert.equal(await page.locator(A+'[data-key="cm-normal-list"] button').count(),0,"normale Clankriege: nur lesen");
  assert.deepEqual(await page.evaluate(()=>[__calls.reviews,__calls.rules,__calls.normal,__calls.members]),[[],[],[],[]],"kein Schreibaufruf");
  // Wird der Vize Clanfuehrer, erscheint die volle Ansicht ohne Neuladen der Seite (und umgekehrt)
  const role=async owner=>{const n=await page.evaluate(()=>__calls.fetch);await page.evaluate(o=>{window.CWLCloud.isOwner=()=>o;window.__planner.store.set({})},owner);await page.evaluate(()=>window.__planner.whenIdle());await page.waitForFunction(x=>__calls.fetch>x,n)};
  await role(true);
  assert.equal(await page.locator(A+'[data-key="cm-read-only"]').isVisible(),false);assert.equal(await page.locator(A+'[data-key="cm-section:members"]').isVisible(),true);
  await page.waitForFunction(()=>document.querySelectorAll('#app-shell-root [data-key="cm-rank-list"] .clan-management-review-actions button').length>0);
  assert.equal(await page.locator(A+'[data-key="cm-rule:performance_min_days"]').isDisabled(),false);
  await role(false);await page.waitForFunction(()=>document.querySelectorAll('#app-shell-root [data-key="cm-rank-list"] .clan-management-person').length>0);
  assert.equal(await page.locator(A+'[data-key="cm-rank-list"] .clan-management-review-actions button').count(),0,"nach dem Entzug keine Schaltflaechen");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Zugriff: nur Clanfuehrer und Vize eines mit Clash verknuepften Clans; Beobachter und Clans ohne Clash-Tag sehen einen Hinweis und es wird nichts geladen",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  for(const [role,tag] of [["viewer",OWN],["editor",null],["owner",null]]){
   const page=await open(browser,s.address().port,world(role,tag));
   const legacyOffered=await page.evaluate(()=>!!(window.CWLCloud.active&&window.CWLCloud.canReadManagement()&&window.CWLCloud.hasApiClan()));
   assert.equal(legacyOffered,false,role+" "+tag);
   await mountShell(page);await go(page,"#/clan-tools/verwaltung",'[data-key="cm-unavailable"],[data-key="tools-back"]');
   if(role!=="viewer"){await page.waitForSelector('#app-shell-root [data-key="cm-unavailable"]');assert.match(await page.locator('#app-shell-root [data-key="cm-unavailable"]').textContent(),/Clanführer und den Vizes eines mit Clash verknüpften Clans/)}
   assert.equal(await page.locator('#app-shell-root [data-key="cm-panel"]').count(),0,"kein Panel");
   assert.equal(await page.evaluate(()=>window.__calls.fetch),0,"nichts wird geladen");
   assert.deepEqual(page.errors,[]);await page.context().close();
  }
 }finally{await browser.close();s.close()}
});

test("Clanwechsel und Abbruch: Antworten des alten Clans erscheinen nie im neuen; Wechsel loescht Zustand und laedt neu",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const page=await open(browser,s.address().port);await openView(page,"shell");
  await page.locator(S("shell","source","rank")).click();await page.locator(S("shell","fAll")).click();
  const before=await read(page,"shell");assert.match(before.rank,/Anna/);
  // zweiter Clan, Antwort des ersten bleibt haengen und kommt erst nach dem Wechsel an
  await page.evaluate(()=>{window.__gateOpen=null;window.__gateOn=2;window.__gate=new Promise(r=>{window.__gateOpen=r})});
  await page.locator(S("shell","refresh")).click();
  await page.waitForFunction(()=>window.__calls.fetch===2);
  assert.match((await read(page,"shell")).status,/werden geladen/);
  await page.evaluate(()=>{const C=window.CWLCloud;window.__oldId=C.getActiveClanId;C.getActiveClanId=()=>"c2";C.getActiveClanTag=()=>"#9GQ2R";window.__data={...window.__data,clanId:"c2",clashTag:"#9GQ2R",members:[{tag:"#9QPG",name:"Neuling",role:"member"}],normalCwReview:{wars:[],missed:[],decisions:[]},missedReview:{wars:[],missed:[],decisions:[]},tenure:[],evidence:[]}});
  await page.evaluate(()=>window.__planner.whenIdle());
  await page.waitForFunction(()=>window.__calls.fetch>=3,null,{timeout:15000});
  await page.waitForFunction(()=>/Clash zuletzt geprüft/.test(document.querySelector('#app-shell-root [data-key="cm-status"]').textContent));
  // erst jetzt trifft die Antwort des ersten Clans ein: sie darf nichts mehr veraendern
  await page.evaluate(()=>{window.__gateOpen()});await page.waitForTimeout(400);
  const after=await read(page,"shell");
  assert.doesNotMatch(after.rank+after.oList+after.summary,/Anna|Bert/,"nichts vom alten Clan");
  assert.match(after.summary,/1 Spieler in Clash/);
  assert.deepEqual(after.sourcePressed,["true","false","false","false"],"Ansicht beginnt wieder bei der Uebersicht");
  assert.deepEqual(after.filterPressed,["true","false"],"Filter beginnt wieder bei den offenen Vorschlaegen");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Mitgliedsmerkmale: dieselbe Ansicht wie auf der bestehenden Seite (Discord und Mehrfachaccounts), erst beim Oeffnen geladen",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const seen={};
  for(const kind of ["legacy","shell"]){
   const page=await open(browser,s.address().port);await openView(page,kind);
   assert.equal(await page.evaluate(()=>window.__calls.members.length),0,kind+": vor dem Oeffnen nichts geladen");
   await click(page,kind,"section","members");
   const host=kind==="legacy"?"#clanActivityMembersContent":'#app-shell-root [data-key="cm-members"] .cm-members-content';
   await page.waitForFunction(h=>document.querySelector(h)?.querySelectorAll(".activity-member-row").length>=2,host,{timeout:15000});
   await page.locator(kind==="legacy"?"#clanActivityMembers > summary":'#app-shell-root [data-key="cm-members"] > summary').click();await page.waitForTimeout(300);
   seen[kind]=await page.evaluate(h=>{const n=t=>String(t||"").replace(/\s+/g," ").trim();const c=document.querySelector(h);return{rows:[...c.querySelectorAll(".activity-member-row")].map(r=>n(r.textContent)),head:n(c.querySelector(".statusline")?.textContent),calls:window.__calls.members}},host);
   assert.deepEqual(page.errors,[],kind);await page.context().close();
  }
  assert.deepEqual(seen.shell,seen.legacy);
  assert.ok(seen.shell.rows.some(t=>/Anna/.test(t)));assert.deepEqual(seen.shell.calls,["list"]);
 }finally{await browser.close();s.close()}
});

test("Mitgliedsmerkmale und Clanwechsel: Zustand und spaete Antworten des alten Clans erscheinen nie im neuen Clan; neuer Clan laedt mit seinem Kontext",{timeout:240000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const page=await open(browser,s.address().port);await openView(page,"shell");
  const content='#app-shell-root [data-key="cm-members"] .cm-members-content',details='#app-shell-root [data-key="cm-members"]';
  await page.evaluate(()=>{window.__membersByClan={c2:[{tag:"#2PYG",name:"Neuling",present:true,discord:null,primaryTag:null}]}});
  await page.locator(S("shell","section","members")).click();
  await page.waitForFunction(c=>document.querySelectorAll(c+" .activity-member-row").length>=2,content,{timeout:15000});
  // eine Aenderung (Discord) ist unterwegs, waehrend der Clan wechselt
  await page.evaluate(()=>{window.__memberGateAction="discord";window.__memberGate=new Promise(r=>{window.__memberOpen=r})});
  await page.locator(content+' .activity-member-row[data-player-tag="#2PYL"] select[data-discord]').selectOption("no");
  await page.waitForFunction(()=>window.__calls.members.includes("discord"));
  await page.evaluate(()=>{const C=window.CWLCloud;C.getActiveClanId=()=>"c2";C.getActiveClanTag=()=>"#9GQ2R"});
  await page.evaluate(()=>window.__planner.whenIdle());
  await page.waitForFunction(c=>document.querySelector(c).open===false&&document.querySelector(c+" .cm-members-content").children.length===0,details,{timeout:10000});
  await page.evaluate(()=>{window.__memberOpen()});await page.waitForTimeout(500);
  assert.equal(await page.locator(content).evaluate(e=>e.textContent.trim()),"","spaete Antwort des alten Clans zeigt nichts");
  assert.equal(await page.locator(details).evaluate(e=>e.open),false);
  // neuer Clan: eigener Kontext, eigene Zeilen
  await page.evaluate(()=>{window.__memberGate=null;window.__calls.members.length=0;window.__calls.memberCtx.length=0});
  await page.locator(S("shell","section","members")).click();
  await page.waitForFunction(c=>/Neuling/.test(document.querySelector(c)?.textContent||""),content,{timeout:15000});
  const t=await page.locator(content).evaluate(e=>e.textContent);assert.doesNotMatch(t,/Anna|Bert/);
  assert.deepEqual(await page.evaluate(()=>[...new Set(window.__calls.memberCtx)]),["c2"],"alle Anfragen mit dem Kontext des neuen Clans");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Bilder: Clanverwaltung im Rahmen der Shell",{timeout:300000,skip:!process.env.CWL_SHOT},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const page=await open(browser,s.address().port);await openView(page,"shell");
  await page.addStyleTag({content:"body>.app,body>nav.bottomnav{display:none!important}"});
  const shot=async name=>{for(const [w,h] of [[390,844],[1440,900],[2560,1200]])for(const th of ["dark","light"]){await page.setViewportSize({width:w,height:h});await page.evaluate(t=>{document.documentElement.dataset.theme=t},th);await page.waitForTimeout(250);await page.screenshot({path:process.env.CWL_SHOT+"-"+name+"-"+w+"-"+th+".png",fullPage:w===390})}};
  await shot("verwaltung-uebersicht");
  await page.locator(S("shell","source","rank")).click();await page.locator(S("shell","fAll")).click();
  const d=page.locator(S("shell","rank")+" details").first();await d.locator("summary").click();await shot("verwaltung-raenge");
  await page.locator(S("shell","source","cwl")).click();await shot("verwaltung-cwl");
  await page.locator(S("shell","section","rules")).click();await shot("verwaltung-regeln");
  await page.locator(S("shell","section","members")).click();await page.waitForSelector("#app-shell-root .activity-member-row");await shot("verwaltung-merkmale");
 }finally{await browser.close();s.close()}
});
