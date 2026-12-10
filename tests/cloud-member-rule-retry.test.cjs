"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const core=require("../cwl-planning-core.js");
const load=()=>import("../cloud-member-rule-retry.mjs");
const copy=v=>JSON.parse(JSON.stringify(v));
const now=Date.parse("2026-12-03T15:00:00Z");
const member=i=>({id:"m"+i,name:"Player "+i,playerTag:"#2P"+("0289PYLQGRJCUV"[Math.floor(i/14)])+("0289PYLQGRJCUV"[i%14]),participating:true,fixed:false,targetDays:null,rotationWeight:"balanced",statuses:Array(7).fill("auto"),townHall:19});
function fixture({started=false,locked=false,role="owner",count=19}={}){
 const members=Array.from({length:count},(_,i)=>member(i));
 const scope={clanId:"clan-1",clanTag:"#2PQ",actor:"u",role,cycleId:"cycle",season:"2026-12",locked};
 const round={day:1,available:true,warTag:"#2PR",state:started?"inWar":"preparation",teamSize:15,startTime:started?"20261203T140000.000Z":"20261203T220000.000Z",endTime:"20261204T220000.000Z",clan:{tag:scope.clanTag,members:members.slice(0,15).map(m=>({tag:m.playerTag,name:m.name,townHallLevel:19,attacks:[]}))},opponent:{tag:"#2PV",members:[]}};
 const payload={ok:true,active:true,clanTag:scope.clanTag,season:scope.season,warCount:7,rounds:[round,...Array.from({length:6},(_,i)=>({day:i+2,available:false}))]};
 const base={id:"p",config:{slots:15,days:7},members,archivedMembers:[],locks:Array.from({length:7},()=>({locked:false,lineup:[]})),cwlLive:{clanTag:scope.clanTag,season:scope.season,rounds:copy(payload.rounds),warCount:7}};
 const local=copy(base),remote=copy(base);
 local.members[0].statuses[2]="out";remote.members[1].statuses[3]="out";
 const state={current:true,reads:0,observations:0,writes:0,acknowledgements:0,dbRevision:5,db:remote};
 const args={scope,baseRevision:4,rawBase:copy(base),base,local,core,clock:()=>now,
  isCurrent:()=>state.current,
  readLatest:async()=>{state.reads++;return {scope:copy(scope),revision:state.dbRevision,profile:copy(state.db)}},
  readObservation:async()=>{state.observations++;return {payload:copy(payload),observedAt:now}},
  commitChecked:async req=>{
   state.acknowledgements++;
   if(req.expectedRevision!==state.dbRevision)return {ok:false,written:false};
   assert.deepEqual(req.scope,scope);assert.deepEqual(req.expectedProfile,state.db);
   if(req.requiresWrite){state.db=copy(req.profile);state.dbRevision++;state.writes++}
   return {ok:true,revision:state.dbRevision,written:req.requiresWrite};
  }};
 return {args,state,scope,base,local,remote,payload};
}
test("checked retry uses one exact CAS and combines both disjoint changes",async()=>{
 const {retryMemberRuleConflict}=await load(),f=fixture();
 const r=await retryMemberRuleConflict(f.args);
 assert.equal(r.ok,true);assert.equal(r.revision,6);assert.equal(r.mayHydrate,true);
 assert.equal(f.state.writes,1);assert.equal(f.state.reads,1);assert.equal(f.state.observations,1);
 assert.equal(f.state.db.members[0].statuses[2],"out");assert.equal(f.state.db.members[1].statuses[3],"out");
 assert.equal(f.local.members[1].statuses[3],"auto");
});
test("identical change acknowledges latest revision without bumping it",async()=>{
 const {retryMemberRuleConflict}=await load(),f=fixture();
 f.remote.members[0].statuses[2]="out";
 const r=await retryMemberRuleConflict(f.args);
 assert.equal(r.ok,true);assert.equal(r.written,false);assert.equal(r.revision,5);
 assert.equal(f.state.writes,0);assert.equal(f.state.acknowledgements,1);
});
test("viewer, locked editor, role changes and changed cycle never commit",async()=>{
 const {retryMemberRuleConflict}=await load();
 for(const opt of [{role:"viewer"},{role:"editor",locked:true}]){
  const f=fixture(opt);assert.equal((await retryMemberRuleConflict(f.args)).ok,false);
  assert.equal(f.state.reads,0);assert.equal(f.state.writes,0);
 }
 for(const change of [{role:"viewer"},{locked:true},{cycleId:"next"},{season:"2027-01"},{actor:"another"}]){
  const f=fixture();f.args.readLatest=async()=>({scope:{...f.scope,...change},revision:5,profile:f.remote});
  assert.equal((await retryMemberRuleConflict(f.args)).reason,"remote_scope_changed");
  assert.equal(f.state.acknowledgements,0);
 }
});
test("stale phase, new opponent, imminent battle or changed actual roster blocks retry",async()=>{
 const {retryMemberRuleConflict}=await load();
 for(const change of [f=>{f.payload.rounds[0].state="inWar"},f=>{f.payload.rounds[0].startTime="20261203T150020.000Z"},f=>{f.payload.rounds[0].clan.members[0].tag=f.base.members[18].playerTag},f=>{f.payload.rounds[0].warTag="#2PV"},f=>{f.payload.pending=true}]){
  const f=fixture();change(f);assert.equal((await retryMemberRuleConflict(f.args)).ok,false);assert.equal(f.state.acknowledgements,0);
 }
 const f=fixture();f.args.readObservation=async()=>({payload:f.payload,observedAt:now-15001});
 assert.equal((await retryMemberRuleConflict(f.args)).reason,"fresh_phase_required");assert.equal(f.state.acknowledgements,0);
});
test("started war is fixed to actual roster, even without historical lock",async()=>{
 const {validateMergedMemberPlan,retryMemberRuleConflict}=await load(),f=fixture({started:true});
 const result=validateMergedMemberPlan({profile:f.base,scope:f.scope,observation:{payload:f.payload,observedAt:now},core,now});
 assert.equal(result.ok,true);assert.equal(result.locks[0].locked,true);
 assert.deepEqual(result.plan.dayPlans[0].lineup,f.base.members.slice(0,15).map(m=>m.id));
 assert.equal(f.base.locks[0].locked,false);
 f.local.members[0].statuses[0]="out";assert.equal((await retryMemberRuleConflict(f.args)).ok,false);
 assert.equal(f.state.acknowledgements,0);
});
test("both changes individually valid but combined capacity insufficient: never commit",async()=>{
 const {retryMemberRuleConflict}=await load(),f=fixture({count:16});
 f.local.members[0].statuses=Array(7).fill("auto");f.local.members[0].statuses[0]="out";
 f.remote.members[1].statuses=Array(7).fill("auto");f.remote.members[1].statuses[0]="out";
 const r=await retryMemberRuleConflict(f.args);
 assert.equal(r.reason,"combined_plan_invalid");assert.equal(f.state.acknowledgements,0);
});
test("new local changes during read stop retry; changes during commit forbid hydration",async()=>{
 const {retryMemberRuleConflict}=await load();let f=fixture(),read=f.args.readLatest;
 f.args.readLatest=async s=>{const r=await read(s);f.state.current=false;return r};
 assert.equal((await retryMemberRuleConflict(f.args)).reason,"local_context_changed");assert.equal(f.state.acknowledgements,0);
 f=fixture();const commit=f.args.commitChecked;
 f.args.commitChecked=async req=>{const r=await commit(req);f.state.current=false;return r};
 const r=await retryMemberRuleConflict(f.args);assert.equal(r.ok,true);assert.equal(r.mayHydrate,false);assert.equal(f.state.writes,1);
});
test("third writer or invalid acknowledgement never loops or declares success",async()=>{
 const {retryMemberRuleConflict}=await load();
 for(const response of [{ok:false,written:false},{ok:false},{ok:true,revision:7,written:true},{ok:true,revision:6,written:false},null]){
  const f=fixture();let calls=0;
  f.args.commitChecked=async()=>{calls++;return response};
  const r=await retryMemberRuleConflict(f.args);assert.equal(r.reason,response?.ok===false&&response.written===false?"checked_commit_rejected":"commit_outcome_unknown");
  if(r.reason==="commit_outcome_unknown")assert.equal(r.mustReadLatest,true);
  assert.equal(calls,1);
 }
});

