const {test}=require("node:test");const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");const {pathToFileURL}=require("node:url");
const root=path.resolve(__dirname,"..");
const load=()=>import(pathToFileURL(path.join(root,"scripts/staging/lab/cwl-lab-feed.mjs")).href);
function rig(createFeed,o={}){
 const calls=[],w={t:1e9,clan:"m1",tag:"#2PQ0LYJ",hidden:false,status:{activeUntil:"x",paused:false,mirroredFrom:"2026-12-22T21:00:00Z",lastOkAt:"2026-12-23T08:00:00Z",lastError:null},...o};
 const store=new Map([["cwl_auto_roster_m1","off"]]);
 const win={localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},dispatchEvent(){},CWLCloudStats:{load:async()=>calls.push("load")}},mark={textContent:"alt"};
 const sb={auth:{getSession:async()=>({data:{session:{user:{id:w.user||"u1"}}}})},rpc:async n=>{if(n==="cwl_lab_whoami"){w.asked=(w.asked||0)+1;return{data:{scope:w.scope||"practice"}}}calls.push("status");return w.deny?{error:{code:w.deny}}:{data:{...w.status,lastOkAt:w.runOk||w.status.lastOkAt}}},from:t=>({select:()=>({eq:(_,c)=>({maybeSingle:async()=>{assert.equal(t,"cwl_stat_collector_status");return{data:w.own&&!(c in w.own)?null:{last_success_at:w.own?w.own[c]:w.status.lastOkAt}}}})})}),functions:{invoke:async(n,x)=>{if(w.broken)return{data:null,error:Error("503")};calls.push(n+":"+x.body.clanId);if(w.next){w.status=w.next;w.next=null;return{data:{ok:true,ran:true}}}return{data:{ok:true,ran:false,status:{...w.status}}}}}};
 const feed=createFeed({sb,app:()=>({active:true,getActiveClanId:()=>w.clan,getActiveClanTag:()=>w.tag}),win,doc:{get hidden(){return w.hidden},getElementById:()=>mark},now:()=>w.t});
 return{w,feed,calls,win,mark,store}}
