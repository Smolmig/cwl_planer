"use strict";
// Clanwechsel im Kopf der Shell (Praxisbefund 21.12.: "keine Auswahl, obwohl zwei Clans erwartet werden"): die Auswahl kommt aus derselben Kontoliste wie
// Clan & Konto (CWLCloud.account) und wechselt mit demselben Befehl (selectClan). Feste Testdaten, nie gegen eine echte Datenbank.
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
const member=i=>({id:"m"+i,name:"Spieler "+i,playerTag:"#P"+"0289PYLQGRJCUV"[i%14]+"0289PYLQGRJCUV"[(i*3)%14]+"Q",townHall:19,participating:true,fixed:false,statuses:Array(7).fill("auto"),threeStar:"unknown",priority:0});
const profile=(name,n)=>({id:"p-"+name,name,config:{slots:15,days:7},members:Array.from({length:n},(_,i)=>member(i)),archives:[],locks:Array.from({length:7},()=>({locked:false,lineup:[]}))});
const world=(role2="viewer")=>({
 session:{user:{id:"u1",email:"u1@example.invalid"}},users:[{id:"u1",email:"u1@example.invalid",password:"geheim123"}],
 db:{cwl_clans:[{id:"c1",name:"Hauptclan",clash_tag:"#8GQ2P",owner_user_id:"u1"},{id:"c2",name:"Zweitclan",clash_tag:"#2PP0",owner_user_id:"u9"}],
  cwl_clan_memberships:[{clan_id:"c1",user_id:"u1",role:"owner",display_name:"Olli",joined_at:"2026-01-01T00:00:00Z"},{clan_id:"c2",user_id:"u1",role:role2,display_name:"Olli",joined_at:"2026-01-02T00:00:00Z"},{clan_id:"c2",user_id:"u9",role:"owner",display_name:"Chef",joined_at:"2026-01-01T00:00:00Z"}],
  cwl_cloud_profiles:[{clan_id:"c1",revision:3,profile_json:profile("Hauptclan",18)},{clan_id:"c2",revision:1,profile_json:profile("Zweitclan",16)}],cwl_profile_snapshots:[],
  cwl_group_archives:[],cwl_own_lineup_archives:[],cwl_change_events:[],cwl_plan_review_state:[],cwl_plan_suggestions:[],cwl_clan_presence:[],cwl_clan_invites:[],cwl_access_blocks:[]}
});
const S='#app-shell-root ';
const key=k=>S+'[data-key="'+k+'"]';

test("Clanwechsel im Kopf und in den Einstellungen: beide Clans stehen zur Auswahl, der Wechsel nutzt den Kontobefehl und ersetzt Clan, Rolle und Kader gemeinsam",{timeout:180000},async()=>{
 const s=serve();await new Promise(r=>s.listen(0,"127.0.0.1",r));const browser=await chromium.launch();
 try{
  const ctx=await browser.newContext({viewport:{width:1280,height:900}}),page=await ctx.newPage();page.errors=[];page.on("pageerror",e=>page.errors.push(e.message));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|esm\.sh)/,r=>r.abort());await fake.install(page,world());
  await page.goto("http://127.0.0.1:"+s.address().port+"/cloud-app.html",{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>window.CWLCloud?.active===true&&window.CWLLegacy?.getProfile?.()?.members?.length>=1,null,{timeout:30000});
  await page.addStyleTag({content:css});
  await page.evaluate(async()=>{const v=window.CWLLegacy?.version||"1.74.0",m=await import("./shell-app.mjs?v="+v),{createLegacySource}=await import("./shell-legacy-source.mjs?v="+v);
   const r=document.createElement("div");r.id="app-shell-root";document.body.append(r);window.__planner=await m.mountPlanner(r,{source:createLegacySource(window),expose:true})});
  await page.addStyleTag({content:"body>.app,body>nav.bottomnav{display:none!important}"});
  await page.waitForSelector(key("clanchip"),{timeout:20000});await page.evaluate(()=>window.__planner.whenIdle());
  const active=()=>page.evaluate(()=>window.CWLCloud.getActiveClanId());
  const first=await active();assert.ok(["c1","c2"].includes(first));const other=first==="c1"?"c2":"c1";
  const nameOf={c1:"Hauptclan",c2:"Zweitclan"};
  // Kopf: die Auswahl nennt beide Clans mit Tag und Rolle, der aktive ist markiert
  await page.locator(key("clanchip")).click();await page.waitForSelector("dialog.pl-dialog[open]");
  const rows=await page.locator('dialog.pl-dialog [data-key^="sw:"]').evaluateAll(n=>n.map(x=>x.textContent.replace(/\s+/g," ").trim()));
  assert.equal(rows.length,2,"zwei Clans zur Auswahl: "+rows.join(" | "));
  assert.ok(rows.some(r=>/Hauptclan/.test(r)&&/#8GQ2P/.test(r)&&/Eigentümer/.test(r)),rows.join(" | "));
  assert.ok(rows.some(r=>/Zweitclan/.test(r)&&/#2PP0/.test(r)&&/Beobachter/.test(r)),rows.join(" | "));
  assert.equal(rows.filter(r=>/Aktiv/.test(r)).length,1);assert.match(rows.find(r=>/Aktiv/.test(r)),new RegExp(nameOf[first]));
  // Wechsel: gleicher Kontobefehl, Rolle und Kader kommen als Einheit aus dem anderen Clan
  await page.locator('dialog.pl-dialog [data-key="sw:'+(other==="c1"?"#8GQ2P":"#2PP0")+'"]').click();
  await page.waitForFunction(id=>window.CWLCloud.getActiveClanId()===id,other,{timeout:20000});
  await page.waitForFunction(n=>window.__planner.store.get().clan?.name===n,nameOf[other],{timeout:20000});await page.evaluate(()=>window.__planner.whenIdle());
  const st=await page.evaluate(()=>{const s=window.__planner.store.get();return {role:s.role,members:s.members.length,clan:s.clan?.name}});
  assert.deepEqual(st,other==="c1"?{role:"owner",members:18,clan:"Hauptclan"}:{role:"viewer",members:16,clan:"Zweitclan"},"Clan, Rolle und Kader gemeinsam");
  assert.match(await page.locator(key("clanchip")).textContent(),new RegExp(nameOf[other]));
  // Einstellungen: dieselbe Auswahl
  await page.evaluate(()=>{location.hash="#/einstellungen"});await page.waitForSelector(key("sw:"+(other==="c1"?"#2PP0":"#8GQ2P")),{timeout:15000});
  assert.equal(await page.locator(S+'[data-key^="sw:"]').count(),2);
  assert.deepEqual(page.errors,[]);
 }finally{await browser.close();s.close()}
});
