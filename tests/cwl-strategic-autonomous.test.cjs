"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),core=require("../cwl-planning-core.js");
const mod=import("../supabase/functions/coc-stats-collector/collector-strategic-cycle.mjs");
const abc="0289PYLQGRJCUV",tag=i=>"#P"+abc[Math.floor(i/13)%13]+abc[i%13],clanId="11111111-1111-1111-1111-111111111111",ownerId="22222222-2222-2222-2222-222222222222",now=Date.UTC(2026,11,2),season="2026-12",clanTag=tag(0);
function fixture(){
 const members=Array.from({length:18},(_,i)=>({id:"p"+i,name:"P"+i,playerTag:tag(i+10),townHall:19,participating:true,statuses:Array(5).fill("auto")}));
 members[0].fixed=true;members[1].statuses[2]="out";members[2].targetDays=3;
 const roster=members.slice(0,15).map(m=>({tag:m.playerTag,townHall:19}));
 const group={season,selectedClanTag:clanTag,observedAt:now-1000,wars:[],upcoming:[{day:1,warTag:tag(100),teamSize:15,status:"confirmed_preparation_roster",opponentTag:tag(1),roster:Array.from({length:15},(_,i)=>({tag:tag(i+50),townHall:19})),ownRoster:roster}],ownMedals:{complete:false,stars:[]}};
 const saved={revision:12,profile_json:{id:"p",members,archivedMembers:[],locks:Array.from({length:7},()=>({locked:false,lineup:[]})),config:{slots:15,days:5,strategicMode:"balanced",strategicAuto:true},cwlLive:{season,clanTag,rounds:[]}}};
 return {saved,review:{cycle_id:"cycle",season,locked:false},clanId,clanTag,projection:{status:"preview_data",format:{teamSize:15,attacksPerMember:1,attacksPerMemberReported:false},group,registered:{verified:true,season,clanTag,observedAt:group.observedAt,tags:members.map(m=>m.playerTag)},quality:{validUntil:now+200000}},historyRows:{wars:[],attacks:[],missedEvents:[]},core,now};
}
test("appwide automatic scope validates current tenant, owner, mode, season and opt-in",async()=>{
 const {automaticScope}=await mod,x=fixture(),args={...x,enabled:true,clan:{id:clanId,clash_tag:clanTag,owner_user_id:ownerId},ownerMembership:{clan_id:clanId,user_id:ownerId,role:"owner"},review:{...x.review,cycle_id:clanId}};
 assert.equal(automaticScope(args),true);
 for(const changed of [{enabled:false},{clan:{...args.clan,clash_tag:tag(1)}},{ownerMembership:{...args.ownerMembership,user_id:clanId}},{ownerMembership:{...args.ownerMembership,role:"editor"}},{review:{...args.review,season:"2026-11"}},{saved:{...x.saved,profile_json:{...x.saved.profile_json,config:{...x.saved.profile_json.config,strategicAuto:false}}}}])assert.equal(automaticScope({...args,...changed}),false);
});
test("autonomous solver creates shared candidate without browser, preserves rules and inputs",async()=>{
 const {buildAutomaticStrategicCandidate}=await mod;
 for(const mode of ["balanced","performance","development"]){
  const x=fixture();x.saved.profile_json.config.strategicMode=mode;const before=JSON.stringify(x);
  const a=buildAutomaticStrategicCandidate(x);assert.equal(a.ok,true,a.reason);assert.equal(a.changed,true);assert.equal(a.expectedRevision,12);
  assert.ok(a.next.plan.every(d=>d.lineup.length===15&&d.lineup.includes("p0")));assert.ok(!a.next.plan[2].lineup.includes("p1"));assert.equal(a.next.plan.filter(d=>d.lineup.includes("p2")).length,3);
  assert.equal(JSON.stringify(x),before);
  const p={...x.saved.profile_json,strategicPlan:a.next};
  const observed=core.strategicObservedContext({profile:p,clanId,locks:p.locks});
  // Fixture's observation is in the future relative to real Node date in
  // some environments; validate effective live independently of wall time.
  const live={...p.cwlLive,rounds:a.next.observedRounds},standard=core.planCwl({members:p.members,slots:15,days:5});
  assert.equal(core.resolvePublishedStrategicPlan({profile:p,clanId,locks:p.locks,standard,live}).status,"published");
 }
});
test("review lock protects inputs, not automatic calculation; disabled or stale contexts rejected",async()=>{
 const {buildAutomaticStrategicCandidate}=await mod;
 const locked=fixture();locked.review.locked=true;assert.equal(buildAutomaticStrategicCandidate(locked).ok,true);
 for(const change of [x=>x.saved.profile_json.config.strategicAuto=false,x=>x.review.season="2026-11",x=>x.projection.quality.validUntil=now,x=>x.projection.group.upcoming[0].day=2]){
  const x=fixture();change(x);assert.equal(buildAutomaticStrategicCandidate(x).ok,false);
 }
});
test("actual started roster and manual locks override, conflicting actual roster blocks",async()=>{
 const {buildAutomaticStrategicCandidate}=await mod,x=fixture(),g=x.projection.group;
 g.wars=[{...g.upcoming[0],status:undefined,state:"inWar"}];g.upcoming[0]={...g.upcoming[0],day:2,warTag:tag(101)};
 const result=buildAutomaticStrategicCandidate(x);assert.equal(result.ok,true,result.reason);assert.deepEqual(result.next.plan[0].lineup,x.saved.profile_json.members.slice(0,15).map(m=>m.id));
 x.saved.profile_json.locks[0]={locked:true,lineup:x.saved.profile_json.members.slice(1,16).map(m=>m.id)};
 assert.equal(buildAutomaticStrategicCandidate(x).reason,"lock_conflict");
});