test("lost acknowledgement after commit requires read-first recovery, never a blind second write",async()=>{
 const {retryMemberRuleConflict}=await load(),f=fixture(),commit=f.args.commitChecked;
 f.args.commitChecked=async req=>{await commit(req);throw Error("connection lost")};
 const r=await retryMemberRuleConflict(f.args);
 assert.equal(r.ok,false);assert.equal(r.reason,"commit_outcome_unknown");assert.equal(r.mustReadLatest,true);
 assert.equal(f.state.writes,1);assert.equal(f.state.acknowledgements,1);
});
test("local intent is captured before awaits; the adapter cannot accidentally replace the pending snapshot",async()=>{
 const {retryMemberRuleConflict}=await load(),f=fixture(),read=f.args.readLatest;
 f.args.readLatest=async s=>{const result=await read(s);f.local.members[0].statuses[2]="must";return result};
 const r=await retryMemberRuleConflict(f.args);
 assert.equal(r.ok,true);assert.equal(f.state.db.members[0].statuses[2],"out");
});

test("missing acknowledgement after a real write requires read-first recovery",async()=>{
 const {retryMemberRuleConflict}=await load(),f=fixture(),commit=f.args.commitChecked;
 f.args.commitChecked=async req=>{await commit(req);return null};
 const r=await retryMemberRuleConflict(f.args);
 assert.equal(r.reason,"commit_outcome_unknown");assert.equal(r.mustReadLatest,true);
 assert.equal(f.state.writes,1);assert.equal(f.state.acknowledgements,1);
});
test("changed war end time or phase boundary during validation blocks commit",async()=>{
 const {retryMemberRuleConflict}=await load();let f=fixture();
 f.payload.rounds[0].endTime="20261204T210000.000Z";
 assert.equal((await retryMemberRuleConflict(f.args)).ok,false);assert.equal(f.state.acknowledgements,0);
 f=fixture();const start="20261203T150035.000Z";
 for(const p of [f.base,f.local,f.remote,f.args.rawBase])p.cwlLive.rounds[0].startTime=start;
 f.payload.rounds[0].startTime=start;
 let calls=0;f.args.clock=()=>now+(calls++?6000:0);
 assert.equal((await retryMemberRuleConflict(f.args)).reason,"phase_or_format_changed");assert.equal(f.state.acknowledgements,0);
});

