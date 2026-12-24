"use strict";
// Benachrichtigungen (Glocke + Dialog) der Shell vs. bestehender Dialog: gleiche Eintraege, Texte, Zaehler, Lesemarken und Rollen. Serverantworten sind feste Testdaten (fake-supabase).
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
const profile=()=>({id:"p1",name:"Testclan",config:{slots:4,days:7},members:[1,2,3,4,5,6].map(i=>member(i,{playerTag:"#PYL"+"QGRJCUV"[i]})),archives:[],locks:Array.from({length:7},()=>({locked:false,lineup:[]}))});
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
/** Antwort auf die Dialoge der bestehenden Seite ohne Bedienung (derselbe Haken, den die Shell nutzt). */
const autoAnswer=(page,value)=>page.evaluate(value=>{window.__asked=[];window.CWLShellDialogs={ask:async o=>{window.__asked.push({title:o.title,message:o.message,buttons:(o.buttons||[]).map(b=>b.text)});return{value,input:o.inputValue??""}}}},value);
const pickFile=async(page,name,buf)=>{const fc=page.waitForEvent("filechooser");await page.locator(key("m-import")).click();await (await fc).setFiles({name,mimeType:"text/csv",buffer:Buffer.from(buf)})};
const seed=(page,specs)=>page.evaluate(specs=>{
 state.members=specs.map(s=>({...freshMember(s.name),...s}));state.archivedMembers=[];state.config.memberSort="manual";
 state.locks=Array.from({length:7},()=>({locked:false,lineup:[]}));
 if(window.__lock){state.locks[0]={locked:true,lineup:window.__lock,snapshots:{}}}
 renderAll()},specs);
const snap=page=>page.evaluate(()=>({members:state.members.map(({id,...m})=>m),archived:state.archivedMembers.map(({id,...m})=>m),sort:state.config.memberSort}));
const names=page=>page.locator(S+".pl-member .pl-row-title").allTextContents();


const evt=(id,name,field=[false,true],actor="u9")=>({id,clan_id:"c1",actor_id:actor,event_type:"profile_updated",revision:id,created_at:"2026-12-03T19:0"+id+":00Z",details:{spieleraenderungen:[{name,felder:{fixed:field}}]}});
const worldN=(role="owner")=>{const w=world(role,null);w.db.cwl_change_events=[evt(1,"Alma")];return w};
const reload=async page=>{await page.evaluate(()=>window.CWLCloud.account.commands.refresh());await idle(page)};
const legacyCount=page=>page.evaluate(()=>{const c=document.getElementById("cwlNotificationCount");return c.hidden?0:Number(c.textContent)});
const shellCount=async page=>{const n=page.locator(key("notify-count"));return await n.count()?Number(await n.textContent()):0};
const legacyList=page=>page.evaluate(()=>[...document.querySelectorAll("#cwlNotificationList article")].map(a=>({who:a.querySelector("strong").textContent,label:a.querySelector(".cwl-notification-action-label")?.textContent||"",lines:[...a.querySelectorAll("li")].map(l=>l.textContent),unread:a.dataset.unread})));
const shellList=page=>page.locator('dialog.pl-dialog '+bare("notify-list")+" > li").evaluateAll(ls=>ls.map(a=>({who:a.querySelector(".pl-notify-head b").textContent,label:a.querySelector(".pl-notify-action")?.textContent||"",lines:[...a.querySelectorAll(":scope > ul > li")].map(l=>l.textContent),unread:a.dataset.unread})));
const D='dialog.pl-dialog ';

