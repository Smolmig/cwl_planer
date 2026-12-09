"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const source=fs.readFileSync(path.resolve(__dirname,"../cloud-sync.mjs"),"utf8");
const block=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert.ok(i>=0&&j>i);return source.slice(i,j)};
function fixture(){
 const profile={id:"p",config:{slots:15,days:7,strategicMode:"performance",strategicAuto:true},members:[],archivedMembers:[],locks:[],cwlLive:{season:"2026-12"}};
 let plan=[{day:1,lineup:["a"]}],observation={phase:"daily",season:"2026-12",observedAt:100},ok=true,rendered=0,local=0,saved=0,resolveGrant;
 const ctx=vm.createContext({
  automaticAssignment:()=>null,strategicPilotEnabled:false,betaAllowed:()=>true,betaScope:()=>"scope",betaGrant:{key:"scope",ok:true},
  strategicSuspended:false,accountEpoch:1,user:{id:"u"},clanId:"A",clans:[{id:"A",clash_tag:"#P02"},{id:"B",clash_tag:"#P08"}],role:"owner",revision:4,
  planReview:{cycle_id:"cycle",season:"2026-12",locked:true},planIsLocked:()=>ctx.planReview.locked,
  changedSerial:null,blocked:false,hydrating:false,saving:false,navigator:{onLine:true},manualRosterPending:()=>false,
  cloud:{active:true,onLocalChange:()=>local++},
  storage:{getProfile:()=>profile,getPlannedLineups:()=>plan,getPlanningState:()=>({ok}),rerender:()=>rendered++},
  live:{getLifecycle:()=>({snapshot:{rounds:[]}}),getStrategicPhase:({allowStale})=>observation.stale&&!allowStale?null:observation},
  refreshBetaGrant:()=>new Promise(r=>{resolveGrant=r}),ensureSaved:async()=>{saved++}
 });
 vm.runInContext(block("const STRATEGIC_MODES=","async function publishStrategicPlan(")+block("function strategicContext(","function runStrategicPreviewInWorker("),ctx);
 const context=()=>vm.runInContext("strategicContext(true)",ctx);
 const change=(value,enable)=>{ctx.expected=context();ctx.value=value;ctx.enable=enable;return vm.runInContext("setSharedStrategicMode(value,expected,enable)",ctx)};
 return {ctx,profile,context,change,resolve:ok=>resolveGrant(ok),setPlan:v=>{plan=v},setOk:v=>{ok=v},setObservation:v=>{observation=v},counts:()=>({rendered,local,saved})};
}
test("a new derived lineup does not invalidate a pending shared mode save",async()=>{
 const f=fixture(),before=f.context(),p=f.change("balanced",true);
 f.setPlan([{day:1,lineup:["b"]}]);assert.notEqual(f.context().token,before.token);assert.equal(f.context().settingsToken,before.settingsToken);
 f.resolve(true);await p;assert.equal(f.profile.config.strategicMode,"balanced");assert.equal(f.profile.config.strategicAuto,true);
 assert.deepEqual(f.counts(),{rendered:1,local:1,saved:1});
});
test("owner can disable automation during scoped stale daily data or an invalid solver preview",async()=>{
 const f=fixture();f.setOk(false);f.setObservation({phase:"daily",season:"2026-12",stale:true});
 assert.equal(f.context().ready,false);assert.equal(f.context().settingsReady,true);
 const p=f.change("performance",false);f.resolve(true);await p;
 assert.equal(f.profile.config.strategicAuto,false);assert.equal(f.counts().saved,1);
});
test("revision, clan, role, access or real config changes still prevent a stale write",async()=>{
 for(const edit of [f=>f.ctx.revision++,f=>f.ctx.clanId="B",f=>f.ctx.role="viewer",f=>f.profile.config.strategicAuto=false,f=>f.ctx.planReview.locked=false]){
  const f=fixture(),p=f.change("balanced",true);edit(f);f.resolve(true);
  await assert.rejects(p,/strategic_mode_unavailable/);assert.equal(f.counts().saved,0);
 }
 const f=fixture(),p=f.change("balanced",true);f.resolve(false);await assert.rejects(p,/strategic_mode_unavailable/);assert.equal(f.counts().saved,0);
});
test("locked vice retains proposal path and mismatched season or unsaved owner draft stays blocked",async()=>{
 const f=fixture();f.ctx.role="editor";const p=f.change("balanced",true);f.resolve(true);await p;
 assert.equal(f.counts().local,1);assert.equal(f.counts().saved,0);
 const owner=fixture();owner.ctx.changedSerial="another edit";assert.equal(owner.context().settingsReady,false);await assert.rejects(owner.change("balanced",true),/strategic_mode_unavailable/);
 owner.ctx.changedSerial=null;owner.ctx.planReview.season="2026-11";assert.equal(owner.context().settingsReady,false);
});
