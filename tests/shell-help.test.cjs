"use strict";
// Hilfe in der neuen Oberfläche: ein Hilfeinhalt für beide Oberflächen (cloud-help-content.mjs), hier mit den Wegen und Namen der Shell.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const http=require("node:http");
const {chromium}=require("playwright");
const fake=require("./helpers/fake-supabase.cjs");
const root=path.join(__dirname,"..");
const load=f=>import("../"+f);
const words=t=>String(t||"").match(/[\p{L}\p{N}]+/gu)||[];
const textsOf=(t,m)=>[t.summary,...t.blocks.flatMap(m.blockTexts)];

test("Hilfeinhalt: alle gemeinsamen Themen und Fragen sind da, Verweise, Bereiche und Ansichten stimmen",async()=>{
 const m=await load("planner-ui/help-content.mjs"),app=await load("cloud-help-content.mjs"),{parseHash}=await load("planner-ui/nav-config.mjs");
 const ids=m.TOPICS.map(t=>t.id);
 assert.equal(new Set(ids).size,ids.length);
 assert.deepEqual(app.TOPICS.map(t=>t.id).filter(id=>!ids.includes(id)),[],"gemeinsames Thema fehlt in der neuen Oberfläche");
 assert.equal(m.FAQ.length,app.FAQ.length);
 for(const t of m.TOPICS){
  assert.ok(m.CATEGORIES.some(c=>c.id===t.cat),t.id);assert.ok(t.title&&t.summary&&t.blocks.length&&t.blocks.every(b=>b&&m.blockTexts(b).length),t.id+": leerer Block");
  for(const r of t.related||[])assert.ok(ids.includes(r),t.id+" → "+r);
  assert.equal(parseHash("#/hilfe/"+t.id).sub,t.id,"eigene Adresse");
 }
 for(const f of m.FAQ)assert.ok(ids.includes(f.topic),f.q);
 for(const c of m.CATEGORIES)assert.ok(!ids.includes("bereich-"+c.id));assert.ok(!ids.includes("fragen"));
 for(const [route,sub] of [["plan"],["plan","saison"],["kader"],["einsaetze"],["statistik"],["statistik","form"],["statistik","spieler"],["statistik","vergleich"],["statistik","verlauf"],["statistik","ranked"],["clan-tools","verwaltung"],["clan-tools","goldpass"],["clan-tools","backup"],["clan-konto"],["einstellungen"],["einstellungen","regeln"],["einstellungen","profile"],["einstellungen","backup"],["archiv"],["install"],["updates"]])
  assert.ok(m.topicsForContext(route,sub).length>0,"Hilfe zur Ansicht "+route+"/"+sub);
 assert.equal(m.topicsForContext("statistik","form")[0].id,"form");
 assert.deepEqual(m.searchHelp(""),{topics:[],faq:[]});
 assert.ok(m.searchHelp("DREIERQUOTE").topics.some(t=>t.id==="stat-values"));
 assert.ok(m.searchHelp("Leistungsanzeige").topics.some(t=>t.id==="read-plan"),"nur hier vorhandener Text ist auffindbar");
 assert.match(m.matchSnippet(m.topicById("read-plan"),"Leistungsanzeige"),/Leistungsanzeige/);
 assert.ok(!m.topicsFor({}).some(t=>t.id==="report")&&m.topicsFor({bugReport:()=>"x"}).some(t=>t.id==="report"),"Fehler melden nur mit Sendeweg");
});