const loadGuard=()=>import("../cloud-member-rule-server-guard.mjs");
function serverFixture(){
 const f=fixture(),profile=copy(f.remote);
 profile.members[0].statuses[2]="out";
 const req={scope:copy(f.scope),expectedRevision:5,expectedProfile:copy(f.remote),profile,requiresWrite:true,observedAt:now};
 const server={writes:0,reads:0,observations:0,calls:0,revision:5,profile:copy(f.remote),scope:copy(f.scope)};
 const args={request:req,authenticatedActor:f.scope.actor,core,clock:()=>now,
  readAuthorized:async()=>{server.reads++;return {scope:copy(server.scope),revision:server.revision,profile:copy(server.profile)}},
  observeClash:async()=>{server.observations++;return {payload:copy(f.payload),observedAt:now}},
  atomicCommit:async v=>{
   server.calls++;
   if(v.expectedRevision!==server.revision||JSON.stringify(v.scope)!==JSON.stringify(server.scope)||
    JSON.stringify(v.expectedProfile)!==JSON.stringify(server.profile)||v.validUntil<=now)return {ok:false,written:false};
   if(v.requiresWrite){server.profile=copy(v.profile);server.revision++;server.writes++}
   return {ok:true,revision:server.revision,written:v.requiresWrite};
  }};
 return {f,req,server,args};
}
test("server guard reconstructs candidate and uses independent observation and exact transaction contract",async()=>{
 const {checkMemberRuleCommit}=await loadGuard(),s=serverFixture();
 s.req.observedAt=now+1e9; // never trust client observation timestamp
 const result=await checkMemberRuleCommit(s.args);
 assert.deepEqual(result,{ok:true,written:true,revision:6});
 assert.equal(s.server.observations,1);assert.equal(s.server.writes,1);
 assert.equal(s.server.profile.members[0].statuses[2],"out");
 assert.equal(s.server.profile.members[1].statuses[3],"out");
});
test("server guard rejects impersonation, viewer, stale revision, or changed lock before observing",async()=>{
 const {checkMemberRuleCommit}=await loadGuard();
 for(const modify of [s=>s.args.authenticatedActor="other",s=>s.server.scope.role="viewer",s=>s.server.scope.locked=true,s=>s.server.revision++,
  s=>s.req.expectedProfile.members[0].name="forged"]){
  const s=serverFixture();modify(s);assert.equal((await checkMemberRuleCommit(s.args)).ok,false);
  assert.equal(s.server.observations,0);assert.equal(s.server.calls,0);
 }
});
test("server guard rejects injected profile or metadata changes and false idempotence",async()=>{
 const {checkMemberRuleCommit}=await loadGuard();
 for(const modify of [s=>s.req.profile.config.slots=30,s=>s.req.profile.members[0].name="forged",
  s=>s.req.profile.updatedAt="forged",s=>s.req.requiresWrite=false,s=>s.req.profile.locks[0].locked=true]){
  const s=serverFixture();modify(s);assert.equal((await checkMemberRuleCommit(s.args)).ok,false);
  assert.equal(s.server.calls,0);
 }
});
test("server guard confirms no-op without revision bump",async()=>{
 const {checkMemberRuleCommit}=await loadGuard(),s=serverFixture();
 s.req.profile=copy(s.req.expectedProfile);s.req.requiresWrite=false;
 assert.deepEqual(await checkMemberRuleCommit(s.args),{ok:true,written:false,revision:5});
 assert.equal(s.server.writes,0);assert.equal(s.server.calls,1);
});
test("server guard rejects stale authoritative observation and role change at atomic commit",async()=>{
 const {checkMemberRuleCommit}=await loadGuard();let s=serverFixture();
 s.args.observeClash=async()=>({payload:s.f.payload,observedAt:now-15001});
 assert.equal((await checkMemberRuleCommit(s.args)).reason,"fresh_phase_required");assert.equal(s.server.calls,0);
 s=serverFixture();const commit=s.args.atomicCommit;
 s.args.atomicCommit=async req=>{s.server.scope.role="viewer";return commit(req)};
 assert.equal((await checkMemberRuleCommit(s.args)).reason,"atomic_rejection");assert.equal(s.server.writes,0);
});
test("server guard treats lost or malformed receipt as unknown after commit",async()=>{
 const {checkMemberRuleCommit}=await loadGuard(),s=serverFixture(),commit=s.args.atomicCommit;
 s.args.atomicCommit=async req=>{await commit(req);return null};
 const result=await checkMemberRuleCommit(s.args);
 assert.equal(result.reason,"commit_outcome_unknown");assert.equal(result.mustReadLatest,true);assert.equal(s.server.writes,1);
});


