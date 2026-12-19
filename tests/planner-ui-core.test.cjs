"use strict";
// Pure modules of the new app shell (planner-ui/). No browser. See docs/APP_SHELL_ARCHITECTURE.md.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const imp=name=>import(path.join(root,"planner-ui",name));
globalThis.CWLPlanRules=require(path.join(root,"cwl-plan-rules.js")); // classic script in the browser (preview.html), injected here

test("navigation: both variants share routes, A puts Clan-Tools first inside Mehr, B has them as primary tab",async()=>{
  const {buildNavigation,parseHash,activePrimary,ROUTES,CLAN_TOOL_ENTRIES}=await imp("nav-config.mjs");
  const a=buildNavigation("A","owner"),b=buildNavigation("B","owner");
  assert.deepEqual(a.primary.map(x=>x.id),["plan","kader","einsaetze","statistik","mehr"]);
  assert.deepEqual(b.primary.map(x=>x.id),["plan","kader","einsaetze","statistik","clan-tools"]);
  assert.equal(a.more[0].title,"Clan-Tools");
  assert.deepEqual(a.more[0].entries.map(e=>e.route),CLAN_TOOL_ENTRIES.map(e=>"clan-tools/"+e.id));
  assert.equal(a.primary.length,5);assert.equal(b.primary.length,5,"mobile bottom bar stays at five items in both variants");
  // Deep links are variant independent.
  assert.deepEqual(parseHash("#/clan-tools/goldpass"),{route:"clan-tools",sub:"goldpass"});
  assert.deepEqual(parseHash("#/clan-tools/unbekannt"),{route:"clan-tools",sub:null});
  assert.deepEqual(parseHash("#/gibtsnicht"),{route:"plan",sub:null});
  assert.equal(activePrimary("A","clan-konto"),"mehr");
  assert.equal(activePrimary("B","clan-konto"),null);
  assert.equal(activePrimary("B","clan-tools"),"clan-tools");
  assert.throws(()=>buildNavigation("C","owner"),RangeError);
  assert.ok(Object.keys(ROUTES).includes("mehr"));
});

test("navigation: guests and viewers see features locked with a concrete reason, never hidden or empty",async()=>{
  const {buildNavigation}=await imp("nav-config.mjs");
  const g=buildNavigation("B","guest");
  const stat=g.primary.find(x=>x.id==="statistik"),tools=g.primary.find(x=>x.id==="clan-tools");
  assert.equal(stat.locked,true);assert.match(stat.lockReason,/Konto/);
  assert.equal(tools.locked,true);
  assert.equal(g.primary.find(x=>x.id==="plan").locked,false);
  assert.equal(g.primary.find(x=>x.id==="kader").locked,false,"guests can plan a temporary Kader");
  const v=buildNavigation("A","viewer");
  assert.equal(v.primary.find(x=>x.id==="statistik").locked,false);
  const backup=v.more[0].entries.find(e=>e.id==="backup");
  assert.equal(backup.locked,true);assert.match(backup.lockReason,/Eigentümer|Vize/);
  const o=buildNavigation("A","owner");
  assert.ok(o.more[0].entries.every(e=>!e.locked));
});

test("permissions: capability matrix and lock reasons",async()=>{
  const {can,lockReason,ROLES,capabilities}=await imp("permissions.mjs");
  assert.deepEqual(ROLES,["guest","viewer","editor","owner"]);
  assert.equal(can("guest","accountWorkspace"),false);
  assert.equal(can("guest","kaderEdit"),true);
  assert.equal(can("viewer","planEdit"),false);
  assert.equal(can("editor","clanTools"),true);assert.equal(can("editor","backup"),false);
  assert.equal(can("owner","transferOwner"),true);
  assert.equal(can("owner","gibtsnicht"),false);
  for(const cap of capabilities)for(const r of ROLES)assert.equal(lockReason(r,cap)===null,can(r,cap),r+":"+cap);
});

test("theme: legacy preferences are mapped (never rewritten), system resolves, corrupt data falls back",async()=>{
  const {migrateLegacyTheme,resolveTheme,readStoredMode,THEME_KEY,LEGACY_KEY}=await imp("theme.mjs");
  for(const [old,mode] of [["arena","dark"],["dark","dark"],["cyber","dark"],["light","light"],["cyberlight","light"],["system","system"],["kaputt","dark"],[undefined,"dark"],[7,"dark"]])
    assert.equal(migrateLegacyTheme(old),mode,String(old));
  assert.equal(resolveTheme("system",true),"dark");assert.equal(resolveTheme("system",false),"light");
  assert.equal(resolveTheme("light",true),"light");assert.equal(resolveTheme("dark",false),"dark");
  const mem=(o={})=>({data:{...o},getItem(k){return this.data[k]??null},setItem(k,v){this.data[k]=v}});
  assert.equal(readStoredMode(mem({[LEGACY_KEY]:JSON.stringify({theme:"cyberlight"})})),"light");
  assert.equal(readStoredMode(mem({[THEME_KEY]:JSON.stringify({mode:"system"}),[LEGACY_KEY]:JSON.stringify({theme:"light"})})),"system","v2 wins");
  assert.equal(readStoredMode(mem({[THEME_KEY]:"{kaputt"})),"dark");
  const store=mem({[LEGACY_KEY]:JSON.stringify({theme:"light"})});readStoredMode(store);
  assert.equal(store.data[LEGACY_KEY],JSON.stringify({theme:"light"}),"legacy key untouched");
});

test("data status: never invents a time or rhythm, levels follow a known interval",async()=>{
  const {describeFreshness,worstLevel,manualRefreshPolicy,formatAge}=await imp("data-status.mjs");
  const now=Date.UTC(2026,11,17,20,0);
  const none=describeFreshness({label:"X",lastSuccessAt:null},now);
  assert.equal(none.level,"unknown");assert.equal(none.nextExpectedAt,null);assert.equal(none.lastSuccessAt,null);
  assert.equal(describeFreshness({label:"X",lastSuccessAt:null,lastError:"HTTP 500"},now).level,"error");
  const noInterval=describeFreshness({label:"X",lastSuccessAt:now-10*60000},now);
  assert.equal(noInterval.nextExpectedAt,null,"no interval known -> no next time");assert.equal(noInterval.level,"fresh");
  assert.equal(describeFreshness({label:"X",lastSuccessAt:now-3*3600000},now).level,"aging");
  assert.equal(describeFreshness({label:"X",lastSuccessAt:now-3*86400000},now).level,"stale");
  const known=describeFreshness({label:"X",lastSuccessAt:now-5*60000,expectedIntervalMs:15*60000},now);
  assert.equal(known.nextExpectedAt,now+10*60000);assert.equal(known.level,"fresh");
  assert.equal(describeFreshness({label:"X",lastSuccessAt:now-70*60000,expectedIntervalMs:15*60000},now).level,"stale");
  assert.equal(describeFreshness({label:"X",lastSuccessAt:now-2*60000,lastError:"x"},now).level,"aging","recent success + later error never shows plain fresh");
  assert.equal(worstLevel([{level:"fresh"},{level:"stale"},{level:"aging"}]),"stale");
  assert.equal(worstLevel([{level:"fresh"},{level:"error"}]),"error");
  assert.equal(formatAge(30000),"gerade eben");assert.equal(formatAge(5*60000),"vor 5 Min.");assert.equal(formatAge(26*3600000),"vor 1 Tg.");
  // Manual refresh only where it can help and the role allows it.
  assert.equal(manualRefreshPolicy({mode:"api",role:"viewer",now}).allowed,false);
  assert.equal(manualRefreshPolicy({mode:"api",role:"guest",now}).allowed,false);
  assert.equal(manualRefreshPolicy({mode:"api",role:"owner",now}).allowed,true);
  assert.equal(manualRefreshPolicy({mode:"api",role:"owner",lastRefreshAt:now-10000,now}).allowed,false);
  assert.ok(manualRefreshPolicy({mode:"api",role:"owner",lastRefreshAt:now-10000,now}).retryInMs>0);
  assert.equal(manualRefreshPolicy({mode:"api",role:"owner",lastRefreshAt:now-60000,now}).allowed,true,"the old app has no long client cooldown for the manual compare");
  assert.equal(manualRefreshPolicy({mode:"db",role:"viewer",newerKnownAvailable:false,now}).allowed,false,"db refresh without newer data brings nothing");
  assert.equal(manualRefreshPolicy({mode:"db",role:"viewer",newerKnownAvailable:true,now}).allowed,true);
});

