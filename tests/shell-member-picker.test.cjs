"use strict";
// Raster-Auswahl fuer Rathaus und 3★-Stärke (Kader-Detail, Mehrfachauswahl) = Auswahldialog der bestehenden Mitgliederkarte: gleiche Optionen, gleiche Schreibwege.
// Serverantworten sind feste Testdaten (fake-supabase); nie gegen eine echte Datenbank.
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
const member=(i,extra={})=>({id:"m"+i,name:"Spieler "+i,townHall:15,participating:true,fixed:false,statuses:Array(7).fill("auto"),threeStar:"unknown",priority:0,...extra});
const profile=()=>({id:"p1",name:"Testclan",config:{slots:15,days:7},members:[member(1),member(2)],archives:[],locks:Array.from({length:7},()=>({locked:false,lineup:[]}))});
const world=(role="owner",tag=null)=>({
 session:{user:{id:"u1",email:"u1@example.invalid"}},users:[{id:"u1",email:"u1@example.invalid",password:"geheim123"}],
 db:{cwl_clans:[{id:"c1",name:"Testclan",clash_tag:tag,owner_user_id:"u9"}],
  cwl_clan_memberships:[{clan_id:"c1",user_id:"u1",role,display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"},{clan_id:"c1",user_id:"u9",role:"owner",display_name:"Chef",joined_at:"2026-01-01T00:00:00Z"}],
  cwl_cloud_profiles:[{clan_id:"c1",revision:3,profile_json:profile()}],cwl_profile_snapshots:[],
  cwl_group_archives:[],cwl_own_lineup_archives:[],cwl_change_events:[],cwl_plan_review_state:[],cwl_plan_suggestions:[],cwl_clan_presence:[],cwl_clan_invites:[],cwl_access_blocks:[]}
});
async function newPage(browser,port,w,vp={width:1280,height:900}){
 const ctx=await browser.newContext({viewport:vp,acceptDownloads:true});
 const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
 await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());
 await fake.install(page,w);
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
 return page;
}
const openCloud=async(browser,port,w)=>{const page=await newPage(browser,port,w);
 await page.waitForFunction(()=>window.CWLCloud?.active===true&&window.CWLLegacy?.getProfile?.()?.members?.length>0,null,{timeout:30000});return page};
const openLocal=async(browser,port)=>{const page=await newPage(browser,port,{session:null,users:[],db:{}});
 await page.waitForFunction(()=>window.CWLLegacy?.getProfile?.()&&document.getElementById("newProfileBtn")?.onclick&&typeof addMemberByName==="function",null,{timeout:30000});return page};
const mountShell=async page=>{await page.addStyleTag({content:css});await page.evaluate(async()=>{
 const m=await import("./shell-app.mjs?v="+(window.CWLLegacy?.version||"1.74.0")),{createLegacySource}=await import("./shell-legacy-source.mjs?v="+(window.CWLLegacy?.version||"1.74.0"));
 const r=document.createElement("div");r.id="app-shell-root";document.body.append(r);
 window.__planner=await m.mountPlanner(r,{source:createLegacySource(window),expose:true})});
 await page.addStyleTag({content:"body>.app,body>nav.bottomnav{display:none!important}"})};
const idle=page=>page.evaluate(()=>window.__planner.whenIdle());
const go=async(page,hash,sel)=>{await page.evaluate(h=>{location.hash=h},hash);await page.waitForSelector("#app-shell-root "+sel,{timeout:15000});await idle(page)};
const norm=t=>String(t||"").replace(/\s+/g," ").trim();
const S='#app-shell-root ';
const key=k=>S+'[data-key="'+k+'"]';
const bare=k=>'[data-key="'+k+'"]';
const ask=async(page,button,input)=>{await page.waitForSelector('[data-key="ask:'+button+'"]',{timeout:10000});if(input!==undefined)await page.locator('[data-key="ask-input"]').fill(input);await page.locator('[data-key="ask:'+button+'"]').click();await idle(page)};

const openAt=async(browser,port,vp)=>{const page=await newPage(browser,port,world("owner",null),vp);
 await page.waitForFunction(()=>window.CWLCloud?.active===true&&window.CWLLegacy?.getProfile?.()?.members?.length>0,null,{timeout:30000});return page};
const member1=page=>page.evaluate(()=>{const m=window.CWLLegacy.getProfile().members.find(x=>x.id==="m1");return {townHall:m.townHall,threeStar:m.threeStar}});
const th2=page=>page.evaluate(()=>window.CWLLegacy.getProfile().members.map(m=>m.townHall));
const labels=page=>page.evaluate(()=>[...document.querySelectorAll('dialog[open] [data-key="choice-grid"] button')].map(b=>b.textContent+(b.getAttribute("aria-pressed")==="true"?"*":"")));

test("Kader-Detail: Rathaus und 3★-Stärke per Raster-Dialog wie in der Mitgliederkarte (schmal), Auswahlfeld auf breitem Schirm",{timeout:200000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const page=await openAt(browser,s.address().port,{width:390,height:844});await mountShell(page);await go(page,"#/kader",bare("kader-q"));
  await page.locator(key("detail:m1")).click();await page.waitForSelector(bare("md-th-picker"));
  assert.equal(await page.locator(bare("md-th")).isVisible(),false,"unter 700 px kein Auswahlfeld fuer das Rathaus");assert.equal(await page.locator(bare("md-th-picker")).isVisible(),true);
  assert.equal(norm(await page.locator(bare("md-th-picker")).textContent()),"RH 15 ▾");
  // Optionen und Markierung: dieselben wie im Dialog der bestehenden Seite
  const legacyTh=await page.evaluate(()=>{openTownHallPicker(15,()=>{});const l=[...document.querySelectorAll("#townHallPickerGrid .townhall-choice")].map(b=>b.textContent+(b.getAttribute("aria-pressed")==="true"?"*":""));closeTownHallPicker();return l});
  await page.locator(bare("md-th-picker")).click();await page.waitForSelector(bare("choice-grid"));
  const nativeTh=await labels(page);assert.deepEqual(nativeTh,legacyTh,"Rathaus: gleiche Optionen und gleiche Markierung");
  assert.equal(nativeTh.length,18);assert.equal(nativeTh[0],"RH –");assert.equal(nativeTh[1],"RH 19");assert.ok(nativeTh.includes("RH 15*"));assert.equal(await page.locator("dialog[open] .pl-choice-grid.wide").count(),0,"vier Spalten bei kurzen Namen");
  assert.deepEqual(await page.locator("dialog[open] .pl-choice.chosen").allTextContents(),["RH 15"],"die aktuelle Stufe ist sichtbar hervorgehoben");
  if(process.env.CWL_SHOT)for(const th of ["dark","light"]){await page.evaluate(t=>{document.documentElement.dataset.theme=t},th);await page.waitForTimeout(200);await page.screenshot({path:process.env.CWL_SHOT+"-rathaus-390-"+th+".png"})}
  await page.locator(bare("choice:17")).click();await page.waitForFunction(()=>!document.querySelector('[data-key="choice-grid"]'));await idle(page);
  assert.equal((await member1(page)).townHall,17,"Wahl wird ueber dieselbe Funktion gespeichert");
  assert.equal(norm(await page.locator(bare("md-th-picker")).textContent()),"RH 17 ▾");
  await page.locator(bare("md-th-picker")).click();await page.waitForSelector(bare("choice-grid"));assert.ok((await labels(page)).includes("RH 17*"));
  await page.locator(bare("choice:")).click();await page.waitForFunction(()=>!document.querySelector('[data-key="choice-grid"]'));await idle(page);
  assert.equal((await member1(page)).townHall,null,"RH – entfernt das Rathaus");assert.equal(norm(await page.locator(bare("md-th-picker")).textContent()),"RH – ▾");
  // Schliessen ohne Wahl aendert nichts
  await page.locator(bare("md-th-picker")).click();await page.waitForSelector(bare("choice-grid"));await page.keyboard.press("Escape");await idle(page);assert.equal((await member1(page)).townHall,null);
  // 3★-Stärke: im Cloud-Clan immer Dialog; Beschriftungen sind lang (zwei Spalten)
  assert.equal(await page.locator(bare("md-str")).isVisible(),false);
  const legacyStr=await page.evaluate(()=>{openMemberChoicePicker("3★-Stärke auswählen",Object.entries(STRENGTH_LABELS).map(([value,label])=>({value,label})),"unknown",()=>{});const g=document.getElementById("townHallPickerGrid");const l=[[...g.querySelectorAll(".townhall-choice")].map(b=>b.textContent+(b.getAttribute("aria-pressed")==="true"?"*":"")),g.classList.contains("wide-options")];closeTownHallPicker();return l});
  await page.locator(bare("md-str-picker")).click();await page.waitForSelector(bare("choice-grid"));
  assert.deepEqual(await labels(page),legacyStr[0],"3★: gleiche Optionen");assert.equal(await page.locator("dialog[open] .pl-choice-grid").evaluate(e=>e.classList.contains("wide")),legacyStr[1],"zwei Spalten bei langen Namen");
  await page.locator(bare("choice:high")).click();await page.waitForFunction(()=>!document.querySelector('[data-key="choice-grid"]'));await idle(page);
  assert.equal((await member1(page)).threeStar,"high");assert.match(norm(await page.locator(bare("md-str-picker")).textContent()),/Oft 3★ ▾/);
  assert.deepEqual(page.errors,[]);
  // breiter Schirm: Auswahlfeld fuer das Rathaus, kein Rasterknopf (Altseite: dasselbe ab 700 px); 3★ bleibt Dialog
  await page.setViewportSize({width:1280,height:900});await page.waitForTimeout(100);
  assert.equal(await page.locator(bare("md-th")).isVisible(),true);assert.equal(await page.locator(bare("md-th-picker")).isVisible(),false);assert.equal(await page.locator(bare("md-str-picker")).isVisible(),true);
  await page.locator(bare("md-th")).selectOption("16");await idle(page);assert.equal((await member1(page)).townHall,16,"Auswahlfeld schreibt ueber denselben Weg");
 }finally{await browser.close();s.close()}
});