test("stable existing schedule is used as baseline; unchanged snapshot no-op only on same revision",async()=>{
 const {buildAutomaticStrategicCandidate}=await mod,x=fixture(),first=buildAutomaticStrategicCandidate(x);
 assert.ok(first.ok,first.reason);x.saved.automatic_snapshot=first.next;x.saved.automatic_revision=x.saved.revision;
 const again=buildAutomaticStrategicCandidate(x);assert.ok(again.ok,again.reason);
 // A stable assignment should not oscillate merely because the poll repeats.
 assert.equal(again.changed,false);
 x.saved.revision++;const refreshed=buildAutomaticStrategicCandidate(x);assert.ok(refreshed.ok,refreshed.reason);assert.equal(refreshed.changed,true);
 assert.deepEqual(refreshed.next.plan,first.next.plan);
});

test("same assignment remains a no-op after JSONB-style nested key reordering",async()=>{
 const {buildAutomaticStrategicCandidate}=await mod,x=fixture(),first=buildAutomaticStrategicCandidate(x);
 assert.ok(first.ok,first.reason);
 const ordered=JSON.parse(JSON.stringify(first.next),(_k,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.length-b.length||a.localeCompare(b))):v);
 assert.notEqual(JSON.stringify(ordered),JSON.stringify(first.next));
 x.saved.automatic_snapshot=ordered;x.saved.automatic_revision=x.saved.revision;
 const again=buildAutomaticStrategicCandidate(x);assert.ok(again.ok,again.reason);assert.equal(again.changed,false);
 // A newly confirmed matchup must still change the derived snapshot.
 x.projection.group.upcoming.push({...x.projection.group.upcoming[0],day:2,warTag:tag(101)});
 const changed=buildAutomaticStrategicCandidate(x);assert.ok(changed.ok,changed.reason);assert.equal(changed.changed,true);
});

