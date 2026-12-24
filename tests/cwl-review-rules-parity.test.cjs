"use strict";
// Client gates of the plan review/approval flow, characterised by EXECUTING the original functions of cloud-sync.mjs
// (v1.74.0) in a stubbed environment. The server decisions (three-way merge, CAS) are not re-implemented anywhere.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const src=fs.readFileSync(path.join(root,"cloud-sync.mjs"),"utf8");
const R=require(path.join(root,"cwl-plan-rules.js"));

function extract(name,async=false){
  const start=src.search(new RegExp("^"+(async?"async ":"")+"function "+name+"\\(","m"));
  assert.ok(start>=0,"legacy function "+name+" not found in cloud-sync.mjs (renamed? update docs/APP_SHELL_PARITY_MATRIX.md)");
  let i=src.indexOf("{",start),depth=0;
  for(let j=i;j<src.length;j++){const c=src[j];if(c==="{")depth++;else if(c==="}"&&--depth===0)return src.slice(start,j+1)}
  throw new Error("unbalanced "+name);
}
const load=(name,env,async=false)=>new Function("env","with(env){"+extract(name,async)+";return "+name+"}")(env);
const SENTINEL="REACHED_RPC";
function baseEnv(over={}){
  const rpc=()=>{throw Error(SENTINEL)};
  return {clanId:"#C",role:"owner",accountEpoch:1,revision:1,changedSerial:"{}",rawSavedProfile:null,planReview:{locked:true,season:"2026-12",cycle_id:"c1"},
    isConfirmedReviewPause:()=>false,currentSeason:()=>"2026-12",reviewCycleToken:()=>({p_expected_cycle:"c1",p_expected_season:"2026-12"}),
    suggestionChanges:()=>[],sb:{rpc},storage:{confirmAction:async()=>{throw Error(SENTINEL)},getProfile:()=>({}),toast(){}},buildSuggestionProposal:()=>JSON.parse(over.changedSerial??"{}"),ensureSaved:async()=>{},assertPlanningReady:()=>({}),
    assertReviewSeasonAvailable:()=>{if(over.paused)throw Error(R.REVIEW_PAUSED_MESSAGE)},planIsLocked:()=>over.locked??true,
    window:{CWLPlanningCore:{planCwl(){}}},reviewRpcError:e=>e,loadPlanReview:async()=>{},audit:async()=>{},cloud:{afterRender(){}},...over};
}
async function outcome(fn,...args){try{await fn(...args);return {error:null}}catch(e){return {error:e.message}}}

test("reviewErrorMessage equals the old reviewRpcError for every mapped code and falls through for unknown errors",()=>{
  const legacy=load("reviewRpcError",{});
  const inputs=["suggestion_field_conflict","x suggestion_base_unavailable y","suggestion_preview_changed","suggestion_preview_required","stale_revision","played_days_changed","suggestion_strategic_outdated",
    "stale_plan_cycle","SEASON_OUTDATED","cwl_season_finished","new_season_not_confirmed","something else","",null,undefined,{message:"stale_revision"},{message:"nope"},"owner_only","permission denied"];
  for(const input of inputs){
    const mine=R.reviewErrorMessage(input);const old=legacy(input);
    if(mine===null)assert.equal(old,input,"unmapped input is returned unchanged by the old app: "+JSON.stringify(input));
    else assert.equal(mine,old.message,"mapped text for "+JSON.stringify(input));
  }
});

test("approveGate equals the first checks of the old togglePlanLock (executed)",async()=>{
  for(const role of ["owner","editor","viewer","guest",undefined])for(const clanId of ["#C",null])for(const paused of [false,true]){
    const env=baseEnv({clanId,role,paused});
    const old=await outcome(load("togglePlanLock",env,true));
    const g=R.approveGate({clanId,role,paused});
    if(g.ok)assert.equal(old.error,SENTINEL,"allowed case reaches the confirmation dialog: "+JSON.stringify({clanId,role,paused,old}));
    else assert.equal(old.error,g.error,"gate message "+JSON.stringify({clanId,role,paused}));
  }
  assert.equal(R.approveGate({clanId:"#C",role:"owner"}).ok,false,"unknown pause state fails closed");
});

test("submitSuggestionGate equals the first checks of the old submitPlanSuggestion (executed)",async()=>{
  for(const role of ["owner","editor","viewer","guest"])for(const clanId of ["#C",null])for(const paused of [false,true])for(const locked of [true,false])for(const draft of ["{}",null]){
    const env=baseEnv({clanId,role,paused,locked,changedSerial:draft});
    const old=await outcome(load("submitPlanSuggestion",env,true));
    const g=R.submitSuggestionGate({clanId,role,paused,planLocked:locked,hasDraft:Boolean(draft)});
    if(g.ok)assert.equal(old.error,SENTINEL,"allowed case reaches the confirmation dialog: "+JSON.stringify({clanId,role,paused,locked,draft,old}));
    else assert.equal(old.error,g.error,"gate message "+JSON.stringify({clanId,role,paused,locked,draft}));
  }
  assert.equal(R.submitSuggestionGate({clanId:"#C",role:"editor",planLocked:true,hasDraft:true}).ok,false,"unknown pause state fails closed");
  assert.equal(R.submitSuggestionGate({clanId:"#C",role:"editor",paused:false,hasDraft:true}).ok,false,"unknown plan lock state fails closed");
  assert.equal(R.submitSuggestionGate({clanId:"#C",role:"editor",paused:false,planLocked:true}).ok,false,"unknown draft state fails closed");
});

test("decideSuggestionGate equals the first checks of the old decidePlanSuggestion (executed)",async()=>{
  for(const action of ["withdraw","accept","reject"])for(const role of ["owner","editor","viewer","guest"])for(const clanId of ["#C",null])for(const paused of [false,true]){
    const env=baseEnv({clanId,role,paused});
    const old=await outcome(load("decidePlanSuggestion",env,true),"s1",action);
    const g=R.decideSuggestionGate({action,clanId,role,paused});
    if(g.ok)assert.equal(old.error,SENTINEL,"allowed case reaches the RPC/confirmation: "+JSON.stringify({action,role,clanId,paused,old}));
    else assert.equal(old.error,g.error,"gate message "+JSON.stringify({action,role,clanId,paused}));
  }
  assert.equal(R.decideSuggestionGate({action:"accept",clanId:"#C",role:"owner"}).ok,false,"unknown pause state fails closed");
  assert.equal(R.decideSuggestionGate({action:"delete",clanId:"#C",role:"owner",paused:false}).ok,false,"unknown action fails closed");
});

test("review gates: the server keeps the decisions (no merge/CAS logic in the client module)",()=>{
  const rules=fs.readFileSync(path.join(root,"cwl-plan-rules.js"),"utf8");
  assert.ok(!/three.?way|jsonb|p_expected_profile|base_profile/i.test(rules),"merge/CAS stays in the database RPCs");
});
