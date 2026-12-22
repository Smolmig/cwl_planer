"use strict";
// Hilfe in der Shell: die Texte der bestehenden Hilfeseite (#view-help) stehen wortgleich in den nativen Hilfethemen.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const http=require("node:http");
const {chromium}=require("playwright");
const {JSDOM}=require("jsdom");
const fake=require("./helpers/fake-supabase.cjs");
const {extract,render,renameTabRefs}=require("../scripts/shell/extract-help.cjs");
const root=path.join(__dirname,"..");
const words=t=>String(t||"").match(/[\p{L}\p{N}]+/gu)||[];
const segText=segs=>segs.map(x=>typeof x==="string"?x:x.b).join("");
const topicWords=t=>t.blocks.flatMap(b=>[...(b.n?words(b.n):[]),...words(segText(b.p??b.li))]);
const legacyDoc=()=>new JSDOM(fs.readFileSync(path.join(root,"cloud-app.html"),"utf8")).window.document;
const sortedEq=(a,b,msg)=>{const x=[...a].sort(),y=[...b].sort();assert.equal(x.length,y.length,msg+" (Wortzahl "+x.length+" vs "+y.length+")");assert.deepEqual(x,y,msg)};

test("Hilfetexte: die erzeugte Datei entspricht der bestehenden Hilfeseite (kein Abdriften)",async()=>{
 assert.equal(fs.readFileSync(path.join(root,"planner-ui","help-legacy.mjs"),"utf8"),render(extract()),"help-legacy.mjs ist veraltet: node scripts/shell/extract-help.cjs");
});