test("Hilfeinhalt: jede [[Beschriftung]] gibt es in der neuen Oberfläche, keine alten Wege oder Entwicklerbegriffe",async()=>{
 const m=await load("planner-ui/help-content.mjs");
 const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):e.name.endsWith(".mjs")&&e.name!=="help-content.mjs"?[path.join(d,e.name)]:[]);
 // Shell-Quellen plus die gemeinsamen Module, deren Anzeigemodelle die Shell unverändert darstellt.
 const shared=["cwl-live.mjs","cwl-stats-workspace.mjs","cwl-stats-analysis.mjs","cwl-ranked-view.mjs","cwl-current-war.mjs","cwl-strategic-pilot-model.mjs","cwl-strategic-pilot-controller.mjs","cloud-portable-backup-ui.mjs"].map(f=>path.join(root,f));
 // Beschriftungen, die die Shell als Text aus Modellen in cloud-app.html übernimmt.
 const fromModel=["Planung zurücksetzen","Neue CWL starten","Nur Leistung","Bevorzugt berücksichtigen","Seltener berücksichtigen"],app=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8");
 const src=[...walk(path.join(root,"planner-ui")),...shared].map(f=>fs.readFileSync(f,"utf8")).join("\n");
 const texts=[...m.TOPICS.flatMap(t=>textsOf(t,m)),...m.FAQ.map(f=>f.a),...m.GUEST_EXTRAS.items],labels=new Set(texts.flatMap(t=>[...t.matchAll(/\[\[(.+?)\]\]/g)].map(x=>x[1])));
 assert.ok(labels.size>60);for(const l of fromModel)assert.ok(app.includes(l),l);
 assert.deepEqual([...labels].filter(l=>!src.includes(l)&&!fromModel.includes(l)),[],"Beschriftung fehlt in der neuen Oberfläche");
 const all=JSON.stringify([m.TOPICS.map(t=>[t.title,t.summary,t.blocks]),m.FAQ]);
 assert.doesNotMatch(all,/\b(Collector|Shell|RPC|RLS|Snapshot|UUID|Solver|Owner)\b/);
 assert.doesNotMatch(all,/\[\[(Mitglieder|Mitglieder aktualisieren|Neu berechnen|Saison ansehen|Vergleiche|Goldpass-Verlosung)\]\]|3★-Quote|Dreierquote/,"Name der bestehenden Oberfläche");
});

function serve(){
 return http.createServer((req,res)=>{
  const name=new URL(req.url||"/","http://x").pathname.slice(1)||"cloud-app.html";
  if(/^[a-zA-Z0-9_-]+\.(html|js|mjs|css|json)$/.test(name)&&fs.existsSync(path.join(root,name))){
   res.writeHead(200,{"content-type":name.endsWith(".html")?"text/html":name.endsWith(".css")?"text/css":name.endsWith(".json")?"application/json":"text/javascript"});res.end(fs.readFileSync(path.join(root,name)));return}
  res.writeHead(404);res.end("");
 });
}
const css=["shell-tokens.css","shell-components.css"].map(f=>fs.readFileSync(path.join(root,f),"utf8")).join("\n");
const world=(role="owner")=>({session:role?{user:{id:"u1",email:"u1@example.invalid"}}:null,users:[{id:"u1",email:"u1@example.invalid",password:"geheim123"}],
 db:{cwl_clans:[{id:"c1",name:"Testclan",clash_tag:"#2PQ",owner_user_id:role==="owner"?"u1":"u2"}],cwl_clan_memberships:role?[{clan_id:"c1",user_id:"u1",role,display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"}]:[],
  cwl_cloud_profiles:[],cwl_change_events:[],cwl_plan_review_state:[],cwl_plan_suggestions:[],cwl_clan_presence:[],cwl_clan_invites:[],cwl_access_blocks:[],cwl_group_archives:[],cwl_own_lineup_archives:[]}});
async function open(browser,port,w,viewport={width:390,height:844}){
 const ctx=await browser.newContext({viewport}),page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
 await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());await fake.install(page,w);
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.CWLLegacy?.getProfile?.()&&window.CWLCloud,null,{timeout:30000});
 if(w.session)await page.waitForFunction(()=>window.CWLCloud.active===true,null,{timeout:30000});else await page.waitForTimeout(800);
 await page.addStyleTag({content:css});
 await page.evaluate(async()=>{const v="?v="+(window.CWLLegacy?.version||"1.76.0"),m=await import("./shell-app.mjs"+v),{createLegacySource}=await import("./shell-legacy-source.mjs"+v);
  const r=document.createElement("div");r.id="app-shell-root";document.body.append(r);window.__planner=await m.mountPlanner(r,{source:createLegacySource(window),expose:true})});
 await go(page,"");return page;
}
async function go(page,sub,route="hilfe"){
 await page.evaluate(h=>{location.hash=h},"#/"+route+(sub?"/"+sub:""));
 await page.waitForFunction(([r,s])=>{const st=window.__planner.store.get();return st.route===r&&(st.sub||"")===s},[route,sub||""]);await page.evaluate(()=>window.__planner.whenIdle());
}
const R="#app-shell-root ";
const keys=(page,prefix)=>page.evaluate(([r,p])=>[...document.querySelectorAll(r+`[data-key^="${p}"]`)].map(e=>e.dataset.key.slice(p.length)),[R,prefix]);

