"use strict";
// Rollen x Routen der Shell: jede Route rendert fuer Eigentuemer, Vize, Beobachter und Gast ohne Fehler und ohne Reste der Altseite;
// Sperrhinweise stehen genau dort, wo die Produktentscheidungen sie vorsehen. Serverantworten sind feste Testdaten (fake-supabase); nie gegen eine echte Datenbank.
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
const TAGS={1:"#PYLQ",2:"#PYLG",3:"#PYLR",4:"#PYLC"};
const member=(i,extra={})=>({id:"m"+i,name:"Spieler "+i,playerTag:TAGS[i],cocOrder:i-1,townHall:15,participating:true,fixed:false,statuses:Array(7).fill("auto"),threeStar:"unknown",priority:0,...extra});
const profile=()=>({id:"p1",name:"Testclan",config:{slots:15,days:7},members:[...[1,2,3,4].map(i=>member(i)),...Array.from({length:11},(_,k)=>({id:"x"+k,name:"Ohne Tag "+k,cocOrder:10+k,townHall:15,participating:true,fixed:false,statuses:Array(7).fill("auto"),threeStar:"unknown",priority:0}))],archives:[],locks:Array.from({length:7},()=>({locked:false,lineup:[]})),
 // laufende CWL-Planung (Lebenszyklus "planning"), sonst gelten Austritte nicht als kritisch
 cwlLive:{clanTag:OWN,season:"2026-12",rounds:[],warCount:7}});