test("Hilfetexte: kein Wort der bestehenden Hilfe geht verloren oder kommt dazu (alle Themen zusammen = #view-help)",async()=>{
 const {LEGACY_HELP}=await import("../planner-ui/help-legacy.mjs");
 const doc=legacyDoc(),view=doc.getElementById("view-help");
 view.innerHTML=view.innerHTML.replace(/<\/(?:b|strong|div|p|h4|span|button)>/g,m=>m+" ").split("\\n").join(" "); // Woerter nicht an Tag-Grenzen verkleben; ein verirrtes "\n" im Altmarkup (sichtbarer Fehler der Altseite) wird nicht uebernommen
 for(const sel of [".section-title","#helpInstallOpen"])view.querySelectorAll(sel).forEach(e=>e.remove()); // Seitenrahmen der Altseite (Titel, Zurueck, Installationsknopf)
 const legacy=words(renameTabRefs(view.textContent.replace(/\s+/g," ")));
 // headings of the old page that are not the title of a topic (they are the section names of the shell)
 const titles=new Set(LEGACY_HELP.filter(t=>!t.titleSynthetic).map(t=>words(t.title).join(" ")));
 const h4=[...view.querySelectorAll("h4")].map(e=>words(e.textContent).join(" ")).filter(x=>!titles.has(x));
 const native=[...LEGACY_HELP.flatMap(t=>[...(t.titleSynthetic?[]:words(t.title)),...topicWords(t)]),...h4.flatMap(x=>x.split(" "))];
 // a bold title at the start of a paragraph is the topic title (it is not repeated in the body)
 sortedEq(native,legacy,"Woerter");
 assert.ok(LEGACY_HELP.length>=50);
 assert.ok(LEGACY_HELP.filter(t=>t.cloud).length>=15,"Cloud-Themen gekennzeichnet");
 assert.ok(LEGACY_HELP.some(t=>t.blocks.some(b=>b.lang==="en")),"englische Absaetze behalten ihre Sprache");
 const ids=LEGACY_HELP.map(t=>t.id);assert.equal(new Set(ids).size,ids.length);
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
const world=(session=true)=>({session:session?{user:{id:"u1",email:"u1@example.invalid"}}:null,users:[{id:"u1",email:"u1@example.invalid",password:"geheim123"}],
 db:{cwl_clans:[{id:"c1",name:"Testclan",clash_tag:"#2PQ",owner_user_id:"u1"}],cwl_clan_memberships:session?[{clan_id:"c1",user_id:"u1",role:"owner",display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"}]:[],
  cwl_cloud_profiles:[],cwl_change_events:[],cwl_plan_review_state:[],cwl_plan_suggestions:[],cwl_clan_presence:[],cwl_clan_invites:[],cwl_access_blocks:[],cwl_group_archives:[],cwl_own_lineup_archives:[]}});
async function open(browser,port,w){
 const ctx=await browser.newContext({viewport:{width:390,height:844}});const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
 await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());await fake.install(page,w);
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.CWLLegacy?.getProfile?.()&&window.CWLCloud,null,{timeout:30000});
 if(w.session)await page.waitForFunction(()=>window.CWLCloud.active===true,null,{timeout:30000});else await page.waitForTimeout(800);
 await page.addStyleTag({content:css});
 await page.evaluate(async()=>{const m=await import("./shell-app.mjs?v="+(window.CWLLegacy?.version||"1.74.0")),{createLegacySource}=await import("./shell-legacy-source.mjs?v="+(window.CWLLegacy?.version||"1.74.0"));
  const r=document.createElement("div");r.id="app-shell-root";document.body.append(r);window.__planner=await m.mountPlanner(r,{source:createLegacySource(window),expose:true})});
 await page.evaluate(()=>{location.hash="#/hilfe"});await page.waitForSelector('#app-shell-root [data-key^="topic:"]',{timeout:15000});await page.evaluate(()=>window.__planner.whenIdle());
 return page;
}
const shown=page=>page.evaluate(()=>[...document.querySelectorAll('#app-shell-root [data-key^="topic:alt:"]')].map(e=>e.dataset.key.slice(6)));

test("Hilfe nativ: Cloud-Themen nur mit Cloud-Clan wie die bestehende Seite, jedes Thema zeigt genau seinen Text",{timeout:300000},async()=>{
 const {LEGACY_HELP}=await import("../planner-ui/help-legacy.mjs");
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  for(const mode of ["gast","cloud"]){
   const page=await open(browser,s.address().port,world(mode==="cloud"));
   const legacyCloudHidden=await page.evaluate(()=>document.getElementById("cloudHelpSection").hidden);
   assert.equal(legacyCloudHidden,mode==="gast",mode+": Cloud-Hilfe der bestehenden Seite");
   // sections are folded: open all, then count
   await page.evaluate(()=>document.querySelectorAll("#app-shell-root details.pl-help-sec").forEach(d=>{d.open=true}));
   const expect=LEGACY_HELP.filter(t=>mode==="cloud"||!t.cloud).map(t=>"alt:"+t.id);
   assert.deepEqual(await shown(page),expect,mode+": angezeigte Themen");
   for(const id of expect){
    await page.evaluate(id=>window.__planner.store.set(s=>({help:{...s.help,topic:id,query:""}})),id);await page.evaluate(()=>window.__planner.whenIdle());
    const body=await page.evaluate(()=>[document.querySelector('#app-shell-root [data-key="help-content"] h2').textContent,document.querySelector('#app-shell-root [data-key="help-legacy-body"]').textContent]);
    const t=LEGACY_HELP.find(x=>"alt:"+x.id===id);
    assert.equal(body[0],t.title,id+" Titel");assert.deepEqual(words(body[1]),t.blocks.flatMap(b=>words(segText(b.p??b.li))),id+" Text");
   }
   if(mode==="cloud"){ // bold runs are <strong>, English paragraphs keep lang
    await page.evaluate(()=>window.__planner.store.set(s=>({help:{...s.help,topic:"alt:h16",query:""}})));await page.evaluate(()=>window.__planner.whenIdle());
    assert.ok(await page.locator('#app-shell-root [data-key="help-legacy-body"] p[lang="en"]').count()>=2);assert.ok(await page.locator('#app-shell-root [data-key="help-legacy-body"] strong').count()>=2);
    // search finds old topics and nothing for gibberish; search opens the folded sections
    await page.evaluate(()=>window.__planner.store.set(s=>({help:{...s.help,topic:null,query:"Goldpass"}})));await page.evaluate(()=>window.__planner.whenIdle());
    assert.ok((await shown(page)).length>=3,"Suche findet Goldpass-Themen");
    // a word that only stands inside a text (not in a title) finds exactly the topics holding it
    const needle="Gruppenlinks",holders=LEGACY_HELP.filter(t=>t.blocks.some(b=>segText(b.p??b.li).includes(needle))&&!t.title.includes(needle)).map(t=>"alt:"+t.id);assert.ok(holders.length>=1);
    await page.evaluate(q=>window.__planner.store.set(s=>({help:{...s.help,topic:null,query:q}})),needle);await page.evaluate(()=>window.__planner.whenIdle());
    assert.deepEqual(await shown(page),holders,"Suche im Text");
    await page.evaluate(()=>window.__planner.store.set(s=>({help:{...s.help,topic:null,query:"qqqxyzqq"}})));await page.evaluate(()=>window.__planner.whenIdle());
    assert.equal((await shown(page)).length,0);assert.ok(await page.locator('#app-shell-root :text("Keine Treffer")').count()>0);
   }
   assert.equal(await page.locator("#app-shell-root .pl-legacy-host").count(),0,"keine eingebettete Altseite");
   assert.equal(await page.evaluate(()=>document.querySelectorAll('#app-shell-root [id^="cloud"],#app-shell-root #view-help').length),0);
   assert.deepEqual(page.errors,[]);await page.context().close();
  }
 }finally{await browser.close();s.close()}
});