test("Hilfe nativ: Startseite, Bereiche, alle Themen vollständig, Suche und Zurück für Gast und Clanführer",{timeout:300000},async()=>{
 const m=await load("planner-ui/help-content.mjs");
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  for(const role of [null,"owner"]){
   const page=await open(browser,s.address().port,world(role));
   assert.deepEqual(await keys(page,"help-cat:"),m.CATEGORIES.map(c=>c.id));
   assert.equal(await page.locator(R+'[data-key="help-guest"]').count(),role?0:1,"Hinweis, was die Anmeldung bringt, nur für Gäste");
   for(const c of m.CATEGORIES){await go(page,"bereich-"+c.id);assert.deepEqual(await keys(page,"topic:"),m.TOPICS.filter(t=>t.cat===c.id).map(t=>t.id),c.id)}
   await go(page,"fragen");assert.deepEqual(await keys(page,"help-faq:"),m.FAQ.map(f=>f.q));
   for(const t of m.TOPICS){
    await go(page,t.id);
    const got=await page.evaluate(r=>[document.querySelector(r+".pl-help-article h2").textContent,document.querySelector(r+".pl-help-body").textContent,document.documentElement.scrollWidth-innerWidth],R);
    assert.ok(got[0].startsWith(t.title),t.id);
    const flat=x=>words(x).join("");assert.equal(flat(got[1]),flat(textsOf(t,m).map(m.plain).join(" ")),t.id+": Text unvollständig");
    assert.doesNotMatch(got[1],/\[\[|undefined|\[object/,t.id);assert.ok(got[2]<=0,t.id+": seitliches Scrollen");
   }
   // "Direkt dorthin" führt an den richtigen Ort und fehlt, wo die Person die Funktion nicht hat.
   for(const [id,hash] of role?[["goldpass-cwl","#/clan-tools/goldpass"],["management","#/clan-tools/verwaltung"],["archive","#/archiv"]]:[["backup-local","#/einstellungen/backup"]]){
    await go(page,id);await page.locator(R+'[data-key="help-go"]').click();await page.waitForFunction(h=>location.hash===h,hash);
   }
   await go(page,role?"profiles":"management");assert.equal(await page.locator(R+'[data-key="help-go"]').count(),0);
   assert.deepEqual(page.errors,[]);await page.context().close();
  }
  const page=await open(browser,s.address().port,world("viewer"));
  // Suche: Treffer mit Textstelle; Thema öffnen und zurück behält die Suche, auch mit dem Zurück des Browsers.
  await page.locator(R+'[data-key="help-q"]').fill("Formrang");await page.evaluate(()=>window.__planner.whenIdle());
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset.key),"help-q","Fokus bleibt im Suchfeld");
  assert.ok((await keys(page,"topic:")).includes("form-rank"));
  await page.locator(R+'[data-key="topic:form-rank"]').click();await page.waitForFunction(()=>location.hash==="#/hilfe/form-rank");await page.evaluate(()=>window.__planner.whenIdle());
  await page.goBack();await page.waitForFunction(()=>location.hash==="#/hilfe");await page.evaluate(()=>window.__planner.whenIdle());
  assert.equal(await page.locator(R+'[data-key="help-q"]').inputValue(),"Formrang");
  await page.locator(R+'[data-key="topic:form-rank"]').click();await page.waitForSelector(R+'[data-key="help-back"]');
  // Zurück-Leiste bleibt beim Scrollen sichtbar.
  await page.setViewportSize({width:390,height:420});await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));await page.waitForTimeout(100);
  const box=await page.locator(R+'[data-key="help-back"]').boundingBox();assert.ok(box.y>=0&&box.y<120,"Zurück immer erreichbar: "+JSON.stringify(box));
  await page.locator(R+'[data-key="help-back"]').click();await page.waitForSelector(R+'[data-key="topic:form-rank"]');
  await page.locator(R+'[data-key="help-q"]').fill("qqqxyzqq");await page.waitForFunction(r=>/Keine Treffer/.test(document.querySelector(r+".pl-helplayout").textContent),R);
  // Aufgeklappte Frage bleibt bei einer Aktualisierung im Hintergrund offen.
  await go(page,"fragen");const f=page.locator(R+".pl-help-fold").nth(1);await f.locator("summary").click();await page.waitForTimeout(50);
  await page.evaluate(()=>window.CWLLegacy.notify());await page.evaluate(()=>window.__planner.store.set({}));await page.evaluate(()=>window.__planner.whenIdle());
  assert.equal(await page.locator(R+".pl-help-fold").nth(1).evaluate(e=>e.open),true);
  // Öffentliches Fehlerformular wie in der bestehenden App, vorausgefüllt und ohne Clan- oder Spielernamen.
  await go(page,"");const href=await page.locator(R+'[data-key="help-report"]').getAttribute("href");
  assert.match(href,/^https:\/\/github\.com\/Smolmig\/cwl_planer\/issues\/new\?/i);assert.doesNotMatch(decodeURIComponent(href),/Testclan|u1@|Olli/);
  // Fragezeichen einer Ansicht: passendes Thema offen, weitere führen in die Hilfe.
  await go(page,"form","statistik");await page.locator(R+'[data-key="ctx-help"]').click();await page.waitForSelector("dialog[open] .pl-help-body");
  assert.match(await page.locator("dialog[open]").textContent(),/Was ist der Formwert\?/);
  await page.locator('dialog[open] [data-key^="ctx-topic:"]').first().click();await page.waitForFunction(()=>/^#\/hilfe\/[a-z-]+$/.test(location.hash));
  assert.equal(await page.locator("dialog[open]").count(),0);
  assert.equal(await page.locator(R+"#view-help").count(),0,"keine eingebettete Altseite");
  assert.deepEqual(page.errors,[]);await page.context().close();
  // Breite Bildschirme: Bereiche links, Tippen im Suchfeld auf einer Unterseite zeigt sofort Treffer.
  const wide=await open(browser,s.address().port,world("owner"),{width:1440,height:900});await go(wide,"form");
  assert.equal(await wide.locator(R+'.pl-help-nav [aria-current="page"]').textContent(),"Statistik und Form");
  await wide.locator(R+'[data-key="help-q"]').pressSequentially("backup");await wide.evaluate(()=>window.__planner.whenIdle());
  assert.equal(await wide.locator(R+'[data-key="help-q"]').inputValue(),"backup");assert.ok((await keys(wide,"topic:")).includes("backup-cloud"));
  await wide.goBack();await wide.waitForFunction(()=>location.hash==="#/hilfe/form"&&window.__planner.store.get().sub==="form");
  assert.deepEqual(wide.errors,[]);await wide.context().close();
 }finally{await browser.close();s.close()}
});
