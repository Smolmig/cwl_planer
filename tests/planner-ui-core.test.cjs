"use strict";
// Pure modules of the new app shell (planner-ui/). No browser. See docs/APP_SHELL_ARCHITECTURE.md.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const imp=name=>import(path.join(root,"planner-ui",name));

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
  assert.equal(can("guest","cloudSave"),false);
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
  assert.equal(manualRefreshPolicy({mode:"api",role:"owner",lastRefreshAt:now-60000,now}).allowed,false);
  assert.ok(manualRefreshPolicy({mode:"api",role:"owner",lastRefreshAt:now-60000,now}).retryInMs>0);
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
  const {createFixtureRosterSource,FIXTURE_TAGS,RosterError}=await imp("roster-source.mjs");
  const src=createFixtureRosterSource({delayMs:0,now:()=>1});
  const code=async tag=>src.load(tag).then(()=>"ok",e=>{assert.ok(e instanceof RosterError);return e.code});
  assert.equal(await code(""),"invalid_tag");assert.equal(await code("#ZZZZ"),"invalid_tag");assert.equal(await code("#2P"+"Q".repeat(20)),"invalid_tag");
  assert.equal(await code("#LQ8"),"not_found");assert.equal(await code(FIXTURE_TAGS.rateLimited),"rate_limited");assert.equal(await code(FIXTURE_TAGS.network),"network");
  const ok=await src.load("2pq");
  assert.equal(ok.clan.tag,"#2PQ");assert.equal(ok.members.length,32);assert.equal(ok.loadedAt,1);
  assert.doesNotMatch(fs.readFileSync(path.join(root,"planner-ui","roster-source.mjs"),"utf8"),/fetch\(|XMLHttpRequest|WebSocket/);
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
  const locked=computePlan({members,slots:15,playedDays:[1],lockedLineups:{1:p.days[0].lineup}},engine);
  assert.equal(locked.days[0].locked,true);assert.deepEqual(locked.days[0].lineup,p.days[0].lineup);
  assert.match(planToText(p,members,"Demo"),/Tag 1: .*Morgenstern/);
  const few=computePlan({members:members.slice(0,10),slots:15},engine);
  assert.ok(["ok","error"].includes(few.status));
});

test("stats adapter: unknown stays unknown, series has no invented zeros",async()=>{
  const {buildOverview,weeklyHitRate}=await imp("stats-adapter.mjs");
  const {makeMembers,makeWarHistory}=await imp("fixtures.mjs");
  const d=makeWarHistory(makeMembers(32));
  const o=buildOverview(d);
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
