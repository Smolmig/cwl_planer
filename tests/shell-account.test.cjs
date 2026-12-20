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
async function open(browser,port,w=world()){
 const ctx=await browser.newContext({viewport:{width:390,height:844}});
 const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
 await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());
 await fake.install(page,w);
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.CWLCloud?.active===true&&document.querySelectorAll("#cloudAccessList .cloud-access-row").length>0,null,{timeout:30000});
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
const mountShell=page=>page.evaluate(async()=>{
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
const settle=async(page,ms=500)=>{await page.waitForTimeout(ms);await page.evaluate(()=>window.__planner?.whenIdle?.())};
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