const loadEdge=()=>import("../supabase/functions/coc-member-rule-commit/member-rule-commit-handler.mjs");
function edgeFixture(){
 const s=serverFixture(),actor="11111111-1111-4111-8111-111111111111",clan="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",cycle="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
 Object.assign(s.req.scope,{actor,clanId:clan,cycleId:cycle});s.server.scope=copy(s.req.scope);
 const token="Bearer fake.valid.jwt",clans=[s.req.scope.clanTag,"#2PV","#2PG","#2PL","#2PC","#2PJ","#2PY","#2PU"];
 const tags=["#2PR","#3P0","#3P2","#3P8"];
 const group={season:"2026-12-01",state:"inWar",clans:clans.map(tag=>({tag})),
  rounds:[{warTags:tags},...Array.from({length:6},()=>({warTags:Array(4).fill("#0")}))]};
 const own=s.f.payload.rounds[0],players=s.f.base.members.slice(0,15).map(m=>({tag:m.playerTag}));
 const wars=Object.fromEntries(tags.map((t,i)=>[t,{state:"preparation",teamSize:15,startTime:own.startTime,endTime:own.endTime,
  clan:{tag:clans[i*2],members:players},opponent:{tag:clans[i*2+1],members:players}}]));
 // API war tags use only the official alphabet (no digit 3).
 for(let i=1;i<tags.length;i++){const old=tags[i],next="#8P"+["0","2","8"][i-1];tags[i]=next;wars[next]=wars[old];delete wars[old]}
 let issued=null,redeemed=0,gameReads=0,authReads=0,disabled=false,loseReceipt=false;
 const ticket="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
 const settings=()=>({enabled:!disabled,url:"https://synthetic.invalid",anonKey:"anon",serviceKey:"service",gameKey:"game"});
 const fetchImpl=async(url,opt)=>{
  const u=new URL(url),p=u.pathname,h=opt.headers,body=opt.body?JSON.parse(opt.body):null;
  if(u.hostname==="cocproxy.royaleapi.dev"){
   assert.equal(h.Authorization,"Bearer game");gameReads++;
   if(p.includes("/leaguegroup"))return Response.json(group);
   return Response.json(wars[decodeURIComponent(p.split("/").pop())]??null);
  }
  assert.equal(u.hostname,"synthetic.invalid");
  if(p==="/auth/v1/user"){assert.equal(h.Authorization,token);assert.equal(h.apikey,"anon");authReads++;return Response.json({id:actor})}
  if(p.endsWith("/cwl_issue_member_rule_ticket")){
   assert.equal(h.Authorization,"Bearer service");assert.equal(h.apikey,"service");
   issued=body;return Response.json(ticket)
  }
  if(p.endsWith("/cwl_redeem_member_rule_ticket")){
   assert.equal(h.Authorization,token);assert.equal(h.apikey,"anon");assert.deepEqual(body,{p_ticket:ticket});
   redeemed++;if(loseReceipt)throw Error("lost");return Response.json({ok:true,written:issued.p_write,revision:issued.p_revision+(issued.p_write?1:0)});
  }
  assert.equal(h.Authorization,token);assert.equal(h.apikey,"anon");
  if(p.endsWith("/cwl_clan_memberships"))return Response.json([{role:s.server.scope.role}]);
  if(p.endsWith("/cwl_clans"))return Response.json([{clash_tag:s.req.scope.clanTag,owner_user_id:actor}]);
  if(p.endsWith("/cwl_plan_review_state"))return Response.json([{cycle_id:cycle,season:s.req.scope.season,locked:s.server.scope.locked}]);
  if(p.endsWith("/cwl_cloud_profiles"))return Response.json([{revision:s.server.revision,profile_json:s.server.profile}]);
  throw Error("unexpected request");
 };
 return {s,group,wars,settings,fetchImpl,actor,token,counts:()=>({issued,redeemed,gameReads,authReads}),disable:()=>disabled=true,lose:()=>loseReceipt=true,
  run:async()=>{const {createMemberRuleCommitHandler}=await loadEdge();return createMemberRuleCommitHandler({settings,fetchImpl,core,clock:()=>now}).fetch(new Request("https://synthetic.invalid/commit",{method:"POST",headers:{authorization:token,"content-type":"application/json"},body:JSON.stringify(s.req)}))}};
}
test("Edge adapter uses verified user for reads/redemption and trusted service for issuance only",async()=>{
 const f=edgeFixture(),r=await f.run(),data=await r.json();assert.equal(r.status,200);assert.deepEqual(data,{ok:true,written:true,revision:6});
 const c=f.counts();assert.equal(c.authReads,1);assert.equal(c.gameReads,5);assert.equal(c.redeemed,1);
 assert.equal(c.issued.p_actor,f.actor);assert.equal(c.issued.p_revision,5);
 assert.equal(c.issued.p_candidate.members[0].statuses[2],"out");assert.equal(c.issued.p_candidate.members[1].statuses[3],"out");
 assert.equal(c.issued.p_until,new Date(now+15000).toISOString());
 assert.equal(JSON.stringify(data).includes("cccccccc"),false,"never disclose ticket");
});
test("Edge adapter is disabled by default and rejects spoofed actor, stale profile and missing/partial live evidence",async()=>{
 for(const change of [f=>f.disable(),f=>f.s.req.scope.actor="99999999-9999-4999-8999-999999999999",f=>f.s.server.revision++,
  f=>f.s.server.scope.role="viewer",f=>f.group.rounds[0].warTags[1]="#0",f=>delete f.wars[f.group.rounds[0].warTags[1]]]){
  const f=edgeFixture();change(f);const data=await (await f.run()).json();assert.equal(data.ok,false);assert.equal(data.written,false);
  assert.equal(f.counts().issued,null);assert.equal(f.counts().redeemed,0);
 }
});
test("Edge adapter preserves unknown commit outcome after a lost redemption response",async()=>{
 const f=edgeFixture();f.lose();const data=await (await f.run()).json();
 assert.equal(data.reason,"commit_outcome_unknown");assert.equal(data.mustReadLatest,true);assert.equal(f.counts().redeemed,1);
});
test("five-war validation accepts explicitly unavailable padding only",async()=>{
 const {validateMergedMemberPlan}=await load(),f=fixture();
 f.base.config.days=5;f.base.cwlLive.warCount=5;f.payload.warCount=5;f.payload.rounds=f.payload.rounds.slice(0,5);
 assert.equal(validateMergedMemberPlan({profile:f.base,scope:f.scope,observation:{payload:f.payload,observedAt:now},core,now}).ok,true);
 f.base.cwlLive.rounds[5]={...f.base.cwlLive.rounds[0],day:6};
 assert.equal(validateMergedMemberPlan({profile:f.base,scope:f.scope,observation:{payload:f.payload,observedAt:now},core,now}).ok,false);
});

