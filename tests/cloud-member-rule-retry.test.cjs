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