test("read-only linked comparison feeds verified additional evidence to the same solver, but is never publishable",async()=>{
 const {buildAutomaticStrategicCandidate}=await mod;
 const {publishAutomatic}=await import("../supabase/functions/coc-stats-collector/collector-strategic-runner.mjs");
 const x=fixture(),other="33333333-3333-4333-8333-333333333333",otherTag=tag(3);
 const warKey=otherTag+"|cwl:"+tag(120),stamp="2026-11-06T00:00:00Z";
 const history={wars:[{clan_id:other,formClanTag:otherTag,war_key:warKey,war_type:"cwl",source:"api",finalized:true,started_at:stamp,updated_at:stamp,missed_log_complete:true}],
  attacks:[{clan_id:other,war_key:warKey,attacker_tag:x.saved.profile_json.members[17].playerTag,defender_tag:tag(130),attack_order:1,attacker_th:18,defender_th:18,stars:3,destruction:100,created_at:stamp}],missedEvents:[]};
 const shadowHistory={history,authorizedClanIds:[clanId,other],cwlScope:{completedSeason:"2026-11",activeSeason:season,completedWarKeys:[warKey],activeWarKeys:[]}};
 const result=buildAutomaticStrategicCandidate({...x,shadowHistory});
 assert.equal(result.ok,true,result.reason);assert.equal(result.shadowOnly,true);assert.equal(result.factCount,1);assert.equal(result.obligationCount,1);
 assert.ok(result.comparisonPlan.every(d=>d.lineup.length===15&&d.lineup.includes("p0")));
 assert.ok(!result.comparisonPlan[2].lineup.includes("p1"));assert.equal(result.comparisonPlan.filter(d=>d.lineup.includes("p2")).length,3);
 assert.equal(result.next,undefined);assert.equal(result.expectedRevision,undefined);
 const denied=buildAutomaticStrategicCandidate({...x,shadowHistory:{...shadowHistory,authorizedClanIds:[clanId]}});
 assert.equal(denied.reason,"history_scope");
 let called=false;
 assert.equal(await publishAutomatic({rest:async()=>{called=true;return true},settings:{},context:x,result:{...result,changed:true,validUntil:Date.now()+60000},deadline:Date.now()+60000}),false);
 assert.equal(called,false);
});

test("published decision explains a new rule revision without using an obsolete lineup as solver input",async()=>{
 const {buildAutomaticStrategicCandidate}=await mod,x=fixture(),first=buildAutomaticStrategicCandidate(x);
 assert.ok(first.ok,first.reason);
 x.saved.previous_published_snapshot=first.next;
 // A deliberately different old published lineup is useful for explaining,
 // but cannot become the optimizer baseline after changing member rules.
 const prior=structuredClone(first.next);
 const d=prior.plan[1],out=d.lineup.find(id=>id!=="p0"),incoming=x.saved.profile_json.members.find(m=>!d.lineup.includes(m.id)).id;
 d.lineup[d.lineup.indexOf(out)]=incoming;
 x.saved.previous_published_snapshot=prior;
 x.saved.profile_json.members[0].fixed=false;x.saved.revision++;
 const baseline=buildAutomaticStrategicCandidate({...x,saved:{...x.saved,previous_published_snapshot:null}});
 const next=buildAutomaticStrategicCandidate(x);
 assert.ok(baseline.ok,baseline.reason);assert.ok(next.ok,next.reason);
 assert.deepEqual(next.next.plan,baseline.next.plan);
 const trace=next.next.decisionDetails;assert.equal(trace.baseRevision,x.saved.revision);assert.equal(trace.observedAt,next.next.observedAt);
 assert.equal(trace.previousObservedAt,prior.observedAt);
 assert.deepEqual(trace.ruleChanges.changes,[{id:"p0",field:"fixed",before:true,after:false}]);
 for(const d of trace.days){
  const current=next.next.plan[d.day-1].lineup,old=prior.plan[d.day-1].lineup;
  assert.deepEqual(d.selected,current);
  assert.deepEqual(d.previous.added,current.filter(id=>!old.includes(id)));
  assert.deepEqual(d.previous.removed,old.filter(id=>!current.includes(id)));
  for(const p of d.players)assert.equal(p.previousPublished,prior.plan.filter(day=>day.lineup.includes(p.id)).length);
 }
 assert.ok(JSON.stringify(next.next).length<110000);
 const foreign=buildAutomaticStrategicCandidate({...x,saved:{...x.saved,previous_published_snapshot:{...prior,clanId:ownerId}}});
 assert.ok(foreign.ok);assert.equal(foreign.next.decisionDetails.previousObservedAt,null);
 assert.ok(foreign.next.decisionDetails.days.every(d=>d.previous===null));
});
test("decision details distinguish low opponent coverage, unknown pairings and actual preparation",async()=>{
 const {buildAutomaticStrategicCandidate}=await mod,x=fixture(),g=x.projection.group;
 g.clanStrength=[{clanTag:g.upcoming[0].opponentTag,attack:{n:2,average:1,adjusted:2.2}}];
 const r=buildAutomaticStrategicCandidate(x);assert.ok(r.ok,r.reason);
 const trace=r.next.decisionDetails,d=trace.days[0];
 assert.equal(d.opponent.n,2);assert.equal(d.opponent.average,1);
 assert.ok(Math.abs(d.opponent.pressure-.94)<1e-10);
 assert.equal(d.reference,"clash_preparation");
 assert.deepEqual(d.added,d.selected.filter(id=>!x.saved.profile_json.members.slice(0,15).map(m=>m.id).includes(id)));
 assert.ok(trace.days.slice(1).every(d=>d.opponent.known===false&&d.opponent.pressure===1));
 assert.ok(trace.days.every(d=>d.players.every(p=>p.medalStars===null)));
});