test("Glocke und Dialog: gleiche Eintraege, Zaehler, Filter und Lesemarken wie der bestehende Dialog",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port,page=await openCloud(browser,port,worldN("owner"));
  await page.waitForFunction(()=>!document.getElementById("cwlNotificationButton").hidden,null,{timeout:20000});
  await mountShell(page);await go(page,"#/plan",bare("day:1")).catch(()=>{});await idle(page);
  assert.equal(await page.locator(key("hdr-notify")).count(),1,"Glocke wie die Altseite");
  assert.equal(await shellCount(page),0,"erster Stand ist die Lese-Basis: nichts ungelesen");assert.equal(await legacyCount(page),0);
  // zwei neue Aenderungen anderer Mitglieder
  await page.evaluate(()=>{window.__FAKE.db.cwl_change_events.push({id:2,clan_id:"c1",actor_id:"u9",event_type:"profile_updated",revision:2,created_at:"2026-12-03T19:02:00Z",details:{spieleraenderungen:[{name:"Bruno <b>",felder:{fixed:[true,false]}}]}},{id:3,clan_id:"c1",actor_id:"u9",event_type:"profile_updated",revision:3,created_at:"2026-12-03T19:03:00Z",details:{plan_geaendert:true}})});
  await reload(page);await page.waitForFunction(()=>Number(document.getElementById("cwlNotificationCount").textContent)===2);await idle(page);
  assert.equal(await legacyCount(page),2);assert.equal(await shellCount(page),2,"Zaehler wie die Altseite");
  assert.match(await page.locator(key("hdr-notify")).getAttribute("aria-label"),/Benachrichtigungen · 2 ungelesen/);
  // Dialog: Eintraege wie die Altseite
  await page.evaluate(()=>document.getElementById("cwlNotificationButton").click());const legacy=await legacyList(page);
  const legacyNote=await page.evaluate(()=>document.getElementById("cwlNotificationNote").textContent);await page.evaluate(()=>document.getElementById("cwlNotificationClose").click());
  await page.locator(key("hdr-notify")).click();await page.waitForSelector(D+bare("notify-list"));
  const got=await shellList(page);assert.equal(got.length,3);assert.deepEqual(got,legacy);
  assert.equal(norm(await page.locator(D+bare("notify-note")).textContent()),norm(legacyNote));
  assert.match(JSON.stringify(got),/Bruno <b>/,"Text bleibt Text (kein HTML)");assert.equal(await page.locator(D+"b b").count(),0);
  assert.deepEqual(got.map(e=>e.who),["Chef","Chef","Chef"]);assert.deepEqual(got.map(e=>e.unread),["true","true","false"]);
  // Filter Handlungsbedarf: nichts offen
  await page.locator(D+bare("notify-filter:action")).click();await idle(page);
  const emptyShell=norm(await page.locator(D+bare("notify-empty")).textContent());
  assert.equal(emptyShell,"Kein offener Freigabebedarf in den geladenen Meldungen.");assert.equal(await page.evaluate(()=>document.getElementById("cwlNotificationAction").getAttribute("aria-pressed")),"true","Filter wirkt auch im Modell der Altseite");
  assert.equal(await page.locator(D+bare("notify-mark-all")).isDisabled(),true);
  await page.locator(D+bare("notify-filter:all")).click();await idle(page);
  // einzeln als gelesen markieren, dann alle sichtbaren
  await page.locator(D+bare("notify-read:event:3")).click();await idle(page);
  assert.equal(await legacyCount(page),1);assert.equal(await shellCount(page),1);assert.equal(await page.locator(D+bare("notify-read:event:3")).count(),0,"Knopf verschwindet");
  await page.locator(D+bare("notify-mark-all")).click();await idle(page);
  assert.equal(await legacyCount(page),0);assert.equal(await shellCount(page),0);assert.equal(await page.locator(D+bare("notify-mark-all")).isDisabled(),true);
  // Lesemarken: nur IDs, keine Namen oder Texte
  const stored=await page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith("cwl_notification_read_v1:")).map(([k,v])=>v).join("|"));
  assert.ok(stored.includes("event:3"));assert.doesNotMatch(stored,/Alma|Bruno|Chef/);
  // Aenderungslog oeffnen: Dialog zu, Konto mit Verlauf
  await page.locator(D+bare("notify-audit")).click();await page.waitForSelector("#app-shell-root .pl-audit-section",{timeout:15000});
  assert.equal(await page.locator("dialog.pl-dialog[open]").count(),0);assert.equal(await page.evaluate(()=>location.hash),"#/clan-konto");
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Rollen, Clanwechsel und Gast: Beobachter sieht nur erlaubte Eintraege, Wechsel leert alles, ohne Cloud keine Glocke",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port;
  // Beobachter: Vorschlaege anderer Vize sind nie sichtbar, Freigabe schon
  const w=worldN("viewer");w.db.cwl_plan_review_state=[{clan_id:"c1",cycle_id:"cy",season:"2026-12",locked:true,locked_by:"u9",locked_at:"2026-12-03T19:05:00Z"}];
  w.db.cwl_plan_suggestions=[{id:"s1",clan_id:"c1",cycle_id:"cy",author_id:"u8",status:"pending",submitted_at:"2026-12-03T19:06:00Z"}];
  const v=await openCloud(browser,port,w);await v.waitForFunction(()=>!document.getElementById("cwlNotificationButton").hidden,null,{timeout:20000});await mountShell(v);await idle(v);
  assert.equal(await v.locator(key("hdr-notify")).count(),1);
  await v.locator(key("hdr-notify")).click();await v.waitForSelector(D+bare("notify-list"));
  const texts=(await shellList(v)).map(e=>e.lines.join("|"));assert.ok(texts.some(t=>/Plan freigegeben/.test(t)));assert.ok(!texts.some(t=>/Planungsvorschlag/.test(t)),"Beobachter sieht keine Vorschlaege");
  await v.keyboard.press("Escape");
  // Eigentuemer mit Vorschlag: Handlungsbedarf
  const wo=worldN("owner");wo.db.cwl_plan_review_state=[{clan_id:"c1",cycle_id:"cy",season:"2026-12",locked:true,locked_by:"u1",locked_at:"2026-12-03T19:05:00Z"}];
  wo.db.cwl_plan_suggestions=[{id:"s1",clan_id:"c1",cycle_id:"cy",author_id:"u9",status:"pending",submitted_at:"2026-12-03T19:06:00Z"}];
  wo.db.cwl_clans.push({id:"c2",name:"Zweitclan",clash_tag:null,owner_user_id:"u1"});wo.db.cwl_clan_memberships.push({clan_id:"c2",user_id:"u1",role:"owner",display_name:"Olli",joined_at:"2026-01-02T00:00:00Z"});
  wo.db.cwl_cloud_profiles.push({clan_id:"c2",revision:1,profile_json:{...profile(),name:"Zweitclan"}});
  const o=await openCloud(browser,port,wo);await o.waitForFunction(()=>!document.getElementById("cwlNotificationButton").hidden,null,{timeout:20000});await mountShell(o);await idle(o);
  await o.locator(key("hdr-notify")).click();await o.waitForSelector(D+bare("notify-list"));
  await o.locator(D+bare("notify-filter:action")).click();await idle(o);
  const action=await shellList(o);assert.equal(action.length,1);assert.equal(action[0].label,"Freigabe prüfen");assert.match(action[0].lines[0],/Planungsvorschlag eingereicht/);
  assert.equal(action[0].unread,"false","erster Stand zaehlt nicht als ungelesen");
  // Clanwechsel: Dialog schliesst, nichts vom alten Clan bleibt
  await o.evaluate(()=>window.CWLCloud.account.commands.selectClan("c2"));
  await o.waitForFunction(()=>document.querySelectorAll("dialog.pl-dialog[open]").length===0,null,{timeout:15000});
  assert.doesNotMatch(await o.evaluate(()=>document.getElementById("cwlNotificationList").textContent),/Alma|Planungsvorschlag/,"Altseite zeigt nichts vom alten Clan");
  await o.locator(key("hdr-notify")).click();await o.waitForSelector(D+bare("notify-empty"));
  assert.equal(norm(await o.locator(D+bare("notify-empty")).textContent()),"Keine relevanten Meldungen im geladenen Zeitraum.","neuer Clan: eigener (leerer) Stand");
  // lokal / Gast: keine Glocke
  const g=await openLocal(browser,port);await mountShell(g);await idle(g);
  assert.equal(await g.locator(key("hdr-notify")).count(),0);
  for(const p of [v,o,g])assert.deepEqual(p.errors,[]);
 }finally{await browser.close();s.close()}
});

