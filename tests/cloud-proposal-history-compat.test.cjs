"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const sync=fs.readFileSync(path.join(root,"cloud-sync.mjs"),"utf8");
const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8");

test("Editor proposal reuses original server-side played histories despite normalisation",async()=>{
 const a=sync.indexOf("async function submitPlanSuggestion(){");
 const b=sync.indexOf("async function decidePlanSuggestion(",a);
 assert.ok(a>=0&&b>a,"Submit handler exists");
 const raw={locks:[{locked:true,lineup:["m1"]}],archives:[{id:"a1",complete:true}],
   archivedMembers:[{id:"x",firstDay:4}]};
 const normalized={...raw,locks:[{locked:true,lineup:["m1"],snapshots:{}}],
   archivedMembers:[{id:"x",firstDay:null,statuses:Array(7).fill("auto")}],
   members:[{id:"m1",name:"Alpha",targetDays:3}]};
 let submitted=null,reloaded=0,refreshed=0,audits=0;
 const context={
   clanId:"clan-id",role:"editor",changedSerial:JSON.stringify(normalized),
   assertReviewSeasonAvailable:()=>{},
   accountEpoch:0,reviewCycleToken:()=>({p_expected_cycle:"test-cycle",p_expected_season:"2026-11"}),reviewRpcError:err=>err,
   rawSavedProfile:raw,revision:4,planIsLocked:()=>true,
   suggestionChanges:()=>["Einsatzziel geändert"],
   assertPlanningReady:profile=>{assert.equal(profile.members[0].targetDays,3);assert.deepEqual(JSON.parse(JSON.stringify(profile.locks)),raw.locks);},
   storage:{confirmAction:async()=>true,toast:()=>{}},
   sb:{rpc:async(name,payload)=>{assert.equal(name,"cwl_submit_plan_suggestion_checked");submitted=payload.p_profile;return {error:null}}},
   loadCloudProfile:async()=>{reloaded++},loadPlanReview:async()=>{refreshed++},
   clearTimeout:()=>{},debounce:null,audit:async()=>{audits++},console
 };
 const submit=vm.runInNewContext(sync.slice(a,b)+"\nsubmitPlanSuggestion",context);
 await submit();
 assert.deepEqual(JSON.parse(JSON.stringify(submitted.locks)),raw.locks);
 assert.deepEqual(JSON.parse(JSON.stringify(submitted.archives)),raw.archives);
 assert.deepEqual(JSON.parse(JSON.stringify(submitted.archivedMembers)),raw.archivedMembers);
 assert.equal(submitted.members[0].targetDays,3);
 assert.equal(reloaded,1);assert.equal(refreshed,1);assert.equal(audits,1);
});
test("Vize cannot delete played members or manually edit played days during approval",()=>{
 assert.match(html,/function reviewLockedForVize\(\)/);
 assert.match(html,/async function deleteMember\(id\)\{(?:const sameScope=memberRemovalScope\(\);)?if\(reviewLockedForVize\(\)\)/);
 assert.match(html,/function openLineupModal\(day\)\{if\(reviewLockedForVize\(\)\)/);
 assert.match(html,/async function unlockDay\(day\)\{if\(reviewLockedForVize\(\)\)/);
 assert.match(sync,/const restricted=role==="editor"&&planIsLocked\(\)/);
 assert.match(sync,/rawSavedProfile=original/);
});

test("released plan blocks all Vize removal commands before confirmation or mutation",async()=>{
 const grab=(from,to)=>html.slice(html.indexOf(from),html.indexOf(to,html.indexOf(from)));
 const script=grab("function memberRemovalScope()","function removeMembers(ids)")+
  grab("async function deleteMember(id)","function applyMemberMetric")+
  grab("async function deleteMembersFlow(ids)","function renderSummary()");
 for(const operation of ["deleteMember('m')","deleteMembersFlow(['m'])","deleteAllMembersFlow()"]){
  const member={id:"m",name:"Test"};
  const unexpected=()=>{throw Error("released plan must stop before confirmation or mutation")};
  const context={state:{members:[member]},window:{CWLCloud:{active:true,getActiveClanId:()=>"clan"}},reviewLockedForVize:()=>true,showToast:()=>{},memberById:unexpected,confirmInline:unexpected,removeMembers:unexpected};
  const result=await vm.runInNewContext(script+"\n"+operation,context);
  if(operation.startsWith("deleteMember("))assert.equal(result,undefined);
  else {assert.equal(result.ok,false);assert.equal(result.reason,"plan_released");}
  assert.equal(context.state.members.length,1);
 }
});

test("editor cannot rebind a reviewed draft to a different revision or discard newer draft",async()=>{
 const source=sync.slice(sync.indexOf("async function submitPlanSuggestion(){"),sync.indexOf("async function decidePlanSuggestion("));
 for(const scenario of ["revision","draft","duringRequest"]){
  const original=JSON.stringify({members:[{id:"a"}]}),newDraft=JSON.stringify({members:[{id:"b"}]});
  let calls=0,reloads=0,refreshes=0;
  const ctx={clanId:"clan",accountEpoch:1,role:"editor",changedSerial:original,revision:4,rawSavedProfile:null,
   assertReviewSeasonAvailable:()=>{},planIsLocked:()=>true,reviewCycleToken:()=>({p_expected_cycle:"cycle",p_expected_season:"2026-12"}),reviewRpcError:e=>e,
   assertPlanningReady:()=>{},suggestionChanges:()=>["change"],storage:{toast:()=>{},confirmAction:async()=>{
    if(scenario==="revision")ctx.revision=5;
    if(scenario==="draft")ctx.changedSerial=newDraft;
    return true;
   }},
   sb:{rpc:async(name,payload)=>{calls++;assert.equal(payload.p_base_revision,4);ctx.changedSerial=newDraft;return {error:null};}},
   loadCloudProfile:async()=>reloads++,loadPlanReview:async()=>refreshes++,audit:async()=>{},clearTimeout:()=>{},debounce:null,console};
  const submit=vm.runInNewContext(source+";submitPlanSuggestion",ctx);
  if(scenario==="duringRequest"){await submit();assert.equal(calls,1);assert.equal(refreshes,1);}
  else{await assert.rejects(submit(),/inzwischen geändert/);assert.equal(calls,0);}
  assert.equal(reloads,0);
  assert.equal(ctx.changedSerial,scenario==="revision"?original:newDraft);
 }
});

test("Vorschlag einreichen: ohne confirmed fragt die Alt-Bestaetigung, mit confirmed (neue Shell mit eigenem Dialog) nicht; Rest unveraendert",async()=>{
 const source=sync.slice(sync.indexOf("async function submitPlanSuggestion(){"),sync.indexOf("async function decidePlanSuggestion("));
 for(const mode of ["legacy","shell","shell-wrong-type"]){
  let asked=0,rpc=0;const draft=JSON.stringify({members:[{id:"a"}]});
  const ctx={clanId:"clan",accountEpoch:1,role:"editor",changedSerial:draft,revision:4,rawSavedProfile:null,assertReviewSeasonAvailable:()=>{},planIsLocked:()=>true,
   reviewCycleToken:()=>({p_expected_cycle:"cycle",p_expected_season:"2026-12"}),reviewRpcError:e=>e,assertPlanningReady:()=>{},suggestionChanges:()=>["change"],
   storage:{toast:()=>{},confirmAction:async()=>{asked++;return true}},sb:{rpc:async()=>{rpc++;ctx.changedSerial=null;return {error:null}}},
   loadCloudProfile:async()=>{},loadPlanReview:async()=>{},audit:async()=>{},clearTimeout:()=>{},debounce:null,console};
  const submit=vm.runInNewContext(source+";submitPlanSuggestion",ctx);
  await (mode==="legacy"?submit():mode==="shell"?submit({confirmed:true}):submit(new (class Event{})()));
  assert.equal(rpc,1,mode);assert.equal(asked,mode==="shell"?0:1,"nur der bestaetigte Shell-Aufruf ueberspringt die Alt-Bestaetigung ("+mode+")");
 }
});