test("accepted live 1-star evidence appears in decision diagnostics without changing evidence score or solver",async()=>{
 const {buildStrategicEvidence}=await import("../cwl-strategic-experiment.mjs"),x=fixture(),m=x.saved.profile_json.members[0],warKey=clanTag+"|cwl:"+tag(100);
 const args={members:x.saved.profile_json.members,facts:[{warKey,playerTag:m.playerTag,kind:"cwl",attackOrder:1,attackerTh:19,defenderTh:19,stars:1,destruction:72,eventAt:now-60000,observedAt:now}],asOf:now};
 const regular=buildStrategicEvidence(args),explained=buildStrategicEvidence({...args,diagnosticWarKeys:[warKey]});
 assert.deepEqual(explained.profiles[0].diagnosticCwlAttacks,[{warKey,stars:1,destruction:72,attackerTh:19,defenderTh:19}]);
 assert.deepEqual({...explained,profiles:explained.profiles.map(({diagnosticCwlAttacks,...p})=>p)},regular);
 const bad=buildStrategicEvidence({...args,facts:[args.facts[0],{...args.facts[0],stars:2}],diagnosticWarKeys:[warKey]});
 assert.deepEqual(bad.profiles[0].diagnosticCwlAttacks,[]);
});

test("urgent repair shadow is same-cycle, explicit-rule and phase scoped; regular candidate unchanged",async()=>{
 const {buildAutomaticStrategicCandidate}=await mod;
 const {publishAutomatic,recordUnchangedAutomatic}=await import("../supabase/functions/coc-stats-collector/collector-strategic-runner.mjs");
 const x=fixture(),first=buildAutomaticStrategicCandidate(x);
 assert.ok(first.ok,first.reason);
 const prior=first.next,day=1,warTag=x.projection.group.upcoming[0].warTag;
 x.saved.previous_published_snapshot=prior;x.saved.previous_published_cycle=x.review.cycle_id;x.saved.automatic_revision=x.saved.revision;
 x.saved.revision++;
 const removed=prior.plan[0].lineup.find(id=>id!=="p0"&&id!=="p2");
 x.saved.profile_json.members.find(m=>m.id===removed).statuses[0]="out";
 x.projection.quality.preparationWindows=[{day,warTag,startAt:now+600000}];
 const regular=buildAutomaticStrategicCandidate(x),before=JSON.stringify(x);
 const policy={maxLeadMs:3600000},r=buildAutomaticStrategicCandidate({...x,shadowRepairPolicy:policy});
 assert.ok(r.ok,r.reason);assert.equal(r.shadowOnly,true);assert.equal(r.next,undefined);assert.equal(r.expectedRevision,undefined);
 assert.deepEqual(r.comparison.repair.removed,[removed]);assert.equal(r.comparison.repair.added.length,1);
 assert.equal(JSON.stringify(x),before);
 assert.deepEqual(buildAutomaticStrategicCandidate(x),regular);
 let called=false;const rest=async()=>{called=true;return true};
 assert.equal(await publishAutomatic({rest,settings:{},context:x,result:{...r,changed:true,validUntil:Date.now()+60000},deadline:Date.now()+60000}),false);
 assert.equal(await recordUnchangedAutomatic({rest,settings:{},context:x,result:{...r,changed:false,unchangedObservation:{observedAt:now,validUntil:Date.now()+60000}},deadline:Date.now()+60000}),false);
 assert.equal(called,false);
 for(const [reason,alter,pol] of [
  ["reference_scope",a=>a.saved.previous_published_cycle="foreign",policy],
  ["reference_scope",a=>a.saved.previous_published_snapshot.clanId=ownerId,policy],
  ["outside_verified_window",a=>a.projection.quality.preparationWindows[0].startAt=now-1,policy],
  ["outside_verified_window",a=>a.projection.quality.preparationWindows=[],policy],
  ["outside_verified_window",a=>{}, {maxLeadMs:1000}],
  ["lead_policy_required",a=>{},{}],
  ["not_same_preparation",a=>a.saved.previous_published_snapshot.observedRounds[0].warTag=tag(99),policy],
  ["other_rule_change",a=>a.saved.profile_json.members[1].townHall=18,policy],
  ["no_target_rule_change",a=>a.saved.profile_json.members.find(m=>m.id===removed).statuses[0]="auto",policy]
 ]){
  const copy={...x,saved:structuredClone(x.saved),projection:structuredClone(x.projection)};
  alter(copy);
  const out=buildAutomaticStrategicCandidate({...copy,shadowRepairPolicy:pol});
  assert.equal(out.reason,reason);assert.equal(out.next,undefined);
 }
 // Repeated fresh observations with the same explicit rule and reference
 // may not introduce more churn. Attacks alone are not a trigger.
 const later={...x,projection:structuredClone(x.projection),now:now+1000};
 later.projection.group.observedAt+=1000;later.projection.registered.observedAt+=1000;
 assert.deepEqual(buildAutomaticStrategicCandidate({...later,shadowRepairPolicy:policy}).comparison.repair,r.comparison.repair);
 // Revert a previous explicit OUT: the most recently published repair is
 // the reference, not the original team. Do not gratuitously swap back.
 const returned={...x,saved:structuredClone(x.saved),projection:structuredClone(x.projection)};
 const repairedSnapshot={...prior,ruleKey:core.strategicRuleKey(x.saved.profile_json),plan:r.comparison.plan};
 returned.saved.previous_published_snapshot=repairedSnapshot;returned.saved.automatic_revision=x.saved.revision;returned.saved.revision++;
 returned.saved.profile_json.members.find(m=>m.id===removed).statuses[0]="auto";
 const revert=buildAutomaticStrategicCandidate({...returned,shadowRepairPolicy:policy});
 assert.ok(revert.ok,revert.reason);assert.deepEqual(revert.comparison.repair,{added:[],removed:[]});
 // Once that war starts it cannot be repaired, even if a future day
 // remains in preparation.
 const started={...x,saved:structuredClone(x.saved),projection:structuredClone(x.projection)};
 started.projection.group.wars=[{...started.projection.group.upcoming[0],state:"inWar",status:undefined}];
 started.projection.group.upcoming=[{...started.projection.group.upcoming[0],day:2,warTag:tag(101)}];
 started.projection.quality.preparationWindows=[{day:2,warTag:tag(101),startAt:now+600000}];
 const rejected=buildAutomaticStrategicCandidate({...started,shadowRepairPolicy:policy});
 assert.equal(rejected.reason,"not_same_preparation");assert.equal(rejected.next,undefined);
});