test("Edge accepts a single official unreleased-round sentinel without guessing future matchups",async()=>{
 const f=edgeFixture();f.group.rounds.slice(1).forEach(r=>r.warTags=["#0"]);
 assert.deepEqual(await (await f.run()).json(),{ok:true,written:true,revision:6});
});


// Execute the actual cloud-sync save and read adapters with two distinct
// client/server profiles. Only network I/O and DOM operations are injected.
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const cloudSource=fs.readFileSync(path.join(__dirname,"..","cloud-sync.mjs"),"utf8");
const saveSource=cloudSource.slice(cloudSource.indexOf("function memberRuleMergeScope()"),cloudSource.indexOf("async function applyVerifiedPause("))
 .replaceAll('import("./cloud-member-rule-retry.mjs?v=1.52.0")',"loadRetry()");
function saveFixture({identical=false,normal=false}={}){
 const f=fixture(),scope=f.scope,base=copy(f.base),local=copy(f.local);
 const remote=normal?copy(base):copy(f.remote);
 if(identical)remote.members[0].statuses[2]="out";
 const server={profile:remote,revision:normal?4:5,role:scope.role,locked:scope.locked};
 const state={profile:local,updates:0,checked:0,reads:0,hydrates:0,toasts:[],feedback:[],timers:[],focus:false,errors:[],beforeCommit:null,afterCommit:null,lose:false};
 const sb={from(table){
  const filters={};let write=null,columns="";
  const query={eq(k,v){filters[k]=v;return query},
   update(body){write=body;state.updates++;return query},
   select(v){columns=v;if(write)return Promise.resolve(filters.revision===server.revision?(
    server.profile=copy(write.profile_json),server.revision++,{data:[{revision:server.revision}],error:null}):{data:[],error:null});return query},
   async maybeSingle(){
    state.reads++;assert.equal(filters.clan_id||filters.id,scope.clanId);
    if(table==="cwl_clan_memberships")return {data:{role:server.role}};
    if(table==="cwl_clans")return {data:{clash_tag:scope.clanTag,owner_user_id:scope.actor}};
    if(table==="cwl_plan_review_state")return {data:{cycle_id:scope.cycleId,season:scope.season,locked:server.locked}};
    if(table==="cwl_cloud_profiles")return {data:{revision:server.revision,profile_json:copy(server.profile)}};
    throw Error("unexpected table "+table+" "+columns);
   }};
  return query;
 },functions:{async invoke(name,{body}){
  assert.equal(name,"coc-member-rule-commit");state.checked++;assert.equal(body.observedAt,null);
  if(state.beforeCommit)await state.beforeCommit();
  const {checkMemberRuleCommit}=await loadGuard();
  const data=await checkMemberRuleCommit({request:body,authenticatedActor:scope.actor,core,clock:()=>now,
   readAuthorized:async()=>({scope:{...scope,role:server.role,locked:server.locked},revision:server.revision,profile:copy(server.profile)}),
   observeClash:async()=>({payload:copy(f.payload),observedAt:now}),
   atomicCommit:async v=>{
    if(v.expectedRevision!==server.revision)return {ok:false,written:false};
    if(v.requiresWrite){server.profile=copy(v.profile);server.revision++}
    return {ok:true,written:v.requiresWrite,revision:server.revision};
   }});
  if(state.afterCommit)await state.afterCommit();
  return state.lose?{error:Error("network"),data:null}:{data,error:null};
 }}};
 const ctx=vm.createContext({cloud:{active:true},user:{id:scope.actor},clanId:scope.clanId,clans:[{id:scope.clanId,clash_tag:scope.clanTag}],role:scope.role,
  planReview:{cycle_id:scope.cycleId,season:scope.season,locked:scope.locked},revision:4,lastSerial:JSON.stringify(base),rawSavedProfile:copy(base),
  changedSerial:JSON.stringify(local),accountEpoch:1,saving:false,blocked:false,hydrating:false,remotePending:false,lastNotifiedRevision:0,debounce:null,
  navigator:{onLine:true},currentSeason:()=>scope.season,manualRosterPending:()=>false,planIsLocked:()=>server.locked,editingDialog:()=>state.focus,
  status:s=>state.feedback.push(s),text:(_id,s)=>state.feedback.push(s),error:e=>state.errors.push(e.message),
  storage:{getProfile:()=>state.profile,normalize:p=>copy(p),switchToCloud:p=>{state.hydrates++;state.profile=copy(p)},updateStrategicActivity:()=>{}},
  live:{refreshAfterProfileChange:()=>{}},loadPlanReview:async()=>{},audit:async()=>{},pollPendingAutomaticAssignment:()=>{},renderPlanReview:()=>{},
  showChangeToast:(...args)=>state.toasts.push(args),hideChangeToast:()=>{},setTimeout:fn=>{state.timers.push(fn);return state.timers.length},
  sb,loadRetry:load,console});
 vm.runInContext(saveSource,ctx);
 const run=known=>vm.runInContext(known===undefined?"writeCloud()":"writeCloud({knownRemoteRevision:"+known+"})",ctx);
 return {f,server,state,ctx,run};
}
test("actual save adapter resolves stale CAS via checked endpoint without second ordinary update or toast",async()=>{
 const x=saveFixture();await x.run();
 assert.equal(x.state.updates,1);assert.equal(x.state.checked,1);assert.equal(x.server.revision,6);assert.equal(x.ctx.revision,6);
 assert.equal(x.state.profile.members[0].statuses[2],"out");assert.equal(x.state.profile.members[1].statuses[3],"out");
 assert.equal(x.ctx.changedSerial,null);assert.equal(x.ctx.blocked,false);assert.equal(x.state.toasts.length,0);assert.equal(x.state.hydrates,1);
 assert.deepEqual(copy(x.ctx.rawSavedProfile),x.server.profile);assert.equal(x.ctx.lastSerial,JSON.stringify(x.state.profile));
});
test("known remote revision skips stale ordinary update; matching edits confirm without new revision",async()=>{
 const x=saveFixture({identical:true});await x.run(5);
 assert.equal(x.state.updates,0);assert.equal(x.state.checked,1);assert.equal(x.server.revision,5);assert.equal(x.ctx.revision,5);
 assert.equal(x.state.hydrates,1);assert.equal(x.state.toasts.length,0);assert.equal(x.ctx.changedSerial,null);
});
test("normal uncontested save uses the existing CAS only",async()=>{
 const x=saveFixture({normal:true});await x.run();
 assert.equal(x.state.updates,1);assert.equal(x.state.checked,0);assert.equal(x.server.revision,5);assert.equal(x.ctx.changedSerial,null);
 assert.equal(x.state.hydrates,0);assert.equal(x.state.toasts.length,0);
});
test("real member-field conflict shows player, day and values; no server write",async()=>{
 const x=saveFixture();x.server.profile.members[0].statuses[2]="must";
 await x.run(5);
 assert.equal(x.state.checked,0);assert.equal(x.state.updates,0);assert.equal(x.server.revision,5);
 assert.equal(x.ctx.blocked,true);assert.equal(x.state.hydrates,0);assert.match(x.state.toasts[0][0],/Player 0.*Tag 3.*Du RAUS, Cloud MUSS/);
 assert.equal(x.state.profile.members[0].statuses[2],"out");
});
test("new independent draft during confirmed checked write is combined once, with no popup",async()=>{
 const x=saveFixture();x.state.afterCommit=()=>{x.state.afterCommit=null;x.state.profile.members[2].statuses[4]="out";x.ctx.changedSerial=JSON.stringify(x.state.profile)};
 await x.run(5);assert.equal(x.server.revision,7);assert.equal(x.ctx.revision,7);assert.equal(x.ctx.blocked,false);assert.equal(x.state.hydrates,1);
 assert.equal(x.state.checked,2);assert.equal(x.state.updates,0);assert.equal(x.state.toasts.length,0);
 assert.equal(x.state.profile.members[0].statuses[2],"out");assert.equal(x.state.profile.members[1].statuses[3],"out");
 assert.equal(x.state.profile.members[2].statuses[4],"out");assert.equal(x.state.timers.length,0);
});
test("reverting first change while waiting still saves the new intent and preserves the other user",async()=>{
 const x=saveFixture();x.state.afterCommit=()=>{x.state.afterCommit=null;x.state.profile.members[0].statuses[2]="auto";x.ctx.changedSerial=null};
 await x.run(5);assert.equal(x.server.revision,7);assert.equal(x.state.checked,2);assert.equal(x.ctx.blocked,false);
 assert.equal(x.server.profile.members[0].statuses[2],"auto");assert.equal(x.server.profile.members[1].statuses[3],"out");
 assert.equal(x.ctx.changedSerial,null);assert.equal(x.state.toasts.length,0);
});
test("second true conflict protects draft without any ordinary write",async()=>{
 const x=saveFixture();x.state.afterCommit=()=>{x.state.afterCommit=null;x.state.profile.members[1].statuses[3]="must";x.ctx.changedSerial=JSON.stringify(x.state.profile)};
 await x.run(5);assert.equal(x.server.revision,6);assert.equal(x.state.checked,1);assert.equal(x.ctx.blocked,true);
 assert.equal(x.state.profile.members[1].statuses[3],"must");assert.equal(x.state.hydrates,0);assert.match(x.state.toasts[0][0],/Player 1.*Tag 4.*Du MUSS, Cloud RAUS/);
});
test("a third draft during the bounded continuation is preserved, not silently resubmitted",async()=>{
 const x=saveFixture();x.state.afterCommit=()=>{const i=x.state.checked+1;x.state.profile.members[i].statuses[4]="out";x.ctx.changedSerial=JSON.stringify(x.state.profile)};
 await x.run(5);assert.equal(x.state.checked,2);assert.equal(x.server.revision,7);assert.equal(x.ctx.blocked,true);assert.equal(x.state.hydrates,0);
 assert.equal(x.state.profile.members[3].statuses[4],"out");assert.equal(x.state.timers.length,0);
});
test("lost acknowledgement never hydrates or retries blindly",async()=>{
 const x=saveFixture();x.state.lose=true;await x.run(5);assert.equal(x.server.revision,6);assert.equal(x.ctx.blocked,true);
 assert.equal(x.state.hydrates,0);assert.equal(x.state.checked,1);assert.equal(x.state.timers.length,0);assert.match(x.state.toasts[0][0],/Speicherbestätigung fehlt/);
});
test("scope switch while awaiting commit cannot hydrate or show a stale clan conflict",async()=>{
 const x=saveFixture();x.state.afterCommit=()=>{x.ctx.clanId="new-clan";x.ctx.accountEpoch++;x.state.profile={id:"new"};x.ctx.changedSerial=null};
 await x.run(5);assert.equal(x.server.revision,6);assert.equal(x.state.hydrates,0);assert.equal(x.state.toasts.length,0);assert.deepEqual(x.state.profile,{id:"new"});
});
test("open editing dialog defers merge without popup or overwriting the local draft",async()=>{
 const x=saveFixture();x.state.focus=true;await x.run(5);
 assert.equal(x.state.checked,0);assert.equal(x.state.updates,0);assert.equal(x.state.toasts.length,0);assert.equal(x.ctx.blocked,false);
 assert.equal(x.ctx.remotePending,true);assert.equal(x.state.timers.length,0);assert.equal(x.state.profile.members[0].statuses[2],"out");
 x.state.focus=false;await x.run(5);assert.equal(x.state.checked,1);assert.equal(x.state.hydrates,1);
});
test("browser delegates independent live verification without fabricating a fresh observation",async()=>{
 const {retryMemberRuleConflict}=await load(),f=fixture();
 f.args.serverValidatesOnly=true;delete f.args.readObservation;delete f.args.core;
 const r=await retryMemberRuleConflict(f.args);assert.equal(r.ok,true);assert.equal(f.state.observations,0);assert.equal(f.state.acknowledgements,1);
});

test("released merge gate remains fail-closed for explicit off and malformed configuration",async()=>{
 const {memberRuleReleaseEnabled}=await loadEdge();
 assert.equal(memberRuleReleaseEnabled(undefined),false);
 assert.equal(memberRuleReleaseEnabled(undefined,true),true);
 assert.equal(memberRuleReleaseEnabled("true",false),true);
 for(const value of ["false","","TRUE","0",null])assert.equal(memberRuleReleaseEnabled(value,true),false);
});
