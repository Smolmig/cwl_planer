"use strict";
// Clan & Konto in the shell vs. the existing account page, both driven by the same fake backend (tests/helpers/fake-supabase.cjs).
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
const FUTURE="2099-01-01T00:00:00Z";
const world=(me="u1")=>({
 session:{user:{id:me,email:me+"@example.invalid"}},
 users:[{id:"u1",email:"u1@example.invalid",password:"geheim123"}],
 db:{
  cwl_clans:[{id:"c1",name:"Testclan",clash_tag:"#2PQ",owner_user_id:"u1"},{id:"c2",name:"Zweitclan",clash_tag:"#2PR",owner_user_id:"u9"}],
  cwl_clan_memberships:[
   {clan_id:"c1",user_id:"u1",role:"owner",display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"},
   {clan_id:"c1",user_id:"u2",role:"editor",display_name:"Vera",joined_at:"2026-01-02T00:00:00Z"},
   {clan_id:"c1",user_id:"u3",role:"viewer",display_name:"Ben",joined_at:"2026-01-03T00:00:00Z"},
   {clan_id:"c2",user_id:"u1",role:"viewer",display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"}],
  cwl_clan_invites:[
   {id:"i1",clan_id:"c1",role:"viewer",created_by:"u1",expires_at:FUTURE,reusable:true,link_label:"Discord",use_count:2,used_at:null,created_at:"2026-02-01T00:00:00Z",code:"R".repeat(24)},
   {id:"i2",clan_id:"c1",role:"editor",created_by:"u2",expires_at:FUTURE,reusable:false,link_label:null,use_count:0,used_at:null,created_at:"2026-02-02T00:00:00Z",code:"S".repeat(12)}],
  cwl_access_blocks:[{clan_id:"c1",user_id:"u7",blocked_by:"u1",blocked_role:"viewer",display_name:"Gesperrt Gustav",blocked_at:"2026-03-01T00:00:00Z",permanent:true},
   {clan_id:"c1",user_id:"u8",blocked_by:"u2",blocked_role:"viewer",display_name:"Entfernt Erna",blocked_at:"2026-03-02T00:00:00Z",permanent:false}],
  cwl_cloud_profiles:[],cwl_change_events:[],cwl_plan_review_state:[],cwl_plan_suggestions:[],cwl_clan_presence:[]}
});
async function open(browser,port,w=world(),rows=true){
 const ctx=await browser.newContext({viewport:{width:390,height:844}});
 const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
 await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());
 await fake.install(page,w);
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
 await page.waitForFunction(rows=>window.CWLCloud?.active===true&&(!rows||document.querySelectorAll("#cloudAccessList .cloud-access-row").length>0),rows,{timeout:30000});
 return page;
}

test("Harness: die bestehende Kontoseite laeuft gegen den Fake und zeigt Zugaenge, Einladungen und Sperren",{timeout:120000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await open(browser,s.address().port);
  const t=await page.evaluate(()=>({id:document.getElementById("cloudIdentity").textContent,role:document.getElementById("cloudRole").textContent,
   access:[...document.querySelectorAll("#cloudAccessList .cloud-access-row")].map(r=>r.textContent),pending:[...document.querySelectorAll("#cloudPendingList .cloud-invite-row")].map(r=>r.textContent),
   blocked:[...document.querySelectorAll("#cloudBlockedList .cloud-access-row")].map(r=>r.textContent),clans:[...document.querySelectorAll("#cloudClanSelect option")].map(o=>o.textContent)}));
  assert.equal(t.id,"u1@example.invalid");assert.match(t.role,/Besitzer/);
  assert.equal(t.access.length,3);assert.equal(t.pending.length,2);assert.equal(t.blocked.length,2);assert.equal(t.clans.length,3);
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

// ---- helpers shared by the parity tests ----
const css=["shell-tokens.css","shell-components.css"].map(f=>fs.readFileSync(path.join(root,f),"utf8")).join("\n");
const mountShell=async page=>{await page.addStyleTag({content:css});return mountShellRaw(page)};
const mountShellRaw=page=>page.evaluate(async()=>{
 const m=await import("./shell-app.mjs?v="+(window.CWLLegacy?.version||"1.74.0")),{createLegacySource}=await import("./shell-legacy-source.mjs?v="+(window.CWLLegacy?.version||"1.74.0"));
 const r=document.createElement("div");r.id="app-shell-root";document.body.append(r);
 window.__planner=await m.mountPlanner(r,{source:createLegacySource(window),expose:true});
});
const goNative=async page=>{await page.evaluate(()=>{location.hash="#/clan-konto/konto"});await page.waitForSelector('#app-shell-root [data-key="acc-identity"]',{timeout:15000});await page.evaluate(()=>window.__planner.whenIdle())};
const snap=page=>page.evaluate(()=>({db:(d=>{delete d.cwl_clan_presence;return d})(JSON.parse(JSON.stringify(window.__FAKE.db))),rpcs:window.__FAKE.rpcs.filter(r=>r.name!=="cwl_touch_presence")}));
const norm=t=>String(t||"").replace(/\s+/g," ").trim();

const LEGACY_READ=()=>{const t=id=>document.getElementById(id)?.textContent||"";
 return{identity:t("cloudIdentity"),role:t("cloudRole"),presence:t("cloudActiveMembers"),
  clans:[...document.querySelectorAll("#cloudClanSelect option")].filter(o=>o.value).map(o=>o.textContent),
  active:document.getElementById("cloudClanSelect").value,
  members:[...document.querySelectorAll("#cloudAccessList .cloud-access-row")].map(r=>r.querySelector("strong").textContent+"|"+(r.querySelector("select")?.value||r.querySelector("span")?.textContent||"")+"|"+!!r.querySelector("button")),
  invites:[...document.querySelectorAll("#cloudPendingList .cloud-invite-row")].map(r=>[...r.firstElementChild.children].map(e=>e.textContent).join("|")+"|"+[...r.querySelectorAll("button")].map(b=>b.textContent).join(",")),
  blocks:[...document.querySelectorAll("#cloudBlockedList .cloud-access-row")].map(r=>[...r.children].filter(e=>e.tagName!=="BUTTON").map(e=>e.textContent).join("")+"|"+[...r.querySelectorAll("button")].map(b=>b.textContent).join(",")),
  audit:[...document.querySelectorAll("#cloudAudit details.cloud-audit-item")].map(d=>d.querySelector("summary").textContent+"="+[...d.querySelectorAll("li")].map(l=>l.textContent).join(";")),
  otherSummary:document.querySelector("#cloudAudit .cloud-audit-other > summary")?.textContent||""};};
const NATIVE_READ=()=>{const q=k=>document.querySelector('#app-shell-root [data-key="'+k+'"]');const all=p=>[...document.querySelectorAll('#app-shell-root [data-key^="'+p+'"]')];
 return{identity:q("acc-identity")?.textContent||"",role:q("acc-role")?.textContent||"",presence:q("acc-presence")?.textContent||"",
  clans:all("acc-clan:").map(r=>r.querySelector(".pl-row-title").textContent+" · "+r.querySelector(".pl-row-sub").textContent.split(" · ").slice(1).join(" · ")),
  active:all("acc-clan:").find(r=>r.textContent.includes("Aktiv"))?.dataset.key.slice(9)||"",
  members:all("acc-member:").map(r=>r.querySelector(".pl-row-title").textContent+"|"+(r.querySelector("select")?.value||r.querySelector(".pl-muted")?.textContent||"")+"|"+!!r.querySelector("button")),
  invites:all("acc-invite:").map(r=>r.querySelector(".pl-row-title").textContent+"|"+r.querySelector(".pl-row-sub").textContent+"|"+[...r.querySelectorAll("button")].map(b=>b.textContent).join(",")),
  blocks:all("acc-block:").map(r=>r.querySelector(".pl-row-title").textContent+" · "+r.querySelector(".pl-row-sub").textContent+"|"+[...r.querySelectorAll("button")].map(b=>b.textContent).join(",")),
  audit:[...document.querySelectorAll('#app-shell-root [data-key^="acc-audit:"]')].map(d=>d.querySelector("summary").textContent+"="+[...d.querySelectorAll("li")].map(l=>l.textContent).join(";")),
  otherSummary:document.querySelector('#app-shell-root [data-key="acc-audit-other"] > summary')?.textContent||""};};

test("Clan & Konto nativ: Lesedaten (Clans, Rolle, Zugaenge, Einladungen, Sperren, Verlauf) = bestehende Kontoseite",{timeout:180000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const w=world();
  w.db.cwl_change_events=[
   {id:3,clan_id:"c1",actor_id:"u2",event_type:"profile_updated",revision:5,created_at:"2026-12-01T10:00:00Z",details:{plan_geaendert:true,bereiche:["locks"]}},
   {id:2,clan_id:"c1",actor_id:"u1",event_type:"profile_created",revision:1,created_at:"2026-11-30T10:00:00Z",details:{}},
   {id:1,clan_id:"c1",actor_id:null,event_type:"profile_updated",revision:2,created_at:"2026-11-30T11:00:00Z",details:{bereiche:["updatedAt"]}}];
  const page=await open(browser,s.address().port,w);
  await page.waitForFunction(()=>document.querySelectorAll("#cloudAudit details").length>0,null,{timeout:15000});
  await mountShell(page);await goNative(page);
  const legacy=await page.evaluate(LEGACY_READ),nat=await page.evaluate(NATIVE_READ);
  assert.ok(legacy.members.length===3&&legacy.invites.length===2&&legacy.blocks.length===2&&legacy.audit.length>=2,JSON.stringify(legacy));
  assert.deepEqual(nat.members,legacy.members,"Zugaenge");assert.deepEqual(nat.invites.map(norm),legacy.invites.map(norm),"Einladungen");assert.deepEqual(nat.blocks.map(norm),legacy.blocks.map(norm),"Sperren");
  assert.equal(nat.identity,legacy.identity);assert.equal(norm(nat.role),norm(legacy.role));assert.equal(nat.presence,legacy.presence);
  assert.deepEqual(nat.clans.map(c=>c.replace(/^(.+) · #\S+ · /,"$1 · ")),legacy.clans,"Clanliste");assert.equal(nat.active,legacy.active);
  assert.ok(nat.audit.length>=2);
  await shots(page,"konto");
  // Verlauf: gleiche Eintraege in gleicher Reihenfolge
  const sq=t=>String(t).replace(/\s+/g,"");
  assert.deepEqual(nat.audit.map(sq),legacy.audit.map(sq),"Verlauf");assert.equal(nat.otherSummary,legacy.otherSummary,"Gruppe Weitere Aktivitaeten");assert.ok(legacy.otherSummary.includes("(1)"));
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

// ---- commands: the same action through the old page and through the shell leaves the same database and the same server calls ----
const ask=async(page,native,button,input=null,final=true)=>{
 const panel=native?page.locator("dialog.pl-dialog[open]"):page.locator("#inlineActionPanel.open");
 await panel.waitFor({timeout:10000});
 if(input!==null)await (native?panel.locator("#pl-ask-input"):panel.locator("#inlineActionInput")).fill(input);
 await (native?panel.getByRole("button",{name:button,exact:true}):panel.locator("#inlineActionButtons button",{hasText:button})).click();
 if(final)await panel.waitFor({state:"hidden",timeout:10000});else await page.waitForTimeout(300);
};
// Wartet bedingungsbasiert statt nur zeitbasiert: Modell nicht mehr beschaeftigt und Datenbank + Serveraufrufe ueber mehrere Abfragen unveraendert (stabil auch unter Last).
const settle=async(page,ms=500)=>{await page.waitForTimeout(Math.min(ms,200));await page.evaluate(async()=>{const sig=()=>JSON.stringify([window.__FAKE?.rpcs?.length,window.__FAKE?.db]);let last=null,same=0;const t0=Date.now();while(same<4&&Date.now()-t0<15000){await new Promise(r=>setTimeout(r,120));const busy=window.CWLCloud?.account?.getModel?.().busy===true;const cur=sig();same=(!busy&&cur===last)?same+1:0;last=cur}await window.__planner?.whenIdle?.()})};
const nat=(page,k)=>page.locator('#app-shell-root [data-key="'+k+'"]');
const SCENARIOS={
 "Rolle aendern":{
  legacy:async p=>{await p.locator('#cloudAccessList .cloud-access-row',{hasText:"Vera"}).locator("select").selectOption("viewer");await ask(p,false,"Ändern")},
  native:async p=>{await nat(p,"acc-role:u2").selectOption("viewer");await ask(p,true,"Ändern")}},
 "Zugang entfernen":{
  legacy:async p=>{await p.locator('#cloudAccessList .cloud-access-row',{hasText:"Ben"}).getByRole("button",{name:"Entfernen"}).click();await ask(p,false,"Zugriff entfernen")},
  native:async p=>{await nat(p,"acc-remove:u3").click();await ask(p,true,"Zugriff entfernen")}},
 "Person sperren":{
  legacy:async p=>{await p.locator('#cloudAccessList .cloud-access-row',{hasText:"Ben"}).getByRole("button",{name:"Entfernen"}).click();await ask(p,false,"Dauerhaft sperren")},
  native:async p=>{await nat(p,"acc-remove:u3").click();await ask(p,true,"Dauerhaft sperren")}},
 "Sperre aufheben":{
  legacy:async p=>{await p.locator('#cloudBlockedList .cloud-access-row',{hasText:"Gustav"}).getByRole("button").click();await ask(p,false,"Freigeben")},
  native:async p=>{await nat(p,"acc-unblock:u7").click();await ask(p,true,"Freigeben")}},
 "Einladung widerrufen":{
  legacy:async p=>{await p.locator('#cloudPendingList .cloud-invite-row',{hasText:"Discord"}).getByRole("button",{name:"Widerrufen"}).click();await ask(p,false,"Zurückziehen")},
  native:async p=>{await nat(p,"acc-invite-revoke:i1").click();await ask(p,true,"Zurückziehen")}},
 "Gruppenlink bearbeiten":{
  legacy:async p=>{await p.locator('#cloudPendingList .cloud-invite-row',{hasText:"Discord"}).getByRole("button",{name:"Bearbeiten"}).click();await ask(p,false,"Weiter","Neu benannt",false);await ask(p,false,"Vize",null,false);await ask(p,false,"7 Tage")},
  native:async p=>{await nat(p,"acc-invite-edit:i1").click();await ask(p,true,"Weiter","Neu benannt",false);await ask(p,true,"Vize",null,false);await ask(p,true,"7 Tage")}},
 "Gruppenlink erstellen":{
  legacy:async p=>{await p.locator("#cloudInviteKind").selectOption("reusable");await p.locator("#cloudInviteLabel").fill("Stammtisch");await p.locator("#cloudInviteDuration").selectOption("24h");await p.locator("#cloudInviteRole").selectOption("editor");await p.locator("#cloudMakeInvite").click()},
  native:async p=>{await nat(p,"acc-invite-label").fill("Stammtisch");await nat(p,"acc-invite-duration").selectOption("24h");await nat(p,"acc-invite-role").selectOption("editor");await nat(p,"acc-invite-make").click()}},
 "Einmallink erstellen":{
  legacy:async p=>{await p.locator("#cloudInviteKind").selectOption("single");await p.locator("#cloudInviteRole").selectOption("viewer");await p.locator("#cloudMakeInvite").click()},
  native:async p=>{await nat(p,"acc-invite-kind").selectOption("single");await nat(p,"acc-invite-make").click()}},
 "Mit Code beitreten":{
  legacy:async p=>{await p.locator("#cloudJoinCode").fill("A".repeat(12));await p.locator("#cloudJoinName").fill("Neuling");await p.locator("#cloudJoin").click()},
  native:async p=>{await nat(p,"acc-join-code").fill("A".repeat(12));await nat(p,"acc-join-name").fill("Neuling");await nat(p,"acc-join").click()}},
 "Clan hinzufuegen":{
  legacy:async p=>{await p.locator("#cloudNewClanDetails summary").click();await p.locator("#cloudClanName").fill("Dritter Clan");await p.locator("#cloudClanTag").fill("2p8yq9j");await p.locator("#cloudCreateClan").click()},
  native:async p=>{await nat(p,"acc-create-details").locator("summary").click();await nat(p,"acc-create-name").fill("Dritter Clan");await nat(p,"acc-create-tag").fill("2p8yq9j");await nat(p,"acc-create").click()}},
 "Anzeigename":{
  legacy:async p=>{await p.locator("#cloudAlias").fill("Clanchef");await p.locator("#cloudSaveAlias").click()},
  native:async p=>{await nat(p,"acc-alias").fill("Clanchef");await nat(p,"acc-alias-save").click()}},
 "Clan wechseln":{
  legacy:async p=>{await p.locator("#cloudClanSelect").selectOption("c2")},
  native:async p=>{await nat(p,"acc-clan:c2").click()}},
 "Planer verlassen":{
  legacy:async p=>{await p.locator("#cloudClanSelect").selectOption("c2");await p.waitForFunction(()=>document.getElementById("cloudRole").textContent.includes("Beobachter"));await p.locator("#cloudLeaveBtn").click();await ask(p,false,"Clan verlassen")},
  native:async p=>{await nat(p,"acc-clan:c2").click();await p.waitForFunction(()=>window.CWLCloud.account.getModel().role==="viewer");await settle(p);await nat(p,"acc-leave").click();await ask(p,true,"Clan verlassen")}},
 "Clan loeschen":{
  legacy:async p=>{await p.locator("#cloudDeleteBtn").click();await ask(p,false,"Weiter","Testclan",false);await ask(p,false,"Clan löschen")},
  native:async p=>{await nat(p,"acc-delete").click();await ask(p,true,"Weiter","Testclan",false);await ask(p,true,"Clan löschen")}},
};
test("Clan & Konto nativ: jede Aktion hinterlaesst dieselbe Datenbank und dieselben Serveraufrufe wie die bestehende Kontoseite",{timeout:600000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  for(const [name,sc] of Object.entries(SCENARIOS)){
   const a=await open(browser,s.address().port);await a.evaluate(()=>{window.CWLShowAccountPage();for(const id of ["cloudBlockedDetails","cloudPendingDetails","cloudAccessDetails","cloudDangerZone"])document.getElementById(id).open=true});await sc.legacy(a);await a.waitForTimeout(800);const sa=await snap(a);
   const b=await open(browser,s.address().port);await mountShell(b);await goNative(b);await sc.native(b);await b.waitForTimeout(800);const sb=await snap(b);
   assert.deepEqual(sb.db,sa.db,name+": Datenbank");assert.deepEqual(sb.rpcs,sa.rpcs,name+": Serveraufrufe");
   assert.deepEqual(a.errors,[],name+" alt");assert.deepEqual(b.errors,[],name+" nativ");
   assert.notDeepEqual(sa.db,(d=>{delete d.cwl_clan_presence;return d})(world().db),name+": die Aktion hat etwas veraendert");
   await a.context().close();await b.context().close();
  }
 }finally{await browser.close();s.close()}
});

// ---- login, registration, password reset, invitation: the same action through the old dialogs and the shell ----
async function openGuest(browser,port,query=""){
 const ctx=await browser.newContext({viewport:{width:390,height:844}});
 const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
 await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());
 const w=world();w.session=null;
 await fake.install(page,w);
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html"+query,{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.CWLCloud?.account?.getModel&&document.getElementById("cloudAuth"),null,{timeout:30000});
 await page.waitForTimeout(400);
 return page;
}
const sess=page=>page.evaluate(()=>({session:window.__FAKE.session,signups:window.__FAKE.signups||[],resets:window.__FAKE.resets||[],rpcs:window.__FAKE.rpcs.filter(r=>r.name!=="cwl_touch_presence"),memberships:window.__FAKE.db.cwl_clan_memberships.filter(m=>m.display_name==="Neuling")}));
const AUTH={
 "Anmelden":{
  legacy:async p=>{await p.evaluate(()=>document.getElementById("cloudOverlay").classList.add("open"));await p.locator("#cloudEmail").fill("u1@example.invalid");await p.locator("#cloudPassword").fill("geheim123");await p.locator("#cloudLogin").click();await p.waitForFunction(()=>window.CWLCloud.active===true)},
  native:async p=>{await nat(p,"acc-email").fill("u1@example.invalid");await nat(p,"acc-password").fill("geheim123");await nat(p,"acc-login").click();await p.waitForFunction(()=>window.CWLCloud.active===true)}},
 "Registrieren":{
  legacy:async p=>{await p.evaluate(()=>document.getElementById("cloudOverlay").classList.add("open"));await p.locator("#cloudEmail").fill("neu@example.invalid");await p.locator("#cloudPassword").fill("geheim123");await p.locator("#cloudSignup").click();await p.waitForFunction(()=>(window.__FAKE.signups||[]).length===1)},
  native:async p=>{await nat(p,"acc-email").fill("neu@example.invalid");await nat(p,"acc-password").fill("geheim123");await nat(p,"acc-signup").click();await p.waitForFunction(()=>(window.__FAKE.signups||[]).length===1)}},
 "Passwort vergessen":{
  legacy:async p=>{await p.evaluate(()=>document.getElementById("cloudOverlay").classList.add("open"));await p.locator("#cloudForgotPassword").click();await p.locator("#cloudRecoveryEmail").fill("u1@example.invalid");await p.locator("#cloudSendReset").click();await p.waitForFunction(()=>(window.__FAKE.resets||[]).length===1)},
  native:async p=>{await nat(p,"acc-forgot").click();await nat(p,"acc-forgot-email").fill("u1@example.invalid");await nat(p,"acc-forgot-send").click();await p.waitForFunction(()=>(window.__FAKE.resets||[]).length===1);await nat(p,"acc-reset-sent").waitFor()}},
};
// Real key presses, not fill(): e-mail fields expose no caret position, so a rebuild while typing reversed the address.
const engines=()=>[chromium,...(/webkit/.test(process.env.SHELL_ENGINES||"")?[require("playwright").webkit]:[])];
test("Anmeldeformular: Tippen, Korrektur in der Mitte, Einfügen und Passwort vergessen behalten Cursor und Werte",{timeout:200000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));
 try{
  for(const engine of engines()){
   const browser=await engine.launch({headless:true,...(engine===chromium?{args:["--no-sandbox"]}:{})});
   try{
    const b=await openGuest(browser,s.address().port);await mountShell(b);await goNativeGuest(b);
    const mail=nat(b,"acc-email"),pw=nat(b,"acc-password");
    const refresh=()=>b.evaluate(()=>window.__planner.store.set({})); // a data update of the app rebuilds the page
    await mail.click();await b.keyboard.type("u1@example.invalid");
    assert.equal(await mail.inputValue(),"u1@example.invalid",engine.name()+" Tippen");
    for(let i=0;i<8;i++)await b.keyboard.press("ArrowLeft");
    await b.keyboard.type("QQ");await refresh();await b.keyboard.type("R");
    assert.equal(await mail.inputValue(),"u1@exampleQQR.invalid",engine.name()+" Korrektur in der Mitte, auch nach Aktualisierung");
    for(let i=0;i<3;i++)await b.keyboard.press("Backspace");
    await pw.click();await b.keyboard.type("geheim");await refresh();await b.keyboard.type("123");
    assert.equal(await pw.inputValue(),"geheim123");assert.equal(await mail.inputValue(),"u1@example.invalid");
    await nat(b,"acc-login").click();await b.waitForFunction(()=>window.CWLCloud.active===true);
    assert.deepEqual(b.errors,[]);await b.context().close();
    const c=await openGuest(browser,s.address().port);await mountShell(c);await goNativeGuest(c);
    await nat(c,"acc-forgot").click();await nat(c,"acc-forgot-email").click();
    await c.keyboard.insertText("u1@example.inv");await c.keyboard.type("alid");
    assert.equal(await nat(c,"acc-forgot-email").inputValue(),"u1@example.invalid",engine.name()+" Einfügen und Weitertippen");
    await nat(c,"acc-forgot-send").click();await c.waitForFunction(()=>(window.__FAKE.resets||[]).length===1);
    assert.match(JSON.stringify(await c.evaluate(()=>window.__FAKE.resets)),/u1@example\.invalid/);
    assert.deepEqual(c.errors,[]);await c.context().close();
   }finally{await browser.close()}
  }
 }finally{s.close()}
});

test("Anmelden, Registrieren, Passwort vergessen: nativ = alter Dialog (Sitzung, Aufrufe, Reaktion)",{timeout:300000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  for(const [name,sc] of Object.entries(AUTH)){
   const a=await openGuest(browser,s.address().port);await sc.legacy(a);await a.waitForTimeout(600);const sa=await sess(a);
   const b=await openGuest(browser,s.address().port);await mountShell(b);await goNativeGuest(b);await sc.native(b);await b.waitForTimeout(600);const sb=await sess(b);
   assert.deepEqual(sb,sa,name);assert.deepEqual(a.errors,[],name+" alt");assert.deepEqual(b.errors,[],name+" nativ");
   await a.context().close();await b.context().close();
  }
  // falsche Zugangsdaten: dieselbe Fehlermeldung wie im alten Dialog
  const b=await openGuest(browser,s.address().port);await mountShell(b);
  // "Anmelden" von jeder Stelle bleibt in der neuen Oberflaeche (kein Umweg ueber die bisherige)
  await b.evaluate(()=>window.__planner.ctx.openAuth());
  await b.waitForSelector('#app-shell-root [data-key="acc-login"]',{timeout:15000});
  assert.match(b.url(),/#\/clan-konto/);assert.equal(await b.locator('dialog[open] [data-key="auth-go"]').count(),0);
  await shots(b,"anmelden");
  await nat(b,"acc-email").fill("u1@example.invalid");await nat(b,"acc-password").fill("falsch-falsch");await nat(b,"acc-login").click();
  await b.waitForFunction(()=>/Invalid login credentials/.test(document.querySelector(".pl-toast")?.textContent||""));
  assert.equal(await b.evaluate(()=>window.__FAKE.session),null);
  // zu kurzes Passwort
  await nat(b,"acc-password").fill("kurz");await nat(b,"acc-login").click();
  await b.waitForFunction(()=>/mindestens 8 Zeichen/.test(document.querySelector(".pl-toast")?.textContent||""));
 }finally{await browser.close();s.close()}
});
const shots=async(page,name)=>{ // Sichtpruefung (kein Teil der Zusicherung): dunkel/hell, 390/1440/2560 px
 if(!process.env.CWL_SHOT)return;
 await page.addStyleTag({content:"body>.app,body>nav.bottomnav{display:none!important}"});
 for(const [w,h] of [[390,844],[1440,900],[2560,1200]])for(const th of ["dark","light"]){await page.setViewportSize({width:w,height:h});await page.evaluate(t=>{document.documentElement.dataset.theme=t},th);await page.waitForTimeout(250);await page.screenshot({path:`${process.env.CWL_SHOT}-${name}-${w}-${th}.png`,fullPage:w===390})}
};
const goNativeGuest=async page=>{await page.evaluate(()=>{location.hash="#/clan-konto"});await page.waitForSelector('#app-shell-root [data-key="acc-login"]',{timeout:15000});await page.evaluate(()=>window.__planner.whenIdle())};

test("Einladungslink: nativer Dialog = alter Dialog (Vorschau, Anmeldung, Beitritt mit Namen)",{timeout:300000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 const code="A".repeat(24);
 try{
  const a=await openGuest(browser,s.address().port,"?invite="+code);
  await a.waitForSelector("#inviteWelcome.open",{timeout:15000});await a.waitForFunction(()=>!document.getElementById("inviteWelcomeActions").hidden);
  const la=await a.evaluate(()=>({title:document.getElementById("inviteWelcomeTitle").textContent,intro:document.getElementById("inviteWelcomeIntro").textContent,role:document.getElementById("inviteWelcomeRole").textContent}));
  await a.locator("#inviteWelcomeName").fill("Neuling");await a.locator("#inviteWelcomeLoginChoice").click();await a.locator("#inviteWelcomeEmail").fill("u1@example.invalid");await a.locator("#inviteWelcomePassword").fill("geheim123");await a.locator("#inviteWelcomeAuthSubmit").click();
  await a.waitForFunction(()=>!document.getElementById("inviteWelcomeSigned").hidden);await a.locator("#inviteWelcomeJoin").click();await a.waitForFunction(()=>!document.getElementById("inviteWelcome").classList.contains("open"),null,{timeout:8000}).catch(async e=>{throw Error("legacy join stuck: "+await a.evaluate(()=>document.getElementById("inviteWelcomeError").textContent+"|"+JSON.stringify(window.__FAKE.rpcs.map(r=>r.name)))+" "+e.message)});await a.waitForTimeout(600);
  const sa=await sess(a);
  const b=await openGuest(browser,s.address().port,"?invite="+code);await mountShell(b);
  const dlg=b.locator("dialog.pl-dialog[open]");await dlg.waitFor({timeout:15000});await b.waitForFunction(()=>document.querySelector('dialog [data-key="invite-name"]'));
  const lb=await b.evaluate(()=>({title:document.querySelector("dialog.pl-dialog h2").textContent,intro:document.querySelector('[data-key="invite-intro"]').textContent,role:document.querySelector('[data-key="invite-role"]').textContent}));
  assert.deepEqual(lb,la,"Vorschau des Einladungslinks");await shots(b,"einladung");
  assert.equal(await b.evaluate(()=>getComputedStyle(document.getElementById("inviteWelcome")).display),"none","alter Einladungsdialog bleibt verborgen");
  await dlg.locator('[data-key="invite-name"]').fill("Neuling");await dlg.locator('[data-key="invite-login"]').click();
  await dlg.locator('[data-key="invite-email"]').fill("u1@example.invalid");await dlg.locator('[data-key="invite-password"]').fill("geheim123");await dlg.locator('[data-key="invite-auth-submit"]').click();
  await dlg.locator('[data-key="invite-join"]').waitFor({timeout:15000});await dlg.locator('[data-key="invite-join"]').click();
  await b.waitForFunction(()=>!document.querySelector("dialog.pl-dialog[open]"),null,{timeout:15000});await b.waitForTimeout(600);
  const sb=await sess(b);
  assert.deepEqual(sb,sa,"Sitzung, Serveraufrufe, Mitgliedschaft");assert.ok(sa.rpcs.some(r=>r.name==="cwl_redeem_reusable_invite"&&r.args.p_name==="Neuling"));
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
  // Start ueber den Einladungslink: die neue Oberflaeche laedt selbst und bleibt nach dem Beitritt
  const d=await openGuest(browser,s.address().port,"?shell=1&invite="+code);
  const own=d.locator("dialog.pl-dialog[open]");await own.waitFor({timeout:30000});
  assert.equal(await d.evaluate(()=>document.documentElement.dataset.shell),"on");
  assert.equal(await d.evaluate(()=>getComputedStyle(document.getElementById("inviteWelcome")).display),"none","kein zweiter Dialog");
  await own.locator('[data-key="invite-name"]').fill("Neuling");await own.locator('[data-key="invite-login"]').click();
  await own.locator('[data-key="invite-email"]').fill("u1@example.invalid");await own.locator('[data-key="invite-password"]').fill("geheim123");await own.locator('[data-key="invite-auth-submit"]').click();
  await own.locator('[data-key="invite-join"]').waitFor({timeout:15000});await own.locator('[data-key="invite-join"]').click();
  await d.waitForFunction(()=>!document.querySelector("dialog.pl-dialog[open]"),null,{timeout:15000});await d.waitForTimeout(600);
  assert.equal(await d.evaluate(()=>document.documentElement.dataset.shell),"on");
  assert.equal(await d.locator("body > .app").isVisible(),false,"die bisherige Oberflaeche erscheint nicht");
  assert.ok((await sess(d)).rpcs.some(r=>r.name==="cwl_redeem_reusable_invite"));
  assert.deepEqual(d.errors,[]);
  // Schliessen verwirft die Einladung wie im alten Dialog
  const c=await openGuest(browser,s.address().port,"?invite="+code);await mountShell(c);await c.locator("dialog.pl-dialog[open]").waitFor({timeout:15000});
  await c.keyboard.press("Escape");await c.waitForFunction(()=>!document.getElementById("inviteWelcome").classList.contains("open")&&!document.querySelector("dialog.pl-dialog[open]"));
  assert.equal(await c.evaluate(()=>location.search),"");
 }finally{await browser.close();s.close()}
});

// ---- Review 5 P2: other roles, aborted dialogs, stale clan, password leftovers ----
const KEYS=page=>page.evaluate(()=>[...document.querySelectorAll('#app-shell-root [data-key^="acc-"]')].map(e=>e.getAttribute("data-key")).sort());
const ROLE_CASES={
 "Vize":{me:"u2",expectKeys:{has:["acc-invite-make","acc-leave","acc-alias-save","acc-remove:u3"],hasNot:["acc-delete","acc-role:u1","acc-role:u2","acc-role:u3","acc-role:u4","acc-remove:u1","acc-remove:u4"]}},
 "Beobachter":{me:"u3",expectKeys:{has:["acc-leave"],hasNot:["acc-delete","acc-invite-make","acc-role:u1","acc-role:u2","acc-role:u3","acc-remove:u1","acc-remove:u2","acc-remove:u3","acc-invite-revoke:i1","acc-invite-copy:i1","acc-invite-edit:i1","acc-unblock:u7","acc-unblock:u8"]}},
};
test("Clan & Konto nativ: Vize und Beobachter sehen genau die Zugaenge, Knoepfe und Abschnitte der bestehenden Kontoseite (nicht nur als Besitzer)",{timeout:300000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  for(const [name,c] of Object.entries(ROLE_CASES)){
   const w=world(c.me);w.db.cwl_clan_memberships.push({clan_id:"c1",user_id:"u4",role:"editor",display_name:"Eva",joined_at:"2026-01-04T00:00:00Z"});
   const page=await open(browser,s.address().port,w,false);await page.waitForTimeout(1200);
   await mountShell(page);await goNative(page);
   const legacy=await page.evaluate(LEGACY_READ),nat=await page.evaluate(NATIVE_READ);
   assert.deepEqual(nat.members,legacy.members,name+": Zugaenge und Knoepfe je Zeile");
   assert.deepEqual(nat.invites.map(norm),legacy.invites.map(norm),name+": Einladungen und Knoepfe");
   assert.deepEqual(nat.blocks.map(norm),legacy.blocks.map(norm),name+": Sperren und Knoepfe");
   assert.equal(norm(nat.role),norm(legacy.role),name+": Rolle");assert.equal(nat.identity,legacy.identity);
   const keys=await KEYS(page);
   for(const k of c.expectKeys.has)assert.ok(keys.includes(k),name+": "+k+" fehlt");
   for(const k of c.expectKeys.hasNot)assert.ok(!keys.includes(k),name+": "+k+" darf nicht angeboten werden");
   // Knoepfe der Mitgliederzeilen: nur die, die auch die bestehende Zeile hat
   const legBtns=await page.evaluate(()=>[...document.querySelectorAll("#cloudAccessList .cloud-access-row")].map(r=>r.querySelector("strong").textContent+":"+[...r.querySelectorAll("button")].map(b=>b.textContent).join(",")));
   const natBtns=await page.evaluate(()=>[...document.querySelectorAll('#app-shell-root [data-key^="acc-member:"]')].map(r=>r.querySelector(".pl-row-title").textContent+":"+[...r.querySelectorAll("button")].map(b=>b.textContent).join(",")));
   assert.deepEqual(natBtns.map(x=>x.replace(/ \(du\)/,"")),legBtns.map(x=>x.replace(/ \(du\)/,"")),name+": Knoepfe je Person");
   // Befehle lehnen ab, was die Rolle nicht darf (auch ohne Knopf): ohne Rueckfrage, ohne Serveraufruf, ohne Aenderung
   const dbBefore=await page.evaluate(()=>JSON.stringify(window.__FAKE.db));
   const rpcBefore=await page.evaluate(()=>window.__FAKE.rpcs.filter(r=>r.name!=="cwl_touch_presence").length);
   const must={changeRole:["u3","editor"],removeOwner:null,deleteClan:[]};
   const run=(fn,args)=>page.evaluate(async([fn,args])=>{const c=window.CWLCloud.account.commands;const call=fn==="removeOwner"?c.removeMember("u1"):c[fn](...args);return Promise.race([call.then(r=>({...r,pending:false})),new Promise(r=>setTimeout(()=>r({ok:false,pending:true}),2500))])},[fn,args||[]]);
   for(const [fn,args] of Object.entries(must)){const r=await run(fn,args);assert.deepEqual([r.ok,r.pending],[false,false],name+": "+fn+" muss ohne Rueckfrage abgelehnt werden");}
   if(name==="Beobachter")for(const [fn,args] of [["removeMember",["u3"]],["revokeInvite",["i1"]],["unblock",["u7"]],["editInvite",["i1"]],["createInvite",[{kind:"reusable",role:"viewer",duration:"7d"}]]]){const r=await run(fn,args);assert.deepEqual([r.ok,r.pending],[false,false],name+": "+fn+" abgelehnt")}
   assert.equal(await page.evaluate(()=>JSON.stringify(window.__FAKE.db)),dbBefore,name+": Datenbank unveraendert");
   assert.equal(await page.evaluate(()=>window.__FAKE.rpcs.filter(r=>r.name!=="cwl_touch_presence").length),rpcBefore,name+": keine Serveraufrufe");
   const misc=await page.evaluate(async()=>({recover:await window.CWLCloud.account.commands.recover({password:"neuespasswort1",confirm:"neuespasswort1"}),conflict:await window.CWLLegacy.commands.openConflict()}));
   assert.equal(misc.recover.ok,false,name+": Passwort ohne Wiederherstellungslink nicht aenderbar");assert.equal(misc.conflict.ok,false,name+": ohne Konflikt gibt es nichts zu loesen");
   assert.equal(await page.evaluate(()=>(window.__FAKE.passwordUpdates||[]).length),0);
   assert.deepEqual(page.errors,[],name);await page.context().close();
  }
  // Gast: keine Zugaenge, keine Verwaltung, nur Anmeldung
  const g=await openGuest(browser,s.address().port);await mountShell(g);await goNativeGuest(g);
  const gk=await KEYS(g);
  assert.ok(gk.includes("acc-login"));for(const k of gk)assert.ok(!/^acc-(member|invite|remove|role|delete|leave|unblock|block)/.test(k),"Gast: "+k);
  const gr=await g.evaluate(async()=>{const c=window.CWLCloud.account.commands;return[await c.removeMember("u3"),await c.deleteClan(),await c.createInvite({}),await c.changeRole("u2","viewer"),await c.leaveClan()]});
  for(const r of gr)assert.equal(r.ok,false,"Gast-Befehl muss abgelehnt werden");
  assert.equal((await g.evaluate(()=>window.__FAKE.rpcs.filter(r=>!/presence|preview/.test(r.name)).length)),0,"Gast loest keine Serveraufrufe aus");
 }finally{await browser.close();s.close()}
});
const ABORT={
 "Zugang entfernen":async p=>{await nat(p,"acc-remove:u3").click()},
 "Einladung widerrufen":async p=>{await nat(p,"acc-invite-revoke:i1").click()},
 "Gruppenlink bearbeiten":async p=>{await nat(p,"acc-invite-edit:i1").click()},
 "Sperre aufheben":async p=>{await nat(p,"acc-unblock:u7").click()},
 "Planer verlassen":async p=>{await nat(p,"acc-clan:c2").click();await p.waitForFunction(()=>window.CWLCloud.account.getModel().role==="viewer");await settle(p);await nat(p,"acc-leave").click()},
 "Clan loeschen":async p=>{await nat(p,"acc-delete").click()},
 "Rolle aendern":async p=>{await nat(p,"acc-role:u2").selectOption("viewer")},
};
test("Clan & Konto nativ: Abbrechen, Escape und Schliessen der Rueckfrage aendern nichts (Datenbank und Serveraufrufe bleiben)",{timeout:600000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  for(const [name,start] of Object.entries(ABORT)){
   for(const how of ["escape","abbrechen"]){
    const b=await open(browser,s.address().port);await mountShell(b);await goNative(b);
    const before=await snap(b);
    await start(b);
    const dlg=b.locator("dialog.pl-dialog[open]");await dlg.waitFor({timeout:10000});
    const mid=await snap(b);
    if(how==="escape")await b.keyboard.press("Escape");else await dlg.getByRole("button",{name:/Abbrechen|Zurück|Schließen/}).first().click();
    await dlg.waitFor({state:"hidden",timeout:10000});await b.waitForTimeout(500);
    const after=await snap(b);
    // "Planer verlassen" wechselt vorher bewusst in Clan 2: das ist keine Folge der Rueckfrage
    const keep=name==="Planer verlassen"?{db:mid.db}:{db:before.db};
    assert.deepEqual(after.db,keep.db,name+"/"+how+": Datenbank");
    const rpcNames=r=>r.rpcs.map(x=>x.name);
    assert.deepEqual(rpcNames(after).filter(n=>!rpcNames(mid).includes(n)||rpcNames(after).length>rpcNames(mid).length),[],name+"/"+how+": keine weiteren Serveraufrufe nach dem Abbruch");
    assert.deepEqual(b.errors,[],name);await b.context().close();
   }
  }
 }finally{await browser.close();s.close()}
});
test("Clan & Konto nativ: nach Clanwechsel steht nichts aus dem alten Clan im Modell, veraltete Befehle werden abgelehnt, Eingaben wandern nicht mit",{timeout:300000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const b=await open(browser,s.address().port);await mountShell(b);await goNative(b);
  await nat(b,"acc-alias").fill("Nur fuer Clan 1");
  assert.ok(await b.evaluate(()=>window.CWLCloud.account.getModel().access.members.some(m=>m.userId==="u2")),"Vorbedingung: Vera in Clan 1");
  await b.evaluate(()=>{window.__FAKE.db.cwl_clan_memberships.find(m=>m.clan_id==="c2"&&m.user_id==="u1").display_name="Olli-Zwei";window.__FAKE.delay={cwl_clan_memberships:600,cwl_clan_invites:600,cwl_access_blocks:600};window.__states=[];window.addEventListener("cwl:account-model",()=>{const x=window.CWLCloud.account.getModel();window.__states.push({clanId:x.clanId,ready:x.access.ready,members:x.access.members.map(a=>a.userId),invites:x.access.invites.map(i=>i.id),blocks:x.access.blocks.map(a=>a.userId),alias:x.alias,audit:x.audit,presence:x.presence})})});
  await nat(b,"acc-clan:c2").click();await b.waitForFunction(()=>window.CWLCloud.account.getModel().clanId==="c2"&&window.CWLCloud.account.getModel().role==="viewer");await settle(b,1500);
  const states=await b.evaluate(()=>window.__states.filter(x=>x.clanId==="c2"));
  assert.ok(states.length>0,"Zwischenzustaende beobachtet");
  assert.ok(states.some(x=>x.ready===false),"waehrend des Ladens gilt die Zugangsliste nicht als bereit");
  for(const x of states){
   if(!x.ready){assert.deepEqual([x.members,x.invites,x.blocks],[[],[],[]],"nicht bereit: keine Daten des alten Clans");}
   assert.ok(!x.members.some(id=>["u2","u3"].includes(id))&&!x.invites.includes("i1")&&!x.blocks.includes("u7"),"Daten aus Clan 1 im Modell von Clan 2: "+JSON.stringify(x));
   assert.notEqual(x.alias,"Olli","Anzeigename aus Clan 1 im Modell von Clan 2");assert.ok(x.audit===null||x.audit===undefined||!JSON.stringify(x.audit).includes("Plan"),"Verlauf aus Clan 1");
  }
  const m=await b.evaluate(()=>{const x=window.CWLCloud.account.getModel();return{members:x.access.members.map(a=>a.userId),invites:x.access.invites.map(i=>i.id),blocks:x.access.blocks.map(a=>a.userId),audit:x.audit,alias:x.alias,presence:x.presence}});
  for(const id of ["u2","u3"])assert.ok(!m.members.includes(id),"Person aus Clan 1 im Modell von Clan 2: "+id);
  assert.deepEqual(m.invites,[]);assert.deepEqual(m.blocks,[]);
  const dom=await b.evaluate(()=>document.querySelector("#app-shell-root .pl-main").textContent);
  for(const word of ["Vera","Discord","Gustav","Erna"])assert.ok(!dom.includes(word),"aus Clan 1 sichtbar: "+word);
  const aliasField=await b.evaluate(()=>document.querySelector('#app-shell-root [data-key="acc-alias"]')?.value??null);
  assert.notEqual(aliasField,"Nur fuer Clan 1","nicht gespeicherter Anzeigename wandert nicht in den anderen Clan");
  // ein Befehl mit einer Person des alten Clans wird nicht ausgefuehrt
  const rpcBefore=await b.evaluate(()=>window.__FAKE.rpcs.length);
  const res=await b.evaluate(async()=>{const c=window.CWLCloud.account.commands;return[await c.removeMember("u3"),await c.changeRole("u2","viewer"),await c.unblock("u7"),await c.revokeInvite("i1")]});
  for(const r of res)assert.equal(r.ok,false);
  assert.equal(await b.evaluate(()=>window.__FAKE.rpcs.filter(x=>/remove|ban|unblock|update_reusable|revoke/.test(x.name)).length),0);void rpcBefore;
  // ein Clan, der nicht in der eigenen Liste steht, wird nicht gewaehlt
  await b.evaluate(()=>{window.__FAKE.delay=null});await b.waitForFunction(()=>window.CWLCloud.account.getModel().busy===false,null,{timeout:15000});await settle(b,600);
  const foreign=await b.evaluate(()=>window.CWLCloud.account.commands.selectClan("fremder-clan"));
  assert.equal(foreign.ok,false,"fremder Clan wird abgelehnt");assert.equal(await b.evaluate(()=>window.CWLCloud.account.getModel().clanId),"c2");
  assert.deepEqual(b.errors,[]);
 }finally{await browser.close();s.close()}
});
test("Passwort bleibt nicht im Formular: nach Anmelden und Abmelden sind Passwortfelder in der Shell und in der bestehenden Seite leer",{timeout:300000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const pw=page=>page.evaluate(()=>({store:window.__planner.store.get().accountForm?.auth?.password??"",shellField:document.querySelector('#app-shell-root [data-key="acc-password"]')?.value??"",legacy:document.getElementById("cloudPassword").value,welcome:document.getElementById("inviteWelcomePassword").value}));
  const b=await openGuest(browser,s.address().port);await mountShell(b);await goNativeGuest(b);
  await nat(b,"acc-email").fill("u1@example.invalid");await nat(b,"acc-password").fill("geheim123");
  assert.equal((await pw(b)).shellField,"geheim123");
  await nat(b,"acc-login").click();await b.waitForFunction(()=>window.CWLCloud.active===true);await settle(b,800);
  assert.deepEqual(await pw(b),{store:"",shellField:"",legacy:"",welcome:""},"nach Anmeldung");
  // Abmelden ueber den Befehl; danach steht kein Passwort mehr im Formular
  await b.evaluate(()=>window.__planner.store.set(s=>({accountForm:{...s.accountForm,auth:{...s.accountForm?.auth,password:"uebrig"}}})));
  await b.evaluate(()=>window.CWLCloud.account.commands.logout()).catch(()=>{});await b.waitForTimeout(600);
  await b.waitForFunction(()=>window.CWLCloud.active!==true,null,{timeout:10000}).catch(()=>{});
  await goNativeGuest(b).catch(()=>{});await settle(b,600);
  assert.deepEqual(await pw(b),{store:"",shellField:"",legacy:"",welcome:""},"nach Abmeldung");
  // bestehende Seite: Passwortfeld wird nach Anmeldung und Abmeldung geleert (auch wenn der Dialog nie nativ war)
  const a=await openGuest(browser,s.address().port);
  await a.evaluate(()=>document.getElementById("cloudOverlay").classList.add("open"));await a.locator("#cloudEmail").fill("u1@example.invalid");await a.locator("#cloudPassword").fill("geheim123");await a.locator("#cloudLogin").click();await a.waitForFunction(()=>window.CWLCloud.active===true);await a.waitForTimeout(500);
  assert.equal(await a.evaluate(()=>document.getElementById("cloudPassword").value),"","bestehende Seite: nach Anmeldung leer");
  await a.evaluate(()=>{document.getElementById("cloudPassword").value="uebrig"});
  await a.evaluate(()=>window.CWLCloud.account.commands.logout());await a.waitForTimeout(800);
  assert.equal(await a.evaluate(()=>document.getElementById("cloudPassword").value),"","bestehende Seite: nach Abmeldung leer");
  assert.deepEqual(b.errors,[]);assert.deepEqual(a.errors,[]);
 }finally{await browser.close();s.close()}
});