test("shadow continuation protects latest repaired team on live-only revisions and stops at new phase",async()=>{
 const {buildAutomaticStrategicCandidate}=await mod;
 const x=fixture(),first=buildAutomaticStrategicCandidate(x);
 assert.ok(first.ok,first.reason);
 x.saved.previous_published_snapshot=first.next;x.saved.previous_published_cycle=x.review.cycle_id;
 x.saved.automatic_revision=x.saved.revision;x.saved.revision++;
 const removed=first.next.plan[0].lineup.find(id=>id!=="p0"&&id!=="p2");
 x.saved.profile_json.members.find(m=>m.id===removed).statuses[0]="out";
 x.projection.quality.preparationWindows=[{day:1,warTag:x.projection.group.upcoming[0].warTag,startAt:now+600000}];
 const policy={maxLeadMs:3600000},a=buildAutomaticStrategicCandidate({...x,shadowRepairPolicy:policy});
 assert.ok(a.ok,a.reason);assert.equal(a.repairReference.kind,"initial");
 assert.equal(a.comparison.explanation.minimumSwaps,1);
 assert.deepEqual(a.comparison.explanation.requiredRemovals,[{id:removed,reason:"out"}]);
 assert.equal(a.comparison.explanation.otherNecessarySwaps,0);
 // Test fixture simulates a successful publication; the real shadow result
 // cannot be published, including when a marker is returned.
 const simulated={...first.next,ruleKey:a.replayMarker.ruleKey,observedAt:a.replayMarker.referenceObservedAt,
  plan:a.comparison.plan,urgentRepair:a.replayMarker};
 x.saved.previous_published_snapshot=simulated;x.saved.automatic_snapshot=simulated;x.saved.automatic_revision=x.saved.revision;
 for(let i=0;i<3;i++){
  x.now+=1000;x.projection.group.observedAt+=1000;x.projection.registered.observedAt+=1000;
  if(i===1)x.saved.revision++;
  const r=buildAutomaticStrategicCandidate({...x,shadowRepairPolicy:policy});
  assert.ok(r.ok,r.reason);assert.equal(r.repairReference.kind,"continuation");
  assert.deepEqual(r.comparison.repair,{added:[],removed:[]});
  assert.deepEqual(r.comparison.plan[0].lineup.slice().sort(),simulated.plan[0].lineup.slice().sort());
  assert.equal(r.next,undefined);
 }
 // Revert the emergency rule while still in preparation: no mandatory swap back.
 x.saved.revision++;x.saved.profile_json.members.find(m=>m.id===removed).statuses[0]="auto";
 const revert=buildAutomaticStrategicCandidate({...x,shadowRepairPolicy:policy});
 assert.ok(revert.ok,revert.reason);assert.deepEqual(revert.comparison.repair,{added:[],removed:[]});
 // Tampered scope or marker cannot extend the protected phase.
 const corrupt=structuredClone(x.saved.previous_published_snapshot);
 corrupt.urgentRepair.referenceRevision--;
 assert.equal(buildAutomaticStrategicCandidate({...x,saved:{...x.saved,previous_published_snapshot:corrupt},shadowRepairPolicy:policy}).reason,"repair_marker_mismatch");
 const changed=structuredClone(x.projection);
 changed.quality.preparationWindows[0].startAt+=1000;
 const shifted=buildAutomaticStrategicCandidate({...x,projection:changed,shadowRepairPolicy:policy});
 assert.ok(shifted.ok,shifted.reason);assert.equal(shifted.replayMarker.startAt,changed.quality.preparationWindows[0].startAt);
 assert.deepEqual(shifted.comparison.repair,{added:[],removed:[]});
 const started=structuredClone(x.projection);
 started.group.wars=[{...started.group.upcoming[0],state:"inWar",status:undefined}];
 started.group.upcoming=[{...started.group.upcoming[0],day:2,warTag:tag(101)}];
 started.quality.preparationWindows=[{day:2,warTag:tag(101),startAt:now+600000}];
 assert.equal(buildAutomaticStrategicCandidate({...x,projection:started,shadowRepairPolicy:policy}).reason,"not_same_preparation");
});