test("Mehrfachauswahl: Rathaus per Raster-Dialog (schmal) setzt oder entfernt bei allen Ausgewaehlten",{timeout:200000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const page=await openAt(browser,s.address().port,{width:390,height:844});await mountShell(page);await go(page,"#/kader",bare("kader-q"));
  await page.locator(key("m-select")).click();await idle(page);
  assert.equal(await page.locator(key("bulk-th")).isVisible(),false);assert.equal(await page.locator(key("bulk-th-picker")).isVisible(),false,"ohne Auswahl ist die Aenderung ausgeblendet");assert.equal(await page.locator(key("bulk-th-picker")).isDisabled(),true,"ohne Auswahl gesperrt");
  await page.locator(key("bulk-all")).click();await idle(page);assert.equal(await page.locator(key("bulk-th-picker")).isDisabled(),false);assert.equal(await page.locator(key("bulk-th-picker")).isVisible(),true);
  const legacyBulk=await page.evaluate(()=>{openTownHallPicker(null,()=>{});const l=[...document.querySelectorAll("#townHallPickerGrid .townhall-choice")].map(b=>b.textContent);closeTownHallPicker();return l});
  await page.locator(key("bulk-th-picker")).click();await page.waitForSelector(bare("choice-grid"));assert.deepEqual((await labels(page)).map(x=>x.replace("*","")),legacyBulk,"gleiche Optionen wie im Dialog der Altseite");
  await page.locator(bare("choice:16")).click();await page.waitForFunction(()=>!document.querySelector('[data-key="choice-grid"]'));await idle(page);
  assert.deepEqual(await th2(page),[16,16]);
  await page.locator(key("bulk-th-picker")).click();await page.waitForSelector(bare("choice-grid"));await page.locator(bare("choice:none")).click();await page.waitForFunction(()=>!document.querySelector('[data-key="choice-grid"]'));await idle(page);
  assert.deepEqual(await th2(page),[null,null],"RH – entfernt bei allen Ausgewaehlten");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});
