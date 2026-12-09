"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const sync=fs.readFileSync(path.join(__dirname,"..","cloud-sync.mjs"),"utf8");
const source=sync.slice(sync.indexOf("async function decidePlanSuggestion("),sync.indexOf("async function openNewPlanCycle("));
function fixture({confirm=true,invalid=false,changeScope=false}={}){
 const profile={members:[{id:"a"},{id:"b"}]},current={members:[{id:"a"}]};
 const calls=[],scope={cycle:"one"};
 const ctx={clanId:"clan",accountEpoch:1,role:"owner",assertReviewSeasonAvailable:()=>{},reviewCycleToken:()=>({p_expected_cycle:scope.cycle,p_expected_season:"2026-12"}),ensureSaved:async()=>calls.push("save"),
  sb:{rpc:async(name,payload)=>{calls.push({name,payload});return name.includes("preview")?{data:{profile,current}}:{error:null};}},
  reviewRpcError:e=>e,assertPlanningReady:p=>{assert.equal(p,profile);calls.push("validate");if(invalid)throw Error("invalid");},
  suggestionChanges:s=>{assert.equal(s.base_profile,current);assert.equal(s.suggested_profile,profile);return ["actual diff"];},
  storage:{confirmAction:async(message)=>{assert.match(message,/actual diff/);calls.push("confirm");if(changeScope)scope.cycle="two";return confirm;},toast:()=>{}},
  loadCloudProfile:async()=>calls.push("reload"),loadPlanReview:async()=>{},cloud:{afterRender:()=>{}},audit:async()=>{},console
 };
 return {run:vm.runInNewContext(source+";decidePlanSuggestion",ctx),calls,profile};
}
test("owner validates current merged preview before confirmation and sends exact reviewed candidate",async()=>{
 const f=fixture();await f.run("s","accept");
 assert.deepEqual(f.calls.map(x=>typeof x==="string"?x:x.name),["save","cwl_preview_plan_suggestion_checked","validate","confirm","cwl_resolve_plan_suggestion_checked","reload"]);
 assert.equal(f.calls[4].payload.p_expected_profile,f.profile);
});
test("invalid candidate, cancelled dialog, changed cycle never commit",async()=>{
 for(const option of [{confirm:false},{invalid:true},{changeScope:true}]){
  const f=fixture(option);
  if(option.confirm===false)await f.run("s","accept");else await assert.rejects(f.run("s","accept"));
  assert.ok(!f.calls.some(x=>x.name==="cwl_resolve_plan_suggestion_checked"));
 }
});