test("service gate is off by default, bounded explicit scenarios only",async()=>{
 const {urgentRepairPolicy}=await import("../supabase/functions/coc-stats-collector/collector-strategic-config.mjs");
 for(const v of [undefined,null,"","true","0","15","121"," 60 ",60])assert.equal(urgentRepairPolicy(v),null);
 for(const n of [30,60,120])assert.deepEqual(urgentRepairPolicy(String(n)),{maxLeadMs:n*60000});
});
test("gated candidate matches shadow, preserves latest protected lineup across revisions and expires on phase change",async()=>{
 const {buildAutomaticStrategicCandidate}=await mod;
 const x=fixture(),first=buildAutomaticStrategicCandidate(x);
 assert.ok(first.ok,first.reason);
 x.saved.previous_published_snapshot=first.next;x.saved.previous_published_cycle=x.review.cycle_id;x.saved.automatic_revision=x.saved.revision;
 x.saved.revision++;
 const removed=first.next.plan[0].lineup.find(id=>id!=="p0"&&id!=="p2");
 x.saved.profile_json.members.find(m=>m.id===removed).statuses[0]="out";
 x.projection.quality.preparationWindows=[{day:1,warTag:x.projection.group.upcoming[0].warTag,startAt:now+600000}];
 const policy={maxLeadMs:3600000};
 const ordinary=buildAutomaticStrategicCandidate(x);
 assert.ok(ordinary.ok);assert.equal(ordinary.next.urgentRepair,undefined);
 const a=buildAutomaticStrategicCandidate({...x,urgentRepairPolicy:policy});
 const shadow=buildAutomaticStrategicCandidate({...x,shadowRepairPolicy:policy});
 assert.ok(a.ok,a.reason);assert.ok(a.changed);assert.ok(shadow.ok,shadow.reason);
 assert.deepEqual(a.next.plan,shadow.comparison.plan);
 assert.equal(a.next.urgentRepair.lastChange.explanation.minimumSwaps,1);
 assert.deepEqual(a.next.urgentRepair.lastChange.removed,[removed]);
 assert.equal(a.expectedRevision,x.saved.revision);assert.equal(a.expectedCycle,x.review.cycle_id);
 assert.ok(a.next.decisionDetails,"ordinary explanation retained");
 assert.deepEqual(a.publicationReference,{cycleId:x.review.cycle_id,revision:x.saved.automatic_revision,observedAt:first.next.observedAt});
 assert.equal(a.next._repairReference,undefined);
 const {publishAutomatic}=await import("../supabase/functions/coc-stats-collector/collector-strategic-runner.mjs");
 for(const manualRequestId of [null,"request"]){
  const fresh={...a,validUntil:Date.now()+60000};let calls=0;
  assert.equal(await publishAutomatic({rest:async(_settings,url,args)=>{
   calls++;assert.equal(url,manualRequestId?"rpc/cwl_publish_manual_strategic_assignment":"rpc/cwl_publish_strategic_assignment");
   assert.deepEqual(args.rows.p_snapshot._repairReference,a.publicationReference);
   assert.equal(args.rows.p_snapshot.urgentRepair,a.next.urgentRepair);return true;
  },settings:{},context:x,result:fresh,deadline:Date.now()+60000,manualRequestId}),true);
  assert.equal(calls,1);assert.equal(a.next._repairReference,undefined);
 }
 x.saved.previous_published_snapshot=a.next;x.saved.automatic_snapshot=a.next;x.saved.automatic_revision=x.saved.revision;
 x.now+=1000;x.projection.group.observedAt+=1000;x.projection.registered.observedAt+=1000;
 const stable=buildAutomaticStrategicCandidate({...x,urgentRepairPolicy:policy});
 assert.ok(stable.ok,stable.reason);
 if(stable.changed)assert.deepEqual(stable.next.plan[0].lineup,a.next.plan[0].lineup);
 x.saved.revision++;
 x.saved.profile_json.members[1].townHall=18;
 const later=buildAutomaticStrategicCandidate({...x,urgentRepairPolicy:policy});
 assert.ok(later.ok,later.reason);assert.ok(later.changed);assert.deepEqual(later.next.plan[0].lineup,a.next.plan[0].lineup);
 assert.deepEqual(later.next.urgentRepair.lastChange,a.next.urgentRepair.lastChange);
 x.saved.previous_published_snapshot=later.next;x.saved.automatic_snapshot=later.next;x.saved.automatic_revision=x.saved.revision;
 const missing=structuredClone(x.projection);missing.quality.preparationWindows=[];
 const held=buildAutomaticStrategicCandidate({...x,projection:missing,urgentRepairPolicy:policy});
 assert.equal(held.reason,"urgent_repair_reference_unavailable");assert.equal(held.next,undefined);
 const started=structuredClone(x.projection);
 started.group.wars=[{...started.group.upcoming[0],state:"inWar",status:undefined}];
 started.group.upcoming=[{...started.group.upcoming[0],day:2,warTag:tag(101)}];
 started.quality.preparationWindows=[{day:2,warTag:tag(101),startAt:now+600000}];
 const next=buildAutomaticStrategicCandidate({...x,projection:started,urgentRepairPolicy:policy});
 assert.ok(next.ok,next.reason);assert.ok(next.changed);assert.equal(next.next.urgentRepair,undefined);
 assert.deepEqual(next.publicationReference,{cycleId:x.review.cycle_id,revision:x.saved.automatic_revision,observedAt:later.next.observedAt});
 const disabled=buildAutomaticStrategicCandidate(x);
 assert.ok(disabled.ok,disabled.reason);assert.ok(disabled.changed);assert.equal(disabled.next.urgentRepair,undefined);
 assert.deepEqual(disabled.publicationReference,next.publicationReference);
 assert.deepEqual(next.next.plan[0].lineup,started.group.wars[0].ownRoster.map(m=>x.saved.profile_json.members.find(p=>p.playerTag===m.tag).id));
});