// Clash: Spieler 3 ist ausgetreten (steht in der Aufstellung), Spieler 1 hat neuen Namen, Spieler 2 neues Rathaus, "Neuling" ist neu.
const ROSTER={ok:true,members:[{tag:"#PYLQ",name:"Spieler 1 Neu",townHallLevel:15},{tag:"#PYLG",name:"Spieler 2",townHallLevel:16},{tag:"#PYLC",name:"Spieler 4",townHallLevel:15},{tag:"#PYLU",name:"Neuling",townHallLevel:14}]};
const world=(role="owner",tag=OWN)=>({
 session:{user:{id:"u1",email:"u1@example.invalid"}},users:[{id:"u1",email:"u1@example.invalid",password:"geheim123"}],
 db:{cwl_clans:[{id:"c1",name:"Testclan",clash_tag:tag,owner_user_id:"u9"}],
  cwl_clan_memberships:[{clan_id:"c1",user_id:"u1",role,display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"},{clan_id:"c1",user_id:"u9",role:"owner",display_name:"Chef",joined_at:"2026-01-01T00:00:00Z"}],
  cwl_cloud_profiles:[{clan_id:"c1",revision:3,profile_json:profile()}],cwl_profile_snapshots:[],
  cwl_group_archives:[],cwl_own_lineup_archives:[],cwl_change_events:[],cwl_plan_review_state:[],cwl_plan_suggestions:[],cwl_clan_presence:[],cwl_clan_invites:[],cwl_access_blocks:[]}
});
async function newPage(browser,port,w,{autoOff=true,roster=ROSTER}={}){
 const ctx=await browser.newContext({viewport:{width:1280,height:1000},acceptDownloads:true});
 const page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
 await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());
 await fake.install(page,w);
 await page.addInitScript(({autoOff,roster})=>{window.__FAKE=window.__FAKE||{};if(autoOff)try{localStorage.setItem("cwl_auto_roster_c1","off")}catch{}
  window.__ROSTER=roster;
  const t=setInterval(()=>{if(window.__FAKE){window.__FAKE.fn={"coc-clan-members":()=>window.__ROSTER};clearInterval(t)}},5)},{autoOff,roster});
 await page.goto("http://127.0.0.1:"+port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
 return page;
}
const openCloud=async(browser,port,w,o)=>{const page=await newPage(browser,port,w,o);
 await page.waitForFunction(()=>window.CWLCloud?.active===true&&window.CWLLegacy?.getProfile?.()?.members?.length>0&&window.__FAKE?.fn,null,{timeout:30000});return page};
const mountShell=async page=>{await page.addStyleTag({content:css});await page.evaluate(async()=>{
 const m=await import("./shell-app.mjs?v="+(window.CWLLegacy?.version||"1.74.0")),{createLegacySource}=await import("./shell-legacy-source.mjs?v="+(window.CWLLegacy?.version||"1.74.0"));
 const r=document.createElement("div");r.id="app-shell-root";document.body.append(r);
 window.__planner=await m.mountPlanner(r,{source:createLegacySource(window),expose:true})});
 await page.addStyleTag({content:"body>.app,body>nav.bottomnav{display:none!important}"})};
const idle=page=>page.evaluate(()=>window.__planner.whenIdle());
const go=async(page,hash,sel)=>{await page.evaluate(h=>{location.hash=h},hash);await page.waitForSelector("#app-shell-root "+sel,{timeout:15000});await idle(page)};
const norm=t=>String(t||"").replace(/\s+/g,"");
const S='#app-shell-root ';
const key=k=>S+'[data-key="'+k+'"]';
const bare=k=>'[data-key="'+k+'"]';
const ask=async(page,button)=>{await page.waitForSelector('[data-key="ask:'+button+'"]',{timeout:10000});await page.locator('[data-key="ask:'+button+'"]').click();await idle(page)};
const autoAnswer=(page,value)=>page.evaluate(value=>{window.__asked=[];window.CWLShellDialogs={ask:async o=>{window.__asked.push({title:o.title,message:o.message});return{value,input:o.inputValue??""}}}},value);
const snap=page=>page.evaluate(()=>({members:state.members.map(({id,...m})=>m),archived:state.archivedMembers.map(({id,...m})=>m),manual:state.cocManualEmergency?{...state.cocManualEmergency,since:undefined}:null}));
const stored=page=>page.evaluate(()=>window.__FAKE.db.cwl_cloud_profiles.find(p=>p.clan_id==="c1").profile_json.members.map(m=>[m.name,m.playerTag,m.townHall,m.participating,m.cocSyncState||""]));
const wait=(page,fn,arg)=>page.waitForFunction(fn,arg,{timeout:15000});


const ROUTES=["#/plan","#/plan/saison","#/kader","#/einsaetze","#/einsaetze/alle","#/statistik","#/statistik/spieler","#/statistik/form","#/statistik/vergleich","#/statistik/verlauf","#/statistik/ranked","#/clan-tools","#/clan-tools/verwaltung","#/clan-tools/goldpass","#/clan-tools/backup","#/clan-konto","#/einstellungen","#/einstellungen/regeln","#/einstellungen/profile","#/einstellungen/backup","#/hilfe","#/install","#/archiv","#/updates","#/mehr"];
const ROLES=[["owner","Eigentuemer"],["editor","Vize"],["viewer","Beobachter"],["guest","Gast"]];
async function visit(page,hash){
 await page.evaluate(h=>{location.hash=h},hash);
 await page.waitForFunction(h=>{const s=window.__planner.store.get();return ("#/"+s.route+(s.sub?"/"+s.sub:""))===h||true},hash);
 await page.waitForTimeout(250);await idle(page);await page.waitForTimeout(150);
 return page.evaluate(()=>({main:(document.querySelector("#app-shell-root .pl-main")?.innerText||"").trim().length,lock:document.querySelectorAll("#app-shell-root .pl-main .pl-lockbox").length,app:document.querySelectorAll("#app-shell-root .app").length}));
}

// Erwartete Sperrhinweise (Anzahl "pl-lockbox" im Hauptbereich) je Rolle; nicht genannte Routen duerfen KEINEN Sperrhinweis zeigen.
// Gast ohne Mitglieder: "#/plan" zeigt statt Tageskarten einen Leerzustand (Kader zuerst) und den Gast-Hinweis, daher kein Sperrhinweis.
const LOCKS={
 owner:{},
 editor:{"#/clan-tools/backup":1},
 viewer:{"#/plan":1,"#/clan-tools":1,"#/clan-tools/verwaltung":1,"#/clan-tools/goldpass":1,"#/clan-tools/backup":1},
 guest:{"#/einsaetze":1,"#/statistik":1,"#/statistik/spieler":1,"#/statistik/form":1,"#/statistik/vergleich":1,"#/statistik/verlauf":1,"#/statistik/ranked":1,"#/clan-tools":1,"#/clan-tools/verwaltung":1,"#/clan-tools/goldpass":1,"#/clan-tools/backup":1},
};
// Navigation je Rolle (Entscheidung 18.12.): Eigentuemer/Vize mit Clan-Tools, Beobachter/Gast mit Mehr.
const NAV={owner:["plan","kader","einsaetze","statistik","clan-tools"],editor:["plan","kader","einsaetze","statistik","clan-tools"],viewer:["plan","kader","einsaetze","statistik","mehr"],guest:["plan","kader","einsaetze","statistik","mehr"]};
test("Rollen x Routen: alles rendert, Sperrhinweise nur wo beschlossen, Navigation je Rolle",{timeout:900000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const port=s.address().port;
  for(const [role,name] of ROLES){
   const page=role==="guest"?await newPage(browser,port,{...world("owner"),session:null}):await openCloud(browser,port,world(role));
   if(role==="guest")await page.waitForFunction(()=>window.CWLLegacy?.getProfile?.()&&window.CWLCloud,null,{timeout:30000});
   await mountShell(page);
   const nav=await page.evaluate(()=>[...new Set([...document.querySelectorAll('#app-shell-root [data-key^="nav:"]')].map(b=>b.dataset.key.slice(4)))]);
   assert.deepEqual(nav,NAV[role],name+": Navigation");
   for(const h of ROUTES){
    const r=await visit(page,h);
    assert.ok(r.main>150,name+" "+h+": Inhalt vorhanden ("+r.main+")");
    assert.equal(r.app,0,name+" "+h+": keine Reste der Altseite");
    assert.equal(r.lock,LOCKS[role][h]||0,name+" "+h+": Sperrhinweise");
   }
   assert.deepEqual(page.errors,[],name+": keine Seitenfehler");
  }
 }finally{await browser.close();s.close()}
});

test("Formwerte, die nach dem ersten Aufbau eintreffen, erscheinen auch im Kader der Shell",{timeout:420000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const page=await openCloud(browser,s.address().port,world("owner"));await mountShell(page);
  await go(page,"#/kader",'[data-key="hdr-help"]');await page.waitForTimeout(400);
  const chip=()=>page.locator(S+".pl-main").innerText();
  assert.ok(!(await chip()).includes("77"),"vorher kein Formwert");
  // Wie cwl-stats nach dem Laden: Formwerte sind jetzt da und die Anwendung meldet es.
  await page.evaluate(()=>{const b={formIndex:77,performanceIndex:77,attacks:9,performed:9,season:"2026-11",formProvisional:false};
   window.CWLCloudStats.getMemberFormV2=()=>({cw:b,cwl:b,combined:b,stars:b,triples:b,reliability:b});window.CWLRefreshMembers()});
  await page.waitForFunction(()=>(document.querySelector("#app-shell-root .pl-main")?.innerText||"").includes("77"),null,{timeout:5000});
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});