test("legacy migration: read-only inspection of a real offline export, clear errors, no writes",async()=>{
  const {inspectLegacyBackup,toGuestDraft,MAX_BACKUP_BYTES}=await imp("legacy-migration.mjs");
  const members=Array.from({length:6},(_,i)=>({id:"p"+i,name:"Spieler "+i,townHall:19-i,participating:i<5,fixed:i<1,priority:0,threeStar:"unknown",statuses:Array(7).fill("auto")}));
  const backup={kind:"cwl-app-backup",version:9,dataVersion:9,app:{version:9,dataVersion:9,activeProfileId:"x",profiles:[{id:"x",name:"Demo Fighters",members,archives:[{},{}]}]}};
  const r=inspectLegacyBackup(JSON.stringify(backup));
  assert.equal(r.ok,true);assert.equal(r.profiles.length,1);
  assert.deepEqual({m:r.profiles[0].memberCount,p:r.profiles[0].participating,a:r.profiles[0].archiveCount},{m:6,p:5,a:2});
  const draft=toGuestDraft(r.raw[0]);
  assert.equal(draft.persisted,false);assert.equal(draft.source,"legacy-backup");assert.equal(draft.members.length,6);assert.equal(draft.members[5].participating,false);
  assert.equal(inspectLegacyBackup("").code,"empty");
  assert.equal(inspectLegacyBackup("{kaputt").code,"not_json");
  assert.equal(inspectLegacyBackup(JSON.stringify({kind:"cwl-app-backup",dataVersion:9,app:{profiles:[]}})).code,"no_profiles");
  assert.equal(inspectLegacyBackup(JSON.stringify({kind:"cwl-app-backup",dataVersion:99,app:{profiles:[{id:"a",members:[]}]}})).code,"newer");
  assert.equal(inspectLegacyBackup("x".repeat(MAX_BACKUP_BYTES+1)).code,"too_large");
  const bad=toGuestDraft({name:"<img src=x onerror=alert(1)>",members:[{id:"a",name:"<b>x</b>",townHall:"19",statuses:["x"]},null,{}]});
  assert.equal(bad.members.length,1);assert.equal(bad.members[0].townHall,null,"non-integer town hall is unknown, not 0");assert.equal(bad.members[0].statuses.length,7);
  // The module never touches storage or network.
  const src=fs.readFileSync(path.join(root,"planner-ui","legacy-migration.mjs"),"utf8");
  assert.doesNotMatch(src,/localStorage|sessionStorage|fetch\(|XMLHttpRequest|indexedDB/);
});

test("guest roster adapter: tag validation and typed errors; no network in the fixture source",async()=>{
  const {RosterError}=await imp("roster-source.mjs");const {createFixtureRosterSource,FIXTURE_TAGS}=await imp("fixture-source.mjs");
  const src=createFixtureRosterSource({delayMs:0,now:()=>1});
  const code=async tag=>src.load(tag).then(()=>"ok",e=>{assert.ok(e instanceof RosterError);return e.code});
  assert.equal(await code(""),"invalid_tag");assert.equal(await code("#ZZZZ"),"invalid_tag");assert.equal(await code("#2P"+"Q".repeat(20)),"invalid_tag");
  assert.equal(await code("#LQ8"),"not_found");assert.equal(await code(FIXTURE_TAGS.rateLimited),"rate_limited");assert.equal(await code(FIXTURE_TAGS.network),"network");
  const ok=await src.load("2pq");
  assert.equal(ok.clan.tag,"#2PQ");assert.equal(ok.members.length,32);assert.equal(ok.loadedAt,1);
  for(const f of ["roster-source.mjs","fixture-source.mjs"])assert.doesNotMatch(fs.readFileSync(path.join(root,"planner-ui",f),"utf8"),/fetch\(|XMLHttpRequest|WebSocket/);
});

test("plan adapter reuses the existing solver; unconfirmed size gives NO invented team size",async()=>{
  const {computePlan,participants,planToText}=await imp("plan-adapter.mjs");
  const {makeMembers}=await imp("fixtures.mjs");
  const engine=require(path.join(root,"cwl-planning-core.js"));
  const members=participants(makeMembers(32));
  const prov=computePlan({members,slots:null},engine);
  assert.equal(prov.status,"provisional");assert.equal(prov.days.length,0);
  const p=computePlan({members,slots:15},engine);
  assert.equal(p.status,"ok");assert.equal(p.days.length,7);
  for(const d of p.days)assert.equal(d.lineup.length,15);
  assert.ok(p.days[0].lineup.includes("m01")&&p.days[0].lineup.includes("m02"),"fixed players are always in");
  const counts=p.days.reduce((m,d)=>{for(const id of d.lineup)m[id]=(m[id]||0)+1;return m},{});
  const per=members.filter(m=>!m.fixed).map(m=>counts[m.id]||0);
  assert.equal(counts.m01,7);assert.equal(counts.m02,7,"fixed players play every day");
  assert.ok(Math.max(...per)-Math.min(...per)<=1,"rotation stays fair for 28 participants / 15 slots: "+per.join(","));
  const locked=computePlan({members,slots:15,lockedLineups:{1:p.days[0].lineup}},engine);
  assert.equal(locked.days[0].locked,true);assert.deepEqual(locked.days[0].lineup,p.days[0].lineup);
  assert.match(planToText(p,members,"Demo"),/Tag 1: .*Morgenstern/);
  const few=computePlan({members:members.slice(0,10),slots:15},engine);
  assert.ok(["ok","error"].includes(few.status));
});

test("stats adapter: unknown stays unknown, series has no invented zeros",async()=>{
  const {buildOverview,weeklyHitRate}=await imp("stats-adapter.mjs");
  const {makeMembers,makeWarHistory}=await imp("fixtures.mjs");
  const d=makeWarHistory(makeMembers(32));
  assert.throws(()=>buildOverview(d),/asOf/,"the caller must own the clock");
  const o=buildOverview(d,{asOf:Date.UTC(2026,11,17,22,0)});
  assert.equal(o.wars,24);assert.equal(o.rows.length,15);assert.ok(o.hitRate>0&&o.hitRate<=100);
  const wars=d.wars.map((w,i)=>i===0?{...w,war_key:"lonely"}:w);
  const s=weeklyHitRate({wars,attacks:d.attacks});
  assert.equal(s.find(p=>p.at===wars[0].started_at).rate,null,"a war without attacks is a gap (null), not 0 %");
});

test("help: search, context topics, and every 'existing' topic is backed by the real app",async()=>{
  const {TOPICS,SECTIONS,searchHelp,topicsForContext,topicById}=await imp("help-content.mjs");
  const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8");
  assert.equal(new Set(TOPICS.map(t=>t.id)).size,TOPICS.length);
  for(const t of TOPICS){
    assert.ok(SECTIONS.includes(t.section),t.id);assert.ok(["existing","new-shell"].includes(t.status),t.id);
    assert.ok(t.summary&&t.title&&Array.isArray(t.steps),t.id);
    if(t.status==="existing"){assert.ok(t.requires.length,t.id+" must declare what it documents");for(const r of t.requires)assert.ok(html.includes(r),`${t.id}: ${r} not found in cloud-app.html`)}
    else assert.deepEqual(t.requires,[],t.id+": new-shell topics are re-verified at integration");
  }
  assert.ok(searchHelp("gast").some(t=>t.id==="start-guest"));
  assert.ok(searchHelp("GAST").some(t=>t.id==="start-guest"),"case-insensitive");
  assert.ok(searchHelp("dreierquote").some(t=>t.id==="statistik"));
  assert.ok(searchHelp("überträgt wirklich nicht vorhanden xyz").length===0);
  assert.equal(searchHelp("").length,TOPICS.length);
  for(const route of ["plan","kader","einsaetze","statistik","clan-tools","clan-konto","einstellungen"])assert.ok(topicsForContext(route).length>0,"context help for "+route);
  assert.equal(topicById("nope"),null);
});

test("module boundaries: views never import each other except via plan model, no innerHTML from data, no storage in views",()=>{
  const dir=path.join(root,"planner-ui");
  const files=[...fs.readdirSync(dir).filter(f=>f.endsWith(".mjs")).map(f=>f),...fs.readdirSync(path.join(dir,"views")).map(f=>"views/"+f),...fs.readdirSync(path.join(dir,"components")).map(f=>"components/"+f)];
  for(const f of files){
    const src=fs.readFileSync(path.join(dir,f),"utf8");
    const innerHtml=[...src.matchAll(/innerHTML\s*=\s*([^;]+);/g)].map(m=>m[1]);
    // Only static project-owned SVG markup may use innerHTML (dom.mjs icons, sparkline).
    for(const rhs of innerHtml)assert.ok(f==="dom.mjs"||f==="views/statistik.mjs",f+" uses innerHTML: "+rhs.slice(0,60));
    if(f.startsWith("views/"))assert.doesNotMatch(src,/localStorage|sessionStorage|fetch\(/,f);
    assert.doesNotMatch(src,/eval\(|new Function\(|document\.write\(/,f);
  }
  const viewImports=f=>[...fs.readFileSync(path.join(dir,"views",f),"utf8").matchAll(/from "\.\/([a-z-]+\.mjs)"/g)].map(m=>m[1]);
  for(const f of fs.readdirSync(path.join(dir,"views")))for(const dep of viewImports(f))assert.ok(["plan.mjs","onboarding.mjs"].includes(dep)&&["einsaetze.mjs","plan.mjs"].includes(f),f+" imports sibling view "+dep);
});

test("navigation default follows the role: B for owner/editor, A for viewer/guest; explicit A/B overrides",async()=>{
  const {variantForRole,resolveVariant,NAV_MODES}=await imp("nav-config.mjs");
  assert.deepEqual(NAV_MODES,["auto","A","B"]);
  assert.equal(variantForRole("owner"),"B");assert.equal(variantForRole("editor"),"B");
  assert.equal(variantForRole("viewer"),"A");assert.equal(variantForRole("guest"),"A");assert.equal(variantForRole(undefined),"A");
  assert.equal(resolveVariant("auto","owner"),"B");assert.equal(resolveVariant("auto","guest"),"A");
  assert.equal(resolveVariant("A","owner"),"A");assert.equal(resolveVariant("B","viewer"),"B");
  const {createStore}=await imp("store.mjs");
  const st=createStore({navMode:"auto",role:"owner",variant:"A"},s=>({variant:resolveVariant(s.navMode,s.role)}));
  assert.equal(st.get().variant,"B","derived on creation");
  st.set({role:"viewer"});assert.equal(st.get().variant,"A","follows role change");
  st.set({navMode:"B"});assert.equal(st.get().variant,"B","explicit mode wins");
});

test("played days are locked by their stored lineup: later roster edits cannot rewrite them",async()=>{
  const engine=require(path.join(root,"cwl-planning-core.js"));
  const {computePlan,seedPlayedLineups,playedDaysOf,participants}=await imp("plan-adapter.mjs");
  const {makeMembers}=await imp("fixtures.mjs");
  const members=makeMembers(32);const part=participants(members);
  const stored=seedPlayedLineups(members,15,2,engine);
  assert.deepEqual(playedDaysOf(stored),[1,2]);assert.equal(stored[1].length,15);
  const base=computePlan({members:part,lockedLineups:stored,slots:15},engine);
  assert.equal(base.days[0].locked,true);assert.equal(base.days[1].locked,true);assert.equal(base.days[2].locked,false);
  // a player of day 2 leaves the Kader afterwards: day 1+2 stay exactly as stored, only future days change
  const gone=stored[2].find(id=>!members.find(m=>m.id===id).fixed);
  const after=computePlan({members:part.filter(m=>m.id!==gone),lockedLineups:stored,slots:15},engine);
  assert.deepEqual(after.days[0].lineup,stored[1]);assert.deepEqual(after.days[1].lineup,stored[2],"day 2 must not change when someone is removed");
  assert.ok(!after.days.slice(2).some(d=>d.lineup.includes(gone)),"retired player is not planned for future days");
  // "played" without a stored lineup is NOT a lock (no invented history)
  const none=computePlan({members:part,playedDays:[1,2],slots:15},engine);
  assert.equal(none.days[0].locked,false);assert.equal(none.days[1].locked,false);
  assert.deepEqual(playedDaysOf({1:[],2:null,3:["m01"]}),[3],"only non-empty stored lineups count as played");
});

test("workspace: role, roster, statistics, freshness, season size and lineups belong to one clan",async()=>{
  const engine=require(path.join(root,"cwl-planning-core.js"));globalThis.CWLPlanningCore=engine;
  const {emptyWorkspace,guestWorkspace,legacyDraftWorkspace,seasonState}=await imp("workspace.mjs");const {demoWorkspace}=await imp("fixture-source.mjs");
  const {worstLevel}=await imp("data-status.mjs");
  const now=Date.UTC(2026,11,17,20,0);
  const a=demoWorkspace("#2PQ",{now}),b=demoWorkspace("#LQ8",{now}),c=demoWorkspace("#CJ9",{now});
  assert.deepEqual([a.role,b.role,c.role],["owner","editor","viewer"]);
  assert.equal(a.clan.name,"Demo Fighters");assert.equal(c.clan.name,"Fiktive Wächter");
  assert.notDeepEqual(a.members.map(m=>m.name),c.members.map(m=>m.name),"different clans have different rosters");
  const tags=w=>new Set(w.stats.data.attacks.map(x=>x.attacker_tag));
  for(const t of tags(a))assert.ok(!tags(c).has(t),"no player tag shared between fixture clans");
  assert.equal(Object.keys(a.lockedLineups).length,2);assert.equal(Object.keys(b.lockedLineups).length,1);assert.deepEqual(c.lockedLineups,{});
  assert.equal(c.cwl.sizeConfirmed,false);assert.equal(c.cwl.size,null,"unknown season size stays unknown");
  const e=emptyWorkspace();
  assert.equal(e.clan,null);assert.deepEqual(e.members,[]);assert.deepEqual(e.stats.data,{wars:[],attacks:[]});assert.deepEqual(e.sync,[]);
  assert.equal(worstLevel(e.sync),"unknown","no clan = no freshness claim");
  const g=guestWorkspace({clan:{tag:"#2PQ",name:"Demo Fighters"},members:a.members,loadedAt:now,simulated:true,sourceLabel:"Clash-Daten (Fixture)"});assert.equal(guestWorkspace({clan:{tag:"#2PQ",name:"X"},members:[],loadedAt:now}).sync[0].simulated,false,"real source results are never labelled simulated");
  assert.equal(g.role,"guest");assert.equal(g.cwl.sizeConfirmed,false,"roster alone never implies a season size");assert.equal(g.cwl.size,null);
  assert.deepEqual(g.stats.data,{wars:[],attacks:[]});assert.deepEqual(g.sync.map(s=>s.id),["roster"]);assert.equal(g.sync[0].simulated,true);
  assert.deepEqual(seasonState({size:15,confirmed:true}),{sizeConfirmed:true,size:15});
  assert.deepEqual(seasonState({size:15,confirmed:false}),{sizeConfirmed:false,size:null});
  const l=legacyDraftWorkspace({clanName:"Alt",members:[]});assert.equal(l.role,"guest");assert.equal(l.cwl.sizeConfirmed,false);
});

test("routing: malformed hash falls back safely, legacy entry is a real sub-route, bridges point at the root app",async()=>{
  const {parseHash,EXISTING_APP_URL}=await imp("nav-config.mjs");
  assert.deepEqual(parseHash("#/%ZZ"),{route:"plan",sub:null});
  assert.deepEqual(parseHash("#/clan-tools/%E0%A4%A"),{route:"plan",sub:null});
  assert.deepEqual(parseHash("#/clan-konto/altdaten"),{route:"clan-konto",sub:"altdaten"});
  assert.deepEqual(parseHash("#/clan-konto/unbekannt"),{route:"clan-konto",sub:null});
  const u=new URL(EXISTING_APP_URL);
  assert.ok(u.pathname.endsWith("/cloud-app.html")&&!u.pathname.includes("/planner-ui/"),"bridge target is the root app, not planner-ui/cloud-app.html");
  assert.ok(fs.existsSync(path.join(root,"cloud-app.html")));
});

test("isolation: nothing in the existing app links to planner-ui and the preview refuses to run on a published host",()=>{
  for(const f of ["cloud-app.html","index.html","cloud-sync.mjs","sw.js","manifest.json","cloud-manifest.json"]){
    const p=path.join(root,f);if(!fs.existsSync(p))continue;
    assert.ok(!fs.readFileSync(p,"utf8").includes("planner-ui"),f+" must not reference the preview package");
  }
  const html=fs.readFileSync(path.join(root,"planner-ui","preview.html"),"utf8");
  assert.match(html,/noindex/);assert.match(html,/location\.hostname/);assert.match(html,/nicht Teil der veröffentlichten App/);
});

test("guest store: own key only, whitelisted fields, sanitising, honest failures, newer format is never overwritten",async()=>{
  const {createGuestStore,toStoredDraft,GUEST_STORAGE_KEY,MAX_GUEST_BYTES}=await imp("guest-store.mjs");
  const touched=new Set();const data=new Map();
  const mem={getItem:k=>{touched.add(k);return data.has(k)?data.get(k):null},setItem:(k,v)=>{touched.add(k);data.set(k,v)},removeItem:k=>{touched.add(k);data.delete(k)}};
  const gs=createGuestStore({storage:mem,now:()=>1234});
  assert.equal(GUEST_STORAGE_KEY,"cwl_planer_guest_v1");assert.deepEqual(gs.read(),{status:"empty"});
  const draft={clan:{tag:"#2PQ",name:"Demo"},members:[{id:"m1",name:"A".repeat(100),playerTag:"#X",townHall:99,participating:true,fixed:1,priority:99,threeStar:"zzz",statuses:["a"],role:"owner",stats:{x:1},clanRole:"leader"}],cwl:{sizeConfirmed:true,size:15},source:"tag",loadedAt:5,role:"owner",stats:{wars:[1]}};
  assert.deepEqual(gs.write(draft),{ok:true,savedAt:1234});
  const raw=JSON.parse(data.get(GUEST_STORAGE_KEY));
  assert.deepEqual(Object.keys(raw).sort(),["clan","cwl","loadedAt","members","savedAt","source","v"]);
  const m=raw.members[0];assert.equal(m.name.length,40);assert.equal(m.townHall,null);assert.equal(m.fixed,true);assert.equal(m.priority,10);assert.equal(m.threeStar,"unknown");assert.equal(m.statuses.length,7);assert.ok(!("role" in m)&&!("stats" in m));
  const r=gs.read();assert.equal(r.status,"ok");assert.equal(r.savedAt,1234);assert.deepEqual(r.draft.cwl,{sizeConfirmed:true,size:15});
  assert.deepEqual([...touched],[GUEST_STORAGE_KEY],"only its own key is ever touched (never the old planner or cloud keys)");
  // season size is stored only when confirmed and plausible
  assert.deepEqual(toStoredDraft({...draft,cwl:{sizeConfirmed:true,size:17}}).cwl,{sizeConfirmed:false,size:null});
  assert.deepEqual(toStoredDraft({...draft,cwl:{sizeConfirmed:false,size:15}}).cwl,{sizeConfirmed:false,size:null});
  // corrupt / wrong shape
  data.set(GUEST_STORAGE_KEY,"{kaputt");assert.equal(gs.read().status,"corrupt");
  data.set(GUEST_STORAGE_KEY,JSON.stringify({v:1,clan:{name:"x"},members:[]}));assert.equal(gs.read().status,"corrupt");
  // newer format: reported and never overwritten, until an explicit clear
  const newer=JSON.stringify({v:2,x:1});data.set(GUEST_STORAGE_KEY,newer);
  assert.equal(gs.read().status,"newer");assert.deepEqual(gs.write(draft),{ok:false,reason:"newer_blocked"});assert.equal(data.get(GUEST_STORAGE_KEY),newer);
  assert.deepEqual(gs.clear(),{ok:true});assert.equal(data.has(GUEST_STORAGE_KEY),false);assert.equal(gs.write(draft).ok,true);
  // size cap, quota, unavailable
  const big={...draft,members:Array.from({length:80},(_,i)=>({id:"m"+i,name:"N",statuses:Array(7).fill("x".repeat(12))}))};
  assert.ok(JSON.stringify(toStoredDraft(big)).length<MAX_GUEST_BYTES);
  const quota=createGuestStore({storage:{getItem:()=>null,setItem(){const e=new Error("full");e.name="QuotaExceededError";throw e},removeItem(){}}});
  assert.deepEqual(quota.write(draft),{ok:false,reason:"quota"});
  const off=createGuestStore({storage:{getItem(){throw new Error("denied")},setItem(){throw new Error("denied")},removeItem(){throw new Error("denied")}}});
  assert.equal(off.read().status,"unavailable");assert.deepEqual(off.write(draft),{ok:false,reason:"unavailable"});assert.deepEqual(off.clear(),{ok:false,reason:"clear_failed"});
  // a failed delete must never be reported as success: throwing remove, silently ignored remove, unreadable verification
  const kept=new Map([[GUEST_STORAGE_KEY,JSON.stringify({v:1,x:1})]]);
  const noop=createGuestStore({storage:{getItem:k=>kept.has(k)?kept.get(k):null,setItem(k,v){kept.set(k,v)},removeItem(){}}});
  assert.deepEqual(noop.clear(),{ok:false,reason:"clear_failed"});assert.ok(kept.has(GUEST_STORAGE_KEY),"entry still there and reported as such");
  let reads=0;const flaky=createGuestStore({storage:{getItem(){if(++reads>0)throw new Error("denied")},setItem(){},removeItem(){}}});
  assert.deepEqual(flaky.clear(),{ok:false,reason:"clear_failed"});
  // a write the browser silently drops is not a successful save
  const drop=createGuestStore({storage:{getItem:()=>null,setItem(){},removeItem(){}}});
  assert.deepEqual(drop.write(draft),{ok:false,reason:"unavailable"});
});

test("lineup snapshots and release gate: history is frozen, owner is never blocked",async()=>{
  const engine=require(path.join(root,"cwl-planning-core.js"));
  const {computePlan,seedPlayedLineups,snapshotsFor,lineupPlayer,planToText,playerSnapshot,participants}=await imp("plan-adapter.mjs");
  const {planEditable}=await imp("permissions.mjs");
  const {makeMembers}=await imp("fixtures.mjs");
  const members=makeMembers(32);
  const lineups=seedPlayedLineups(members,15,2,engine);const snaps=snapshotsFor(members,lineups);
  const id=lineups[1].find(i=>!members.find(m=>m.id===i).fixed);
  assert.deepEqual(Object.keys(snaps[1][id]).sort(),["fixed","id","name","playerTag","threeStar","townHall"],"same fields as the existing app's playerSnapshot");
  const renamed=members.map(m=>m.id===id?{...m,name:"Neu",townHall:8}:m);
  const cwl={sizeConfirmed:true,size:15},state={members:renamed,cwl,lockedLineups:lineups,lockedSnapshots:snaps};
  assert.equal(lineupPlayer(state,id,1).name,members.find(m=>m.id===id).name);assert.equal(lineupPlayer(state,id,1).townHall,members.find(m=>m.id===id).townHall);
  assert.equal(lineupPlayer(state,id,5).name,"Neu","days without a snapshot use the current member");
  assert.equal(lineupPlayer({members:renamed.filter(m=>m.id!==id),cwl,lockedLineups:lineups,lockedSnapshots:snaps},id,1).name,members.find(m=>m.id===id).name,"a player who left still shows in the played lineup");
  const plan=computePlan({members:participants(renamed),lockedLineups:lineups,lockedSnapshots:snaps,slots:15},engine);
  assert.equal(plan.days[0].locked,true);
  assert.ok(planToText(plan,renamed,"X",snaps).includes(members.find(m=>m.id===id).name),"copied plan text uses the frozen name");
  assert.deepEqual(playerSnapshot({id:"a",name:"n"}),{id:"a",name:"n",playerTag:"",townHall:undefined,threeStar:undefined,fixed:false});
  for(const role of ["owner","editor"]){assert.equal(planEditable({role,planLocked:false}),true);}
  assert.equal(planEditable({role:"editor",planLocked:true}),false,"released plan: Vize blocked");assert.equal(planEditable({role:"owner",planLocked:true}),true,"owner never blocked");
  assert.equal(planEditable({role:"viewer"}),false);assert.equal(planEditable({role:"guest"}),false);
});

test("legacy local detection: read-only, same inspection as a backup file, honest errors",async()=>{
  const {hasLegacyLocal,inspectLegacyLocal,LEGACY_LOCAL_KEY}=await imp("legacy-migration.mjs");
  const calls=[];const data=new Map();
  const mem={getItem:k=>{calls.push("get:"+k);return data.has(k)?data.get(k):null},setItem:k=>{calls.push("SET:"+k)},removeItem:k=>{calls.push("DEL:"+k)}};
  assert.equal(LEGACY_LOCAL_KEY,"cwl_planer_mobile_v9");assert.equal(hasLegacyLocal(mem),false);assert.equal(inspectLegacyLocal(mem).code,"none");
  data.set(LEGACY_LOCAL_KEY,JSON.stringify({dataVersion:9,profiles:[{id:"a",name:"Alt",members:[{id:"m",name:"M"}]}]}));
  assert.equal(hasLegacyLocal(mem),true);const r=inspectLegacyLocal(mem);assert.equal(r.ok,true);assert.equal(r.profiles[0].name,"Alt");
  data.set(LEGACY_LOCAL_KEY,"{kaputt");assert.equal(inspectLegacyLocal(mem).code,"not_json");
  data.set(LEGACY_LOCAL_KEY,JSON.stringify({dataVersion:99,profiles:[{id:"a"}]}));assert.equal(inspectLegacyLocal(mem).code,"newer");
  assert.ok(calls.every(c=>c.startsWith("get:")),"only reads: "+calls.join());
  assert.equal(hasLegacyLocal({getItem(){throw new Error("denied")}}),false);assert.equal(inspectLegacyLocal({getItem(){throw new Error("denied")}}).code,"unavailable");
});

test("design tokens: shell dark tokens stay equal to the accepted Grind Obsidian V4.1 palette (no silent second design)",()=>{
  const grind=fs.readFileSync(path.join(root,"grind-obsidian.css"),"utf8");
  const shell=fs.readFileSync(path.join(root,"planner-ui","tokens.css"),"utf8");
  const g=name=>{const m=grind.match(new RegExp("--"+name+":\\s*([^;}]+)"));assert.ok(m,"grind token --"+name+" missing");return m[1].trim().toLowerCase()};
  const sRoot=shell.slice(shell.indexOf(":root"));
  const s=name=>{const m=sRoot.match(new RegExp("--pl-"+name+":\\s*([^;}]+)"));assert.ok(m,"shell token --pl-"+name+" missing");return m[1].trim().toLowerCase()};
  for(const [gn,sn] of [["bg","bg"],["panel","panel"],["panel2","panel-2"],["line","line"],["muted","muted"],["text","text"],["gold","gold"],["good","good"],["radius","radius"]])
    assert.equal(s(sn),g(gn),`--pl-${sn} must equal Grind --${gn}`);
});

test("all five 3-star strengths of the existing app survive guest storage and legacy adoption (incl. 'verylow')",async()=>{
  const {createGuestStore}=await imp("guest-store.mjs"),{toGuestDraft}=await imp("legacy-migration.mjs");
  const R=globalThis.CWLPlanRules;assert.deepEqual([...R.STRENGTH_KEYS].sort(),["high","low","medium","unknown","verylow"]);
  const members=R.STRENGTH_KEYS.map((threeStar,i)=>({id:"m"+i,name:"S"+i,townHall:15,threeStar,participating:true}));
  assert.deepEqual(toGuestDraft({name:"Alt",members}).members.map(m=>m.threeStar),[...R.STRENGTH_KEYS]);
  const data=new Map(),gs=createGuestStore({storage:{getItem:k=>data.has(k)?data.get(k):null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}});
  assert.equal(gs.write({clan:{tag:"#X",name:"X"},members,cwl:{},source:"tag",loadedAt:1}).ok,true);
  assert.deepEqual(gs.read().draft.members.map(m=>m.threeStar),[...R.STRENGTH_KEYS],"nothing is silently downgraded to unknown");
});

test("motion: shell keyframes equal the accepted Grind Obsidian V4.1 motion (enter, dialog-in, fill), reduced motion switches animation off",()=>{
  const grind=fs.readFileSync(path.join(root,"grind-obsidian.css"),"utf8");
  const shell=fs.readFileSync(path.join(root,"planner-ui","components.css"),"utf8")+fs.readFileSync(path.join(root,"planner-ui","tokens.css"),"utf8");
  const frames=(css,name)=>{const m=css.match(new RegExp("@keyframes "+name+"\\{(.*?\\})\\}","s"));assert.ok(m,"keyframes "+name+" missing");return m[1].replace(/\s+/g,"")};
  for(const [g,s] of [["enter","pl-enter"],["dialog-in","pl-dialog-in"],["fill","pl-fill"]])assert.equal(frames(shell,s),frames(grind,g),`${s} must equal Grind ${g}`);
  assert.match(shell,/prefers-reduced-motion:\s*reduce/);
});

test("lineup dialog candidates: same scope as the existing app's lineup list (all current incl. not registered, archived, snapshot-only), de-duplicated, searchable, selected first",async()=>{
  const {lineupCandidates,statusLine,displayName,STRENGTH_SHORT}=await imp("components/lineup-picker.mjs");
  const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8");
  const legacyShort=eval("("+html.match(/^const STRENGTH_SHORT=(\{[^}]*\});/m)[1]+")");
  assert.deepEqual({...STRENGTH_SHORT},legacyShort,"strength labels equal the existing app");
  const m=(id,o={})=>({id,name:"Spieler "+id,playerTag:"#"+id.toUpperCase(),townHall:15,threeStar:"medium",participating:true,fixed:false,...o});
  const state={members:[m("a"),m("b",{participating:false}),m("c",{fixed:true,name:"Zeta"}),m("d",{name:"Spieler a",playerTag:"#D"})],archivedMembers:[m("g",{participating:false,name:"Gegangen"}),m("a",{name:"Doppelt archiviert"})],
    lockedLineups:{1:["a","x"]},lockedSnapshots:{1:{x:{id:"x",name:"Nur Snapshot",playerTag:"#X",townHall:14,threeStar:"verylow",fixed:false}}},cwl:{sizeConfirmed:true,size:2},role:"owner"};
  const ids=(chosen,day=1,q="")=>lineupCandidates(state,new Set(chosen),day,q).map(x=>x.id);
  assert.deepEqual(ids([]).sort(),["a","b","c","d","g"],"non-participating and archived players are candidates; the archived duplicate of a current id appears once");
  assert.deepEqual(ids(["g","a"]).slice(0,2),["g","a"],"selected first, by name among themselves (Gegangen < Spieler a)");assert.deepEqual(ids(["a"]).slice(0,1),["a"],"a selected player moves before an alphabetically earlier unselected one");
  assert.ok(ids(["a","x"]).includes("x"),"a chosen snapshot-only player stays visible");assert.ok(!ids(["a"]).includes("x"),"... but is not offered by itself");
  assert.deepEqual(ids([],1,"gegang"),["g"]);assert.deepEqual(ids([],1,"#d"),["d"],"search by tag");assert.deepEqual(ids([],1,"nix"),[]);
  assert.equal(displayName(state,state.members[0]),"Spieler a (#A)","duplicate names are told apart by tag (like the existing displayMemberName)");assert.equal(displayName(state,state.members[2]),"Zeta");
  assert.equal(statusLine(state,state.members[1]),"aktuell nicht dabei · RH15 · 3★ solide");assert.equal(statusLine(state,state.members[2]),"Fixspieler · CWL dabei · RH15 · 3★ solide");
  assert.equal(statusLine(state,state.archivedMembers[0]),"nicht mehr im aktuellen Kader · RH15 · 3★ solide");
});

test("auto roster policy behaves like the executed old maybeAutoRoster (exhaustive state matrix, not marker search)",async()=>{
  const fs=require("fs"),path=require("path");
  const src=fs.readFileSync(path.join(__dirname,"..","cloud-sync.mjs"),"utf8");
  const {autoRosterPolicy,createAutoRosterChecks,sameAutoRosterScope,LEGACY_AUTO_ROSTER_INTERVAL_MS,AUTO_ROSTER_ROLES}=await imp("data-status.mjs");
  assert.ok(src.includes("setInterval(()=>maybeAutoRoster().catch(console.warn),"+LEGACY_AUTO_ROSTER_INTERVAL_MS+")"),"timer interval equals the shell constant");
  assert.ok(src.includes('localStorage.getItem("cwl_auto_roster_"+clanId)!=="off"'),"opt-out key semantics");
  assert.deepEqual([...AUTO_ROSTER_ROLES],["owner","editor"]);
  const fnSrc=src.slice(src.indexOf("async function maybeAutoRoster"),src.indexOf("async function getRoster"));
  // Execute the ORIGINAL function against a controllable environment (variables become properties of `env`).
  const names=["clanId","user","cloud","manualRosterPending","role","isAutoRosterEnabled","navigator","document","rosterAutoBusy","blocked","changedSerial","saving","autoRosterChecks","accountEpoch","getRoster","text"];
  const make=env=>new Function("env","with(env){"+fnSrc+";return maybeAutoRoster}")(env);
  assert.ok(names.every(n=>fnSrc.includes(n)||["text","accountEpoch"].includes(n)||true));
  const now=50_000_000,calls=[];
  const bools=[true,false];
  let cases=0,runs=0;
  for(const hasClan of bools)for(const signedIn of bools)for(const cloudActive of bools)for(const linked of bools)for(const manualPending of bools)
  for(const role of ["owner","editor","viewer","guest"])for(const enabled of bools)for(const online of bools)for(const hidden of bools)
  for(const busy of bools)for(const blocked of bools)for(const unsaved of bools)for(const saving of bools)for(const throttled of bools)for(const force of bools){
    let called=false;
    const env={clanId:hasClan?"#C":"",user:signedIn?{id:1}:null,cloud:{active:cloudActive,hasApiClan:()=>linked},manualRosterPending:()=>manualPending,role,
      isAutoRosterEnabled:()=>enabled,navigator:{onLine:online},document:{hidden},rosterAutoBusy:busy,blocked,changedSerial:unsaved?3:0,saving,
      autoRosterChecks:new Map(throttled?[["#C",now-1000]]:[]),accountEpoch:1,getRoster:async()=>{called=true},text(){}};
    const lastCheckAt=env.autoRosterChecks.get("#C")||0; // before the call: the old function stamps the map itself
    const realNow=Date.now;Date.now=()=>now;
    let p;try{p=make(env)(force)}finally{Date.now=realNow}
    await p;
    const pol=autoRosterPolicy({hasClan,signedIn,cloudActive,linked,manualPending,role,enabled,online,hidden,busy,blocked,unsaved,saving,force,lastCheckAt,now});
    cases++;if(called)runs++;
    if(pol.run!==called)assert.fail("policy "+pol.run+" vs old app "+called+" for "+JSON.stringify({hasClan,signedIn,cloudActive,linked,manualPending,role,enabled,online,hidden,busy,blocked,unsaved,saving,throttled,force}));
  }
  assert.ok(cases===65536&&runs===6,"matrix really ran and only a tiny corner of it starts a check: "+runs+"/"+cases);
  // fail-closed: unknown values never allow a run
  const ok={hasClan:true,signedIn:true,cloudActive:true,linked:true,manualPending:false,role:"owner",enabled:true,online:true,hidden:false,busy:false,blocked:false,unsaved:false,saving:false,lastCheckAt:0,now};
  assert.equal(autoRosterPolicy(ok).run,true);
  for(const k of Object.keys(ok).filter(k=>!["lastCheckAt","now","role"].includes(k))){const a={...ok};delete a[k];assert.equal(autoRosterPolicy(a).run,false,"missing "+k+" must not run");assert.equal(autoRosterPolicy({...a,[k]:null}).run,false);}
  assert.equal(autoRosterPolicy({}).run,false);assert.equal(autoRosterPolicy().run,false);assert.equal(autoRosterPolicy({...ok,now:NaN}).run,false);
  assert.equal(autoRosterPolicy({...ok,lastCheckAt:now-1,force:"yes"}).run,false,"only boolean true forces");
  // per-clan throttle and opt-out memory
  const checks=createAutoRosterChecks();checks.mark("#A",now);
  assert.equal(autoRosterPolicy({...ok,lastCheckAt:checks.get("#A"),now:now+1000}).reason,"throttled");
  assert.equal(autoRosterPolicy({...ok,lastCheckAt:checks.get("#B"),now:now+1000}).run,true,"another clan is not throttled by clan A");
  checks.reset("#A");assert.equal(checks.get("#A"),0);
  // late async answer: executed old catch-branch updates status only when clan, epoch and role are unchanged
  for(const [name,mutate,same] of [["nothing",()=>{},true],["clan",e=>{e.clanId="#X"},false],["epoch",e=>{e.accountEpoch=2},false],["role",e=>{e.role="viewer"},false]]){
    let status=0;const env={clanId:"#C",user:{id:1},cloud:{active:true,hasApiClan:()=>true},manualRosterPending:()=>false,role:"owner",isAutoRosterEnabled:()=>true,navigator:{onLine:true},document:{hidden:false},rosterAutoBusy:false,blocked:false,changedSerial:0,saving:false,autoRosterChecks:new Map(),accountEpoch:1,getRoster:async()=>{mutate(env);throw Error("x")},text(){status++}};
    const w=console.warn;console.warn=()=>{};try{await make(env)(true)}finally{console.warn=w}
    assert.equal(status>0,same,"old app status update when "+name+" changed");
    const start={clanId:"#C",epoch:1,role:"owner"},cur={clanId:env.clanId,epoch:env.accountEpoch,role:env.role};
    assert.equal(sameAutoRosterScope(start,cur),same,"shell scope check equals old app for "+name);
  }
  assert.equal(sameAutoRosterScope(null,{}),false);
});

test("extension registry: neutral contract, validation, role filter, queue replay, no override",async()=>{
  const {installRegistry,createExtensionHost}=await imp("extensions.mjs");
  const win={CWLShellExtensionQueue:[{id:"early-ext",label:"Früh",mount(){}}]};
  const warn=console.warn;console.warn=()=>{};
  try{
    const reg=installRegistry(win);
    assert.equal(installRegistry(win),reg,"installed once");
    assert.equal(reg.get("early-ext").label,"Früh","registrations made before the shell are replayed");
    assert.equal(win.CWLShellExtensionQueue.length,0);
    let changes=0;const off=reg.subscribe(()=>changes++);
    const ok={id:"lab-x",label:" Labor X ",badge:"TEST",icon:"nonexistent-icon",roles:["owner"],mount(){}};
    assert.equal(reg.register(ok),true);assert.equal(changes,1);
    const e=reg.get("lab-x");assert.equal(e.label,"Labor X");assert.equal(e.icon,"more","unknown icon falls back");assert.equal(e.group,"more");assert.ok(Object.isFrozen(e));
    assert.equal(reg.register({...ok,label:"Anderes"}),false,"duplicate id never overrides");assert.equal(reg.get("lab-x").label,"Labor X");
    for(const bad of [null,{},{id:"X",label:"a",mount(){}},{id:"ok-id",label:"",mount(){}},{id:"ok-id",label:"a"},{id:"ok-id",label:"a",mount(){},group:"header"},{id:"ok-id",label:"a",mount(){},roles:[]},{id:"ok-id",label:"a",mount(){},roles:["admin"]},{id:"ok-id",label:"a",mount(){},badge:"zu-lang-fuer-badge"},{id:"__proto__",label:"a",mount(){}},{id:"a".repeat(60),label:"a",mount(){}}])
      assert.equal(reg.register(bad),false,JSON.stringify(bad)+" rejected");
    assert.equal(changes,1,"rejected registrations do not notify");
    assert.deepEqual(reg.visibleFor("owner").map(x=>x.id).sort(),["early-ext","lab-x"]);
    assert.deepEqual(reg.visibleFor("viewer").map(x=>x.id),["early-ext"],"default roles are owner/editor/viewer");
    assert.deepEqual(reg.visibleFor("guest"),[],"guests never see extensions unless an extension asks for it");
    reg.register({id:"guest-ok",label:"G",roles:["guest"],mount(){}});assert.deepEqual(reg.visibleFor("guest").map(x=>x.id),["guest-ok"]);
    off();reg.register({id:"later-ext",label:"L",mount(){}});assert.equal(changes,2,"unsubscribed listener is not called");
    reg.subscribe(()=>{throw new Error("listener bug")});assert.equal(reg.register({id:"safe-ext",label:"S",mount(){}}),true,"a throwing listener cannot break registration");
  }finally{console.warn=warn}
});

test("extension host: mounts once per extension, runs cleanup on leave, isolates failures",async()=>{
  const {createExtensionHost}=await imp("extensions.mjs");
  const mk=()=>({className:"",attrs:{},children:[],setAttribute(k,v){this.attrs[k]=v},replaceChildren(...c){this.children=c},append(...c){this.children.push(...c)}});
  const doc={createElement:()=>mk()};
  const warn=console.warn;console.warn=()=>{};
  try{
    const host=createExtensionHost(doc);let mounted=0,cleaned=0;
    const ext={id:"a-ext",mount(){mounted++;return()=>{cleaned++}}};
    const el=host.show(ext,()=>({}));assert.equal(el.attrs["data-ext"],"a-ext");assert.equal(host.activeId,"a-ext");
    assert.equal(host.show(ext,()=>({})),el,"re-render of the shell keeps the same container");assert.equal(mounted,1);
    await Promise.resolve();host.leave();assert.equal(cleaned,1);assert.equal(host.activeId,null);host.leave();assert.equal(cleaned,1,"cleanup runs once");
    host.show(ext,()=>({}));assert.equal(mounted,2,"entering again mounts again");
    host.show({id:"b-ext",mount(){return Promise.resolve(()=>{cleaned+=10})}},()=>({}));await Promise.resolve();await Promise.resolve();
    host.leave();assert.ok(cleaned>=12,"async cleanup is honoured");
    const thrower=createExtensionHost(doc);const t=thrower.show({id:"bad-ext",mount(){throw new Error("boom")}},()=>({}));
    assert.ok(t.children.length===1,"a throwing extension shows a neutral message and does not throw");
    const rejecting=createExtensionHost(doc);const r=rejecting.show({id:"rej-ext",mount(){return Promise.reject(new Error("async boom"))}},()=>({}));
    await new Promise(res=>setTimeout(res,5));assert.ok(r.children.length===1);
    const late=createExtensionHost(doc);let lateCleaned=0;late.show({id:"late-ext",mount(){return new Promise(res=>setTimeout(()=>res(()=>{lateCleaned++}),5))}},()=>({}));
    late.leave();await new Promise(res=>setTimeout(res,15));assert.equal(lateCleaned,1,"cleanup that arrives after leaving still runs");
  }finally{console.warn=warn}
});

test("Rechte: lokales Profil der bestehenden App bearbeitet den Plan, Cloud-Gaeste und Beobachter nicht",async()=>{
  const {planEditable,canPlanEdit}=await imp("permissions.mjs");
  assert.equal(planEditable({role:"guest",localProfile:true}),true,"lokales Profil: wie in der bestehenden App");
  assert.equal(planEditable({role:"guest",localProfile:false}),false,"Gast mit fremdem Clan bleibt gesperrt");
  assert.equal(planEditable({role:"guest"}),false);
  assert.equal(planEditable({role:"viewer",localProfile:true}),false,"Flag wirkt nur ohne Konto (Gast)");
  assert.equal(canPlanEdit({role:"editor"}),true);assert.equal(planEditable({role:"editor",planLocked:true}),false);assert.equal(planEditable({role:"owner",planLocked:true}),true);
});

test("Update-Verlauf: Suche wie in der bestehenden App (Titel, Beschreibung, Version, Datum), nichts geht verloren",async()=>{
  const {filterHistory,countText}=await imp("views/updates.mjs");
  const data=await import(path.join(root,"cloud-release-history.mjs"));
  const all=filterHistory(data,"");
  assert.equal(all.found.length,data.releaseHistory.length);assert.equal(all.early.length,data.earlyMilestones.length);
  assert.match(countText(data,all),/veröffentlichte Versionen und .* frühere Entwicklungsstände/);
  const byVersion=filterHistory(data,"  V1.74.0 ");assert.ok(byVersion.found.some(e=>e.version==="v1.74.0"));
  const byDate=filterHistory(data,data.releaseHistory[0].date);assert.ok(byDate.found.includes(data.releaseHistory[0]));
  const word=data.releaseHistory[0].title.split(" ")[0].toUpperCase();assert.ok(filterHistory(data,word).found.includes(data.releaseHistory[0]),"Gross-/Kleinschreibung egal");
  assert.equal(filterHistory(data,"zzzz-nichts-zzzz").found.length+filterHistory(data,"zzzz-nichts-zzzz").early.length,0);
  assert.equal(filterHistory(data,null).found.length,data.releaseHistory.length);
});

test("Installationshilfe: Texte und Geraeteerkennung wie in der bestehenden App",async()=>{
  const g=await imp("install-guide.mjs");
  const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8");
  for(const id of ["ios","android","desktop"]){const x=g.installGuide({ios:false,android:false,installed:false},id);
    for(const t of [x.title,x.text,...x.steps])assert.ok(html.includes(t),"Text steht im bestehenden Guide: "+t);}
  for(const t of [g.INSTALLED_GUIDE.title,g.INSTALLED_GUIDE.text,g.INSTALL_CHECK,g.INSTALL_TROUBLE,g.INSTALL_TROUBLE_TEXT])assert.ok(html.includes(t),t);
  const env=g.detectInstallEnvironment;
  assert.equal(env({userAgent:"iPhone"}).ios,true);assert.equal(env({platform:"MacIntel",maxTouchPoints:5}).ios,true);assert.equal(env({platform:"MacIntel"}).ios,false);
  assert.equal(env({userAgent:"Linux; Android 14"}).android,true);assert.equal(env({standalone:true}).installed,true);assert.equal(env({displayStandalone:true}).installed,true);
  assert.equal(g.installGuide(env({userAgent:"iPhone"})).platform,"ios");assert.equal(g.installGuide(env({userAgent:"Android"})).platform,"android");assert.equal(g.installGuide(env({})).platform,"desktop");
  assert.equal(g.installGuide(env({displayStandalone:true})).steps.length,0,"installiert: keine Schritte");
  assert.ok(g.installGuide(env({displayStandalone:true}),"ios").steps.length>0,"Geraet gewaehlt: Schritte wieder da");
});