test("Test-App meldet nur Benutzung und höchstens alle 5 Minuten; neue Daten laden die Statistik einmal",async()=>{
 const {createFeed}=await load(),r=rig(createFeed);
 r.w.next={...r.w.status,lastOkAt:"2026-12-23T09:00:00Z"};
 await r.feed.use();assert.deepEqual(r.calls,["status","coc-lab-feed:m1","status","load"]);
 assert.match(r.mark.textContent,/^TEST · Clash-Stand /);assert.equal(r.win.CWLEnvironmentNotice,null);
 assert.equal(r.store.has("cwl_auto_roster_m1"),false,"Mitgliederabgleich im Spiegel wieder wie LIVE");
 r.calls.length=0;await r.feed.use();assert.deepEqual(r.calls,[],"zu früh");
 // Nur nachsehen (offener Tab): liest den Stand, meldet aber keine Benutzung.
 r.w.t+=6*60e3;await r.feed.look();assert.deepEqual(r.calls,["status"]);
 r.w.hidden=true;await r.feed.use();await r.feed.look();assert.deepEqual(r.calls,["status"],"verborgen: nichts");
 r.w.hidden=false;await r.feed.use();assert.deepEqual(r.calls,["status","status","coc-lab-feed:m1","status"]);
 r.store.set("cwl_auto_roster_m1","off");r.w.t+=6*60e3;await r.feed.use();assert.equal(r.store.get("cwl_auto_roster_m1"),"off","eigene Einstellung bleibt danach");
});
test("Simulation, fremde Clans und ausgeschalteter Abruf rufen nichts ab",async()=>{
 const {createFeed}=await load();
 let r=rig(createFeed,{tag:"#2PP0"});await r.feed.use();await r.feed.look();assert.deepEqual(r.calls,[]);assert.match(r.mark.textContent,/Simulation/);
 for(const deny of["42501","P0001"]){r=rig(createFeed,{deny});await r.feed.use();r.w.t+=9e5;await r.feed.use();assert.deepEqual(r.calls,["status"]);assert.match(r.win.CWLEnvironmentNotice,/keine Clash-Daten gesammelt/)}
 // Gewöhnliche Testkonten: einmal nach der Rolle fragen, danach keine Anfrage. Ein Wechsel ins Praxiskonto ohne Neuladen wird erkannt.
 r=rig(createFeed,{scope:"sim"});await r.feed.use();r.w.t+=9e5;await r.feed.use();await r.feed.look();assert.deepEqual(r.calls,[]);assert.equal(r.w.asked,1);
 Object.assign(r.w,{scope:"practice",user:"u2",clan:"m2"});await r.feed.use();assert.deepEqual(r.calls,["status","coc-lab-feed:m2","status"]);assert.equal(r.w.asked,2);
 r=rig(createFeed);r.w.status.paused=true;await r.feed.use();assert.deepEqual(r.calls,["status"]);assert.match(r.win.CWLEnvironmentNotice,/ausgeschaltet/);
 r=rig(createFeed);r.w.status.lastError="Clash";await r.feed.use();assert.match(r.win.CWLEnvironmentNotice,/nicht vollständig/);
 r=rig(createFeed,{broken:true});await r.feed.use();assert.match(r.win.CWLEnvironmentNotice,/nicht vollständig/,"Abruf startet nicht: sichtbar statt still");
 r=rig(createFeed);Object.assign(r.w.status,{lastOkAt:"2026-12-20T00:00:00Z"});await r.feed.use();assert.match(r.mark.textContent,/Kopie vom/,"Stand vor dem Spiegel zählt nicht als Clash-Stand");
 // Zwei Kopien desselben Clans: Der Abruf für die andere zählt nicht als Stand dieser Kopie.
 r=rig(createFeed,{runOk:"2026-12-23T09:50:00Z",own:{m2:"2026-12-23T09:50:00Z"}});await r.feed.use();assert.match(r.mark.textContent,/Kopie vom/,"Stand gehört zum geöffneten Clan");
 r.w.clan="m2";r.feed.changed();await new Promise(d=>setTimeout(d,20));assert.match(r.mark.textContent,/Clash-Stand/);
});
test("TEST-Functions: nur Testadresse, Collector liest nur Clans mit Frist, kein Eigenbau der Fachlogik",t=>{
 const {build,entry,transform,ENTRIES,COLLECTOR}=require("../scripts/staging/functions/build.cjs");
 const out=fs.mkdtempSync(path.join(os.tmpdir(),"cwl-fn-"));t.after(()=>fs.rmSync(out,{recursive:true,force:true}));
 const files=build(out);
 for(const f of files){const text=fs.readFileSync(path.join(out,f),"utf8");assert.doesNotMatch(text,/yjldnvfwposfwmzmcsow|smolmig|sb_secret_/i,f);
  const src=path.join(root,f);if(fs.existsSync(src)&&!/index\.ts$|collector-auth\.mjs$/.test(f))assert.equal(text,transform(f,fs.readFileSync(src,"utf8").replace(/\r\n/g,"\n")))}
 const col=fs.readFileSync(path.join(out,COLLECTOR),"utf8"),live=fs.readFileSync(path.join(root,COLLECTOR),"utf8").replace(/\r\n/g,"\n");
 assert.equal(col.replace("cwl_lab_feed_clans?","cwl_clans?"),live,"einzige Abweichung ist die Clanliste");
 assert.match(entry("coc-lab-feed","a".repeat(40)),/\/a{40}\/functions\/coc-lab-feed\.ts"/);
 assert.throws(()=>entry("coc-stats-collector","a".repeat(40)));assert.equal(Object.keys(ENTRIES).length,6);
 // Die Testseite darf genau diese Dienste ansprechen.
 const csp=fs.readFileSync(path.join(root,"scripts/staging/build.cjs"),"utf8");assert.match(csp,/Object\.keys\(require\("\.\/functions\/build\.cjs"\)\.ENTRIES\)/);
});
test("Zeitplan verlängert nie und ruht ohne laufende Frist",()=>{
 const sql=fs.readFileSync(path.join(root,"scripts/staging/lab/lab-feed-schedule.sql"),"utf8");
 assert.match(sql,/exists\(select from public\.cwl_lab_feed_clans\)/);assert.doesNotMatch(sql,/lab_feed_touch|lease_until/);
 assert.equal((sql.match(/https:\/\/[a-z]+\.supabase\.co/g)||[]).join(),"https://pstthfgrkoklqstyftnx.supabase.co");
});
// Supabase lehnt über die API jedes UPDATE/DELETE ohne WHERE ab (safeupdate). Lokal fehlt diese Sperre, deshalb hier für alle Labor-Funktionen.
test("Labor-SQL: kein UPDATE oder DELETE ohne WHERE",()=>{
 const dir=path.join(root,"scripts/staging/lab"),found=[];
 for(const f of fs.readdirSync(dir).filter(f=>f.endsWith(".sql"))){
  const sql=fs.readFileSync(path.join(dir,f),"utf8").replace(/--[^\n]*/g,"");
  for(const m of sql.matchAll(/\b(?:update\s+(?:only\s+)?[\w.]+(?:\s+\w+)?\s+set|delete\s+from)\b[^;]*;/gi))if(!/\bwhere\b/i.test(m[0]))found.push(f+": "+m[0].replace(/\s+/g," ").slice(0,80))}
 // Einzige Ausnahme: die bereits angewendete Fassung 0019, durch lab-feed-begin.sql (0021) ersetzt.
 assert.equal(found.length,1,found.join("\n"));assert.match(found[0],/^lab-feed\.sql: update \S+lab_feed_run set run_id=id/);
 assert.match(fs.readFileSync(path.join(dir,"lab-feed-begin.sql"),"utf8"),/create or replace function public\.cwl_lab_feed_begin\(\)/);
});