test("Bilder: Benachrichtigungen im Rahmen der Shell",{timeout:420000,skip:!process.env.CWL_SHOT},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const dir=process.env.CWL_SHOT;fs.mkdirSync(dir,{recursive:true});
  const shoot=async(page,name)=>{for(const [w,h] of [[390,844],[1440,900],[2560,1200]])for(const th of ["dark","light"]){await page.setViewportSize({width:w,height:h});await page.evaluate(t=>{document.documentElement.dataset.theme=t},th);await page.waitForTimeout(150);await page.screenshot({path:path.join(dir,`${name}-${w}-${th}.png`),type:"png"})}};
  const wo=worldN("owner");wo.db.cwl_plan_review_state=[{clan_id:"c1",cycle_id:"cy",season:"2026-12",locked:true,locked_by:"u1",locked_at:"2026-12-03T19:05:00Z"}];
  wo.db.cwl_plan_suggestions=[{id:"s1",clan_id:"c1",cycle_id:"cy",author_id:"u9",status:"pending",submitted_at:"2026-12-03T19:06:00Z"}];
  const page=await openCloud(browser,s.address().port,wo);await page.waitForFunction(()=>!document.getElementById("cwlNotificationButton").hidden,null,{timeout:20000});await mountShell(page);await idle(page);
  await page.evaluate(()=>{window.__FAKE.db.cwl_change_events.push({id:2,clan_id:"c1",actor_id:"u9",event_type:"profile_updated",revision:2,created_at:"2026-12-03T19:02:00Z",details:{spieleraenderungen:[{name:"Bruno",felder:{fixed:[true,false]}}]}},{id:3,clan_id:"c1",actor_id:"u9",event_type:"profile_updated",revision:3,created_at:"2026-12-03T19:03:00Z",details:{plan_geaendert:true}})});
  await reload(page);await page.waitForFunction(()=>Number(document.getElementById("cwlNotificationCount").textContent)>=2);await idle(page);
  await shoot(page,"glocke-kopfzeile");
  await page.locator(key("hdr-notify")).click();await page.waitForSelector(D+bare("notify-list"));await shoot(page,"benachrichtigungen-dialog");
 }finally{await browser.close();s.close()}
});
