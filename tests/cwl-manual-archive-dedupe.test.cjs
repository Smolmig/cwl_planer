"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const html=fs.readFileSync(path.join(__dirname,"..","cloud-app.html"),"utf8");
const from=html.indexOf("async function handleCwlManage(){"),to=html.indexOf("\nfunction buildFullPlanText()",from);
assert.ok(from>0&&to>from);
const script=html.slice(from,to)+"\nthis.manage=handleCwlManage;";

function setup({alreadyArchived=false,failCycle=false,archiveDuringDialog=false,changingClan=false,changingClanInDialog=false,played=7}={}){
 const archived={id:"a-old",sourceSeason:"2026-11",complete:true};
 const state={cwlLive:{season:"2026-11"},config:{days:7},
  archives:alreadyArchived?[archived]:[],
  locks:Array.from({length:7},()=>({locked:true}))};
 const calls={archive:0,cycles:0,resets:0,renders:0,toast:[],prompts:[]};
 const cloud={active:true,isPlanLocked:()=>false,isOwner:()=>true,
  getActiveClanId:()=>(changingClan&&calls.cycles||changingClanInDialog&&calls.prompts.length)?"new-clan":"old-clan",
  openNewCycle:async()=>{calls.cycles++;if(failCycle)throw Error("stale revision")}};
 const sandbox={state,window:{CWLCloud:cloud},
  playedCount:()=>played,
  confirmInline:async(message,options)=>{
   calls.prompts.push({message,options});
   if(archiveDuringDialog)state.archives.push(archived);
   return true;
  },
  archiveCurrentCwl:()=>{
   calls.archive++;
   return {id:"a-new",sourceSeason:"2026-11",complete:true};
  },
  resetPlanningData:()=>calls.resets++,
  renderAll:()=>calls.renders++,
  showToast:msg=>calls.toast.push(msg)};
 vm.runInNewContext(script,sandbox);
 return {state,calls,manage:sandbox.manage};
}
test("Manual new CWL does not duplicate a previously auto-archived season",async()=>{
 const {state,calls,manage}=setup({alreadyArchived:true});
 await manage();
 assert.equal(calls.archive,0);
 assert.equal(state.archives.length,1);
 assert.equal(calls.cycles,1);
 assert.equal(calls.resets,1);
 assert.equal(calls.renders,1);
 assert.match(calls.prompts[0].message,/nicht erneut ins Archiv/);
});
test("Archive created while confirmation is open still dedupes at commit time",async()=>{
 const {state,calls,manage}=setup({archiveDuringDialog:true});
 await manage();
 assert.equal(calls.archive,0);
 assert.equal(state.archives.length,1);
 assert.equal(calls.resets,1);
});
test("First manual archive saves exactly one copy and resets only after Cloud RPC",async()=>{
 const {state,calls,manage}=setup();
 await manage();
 assert.equal(calls.archive,1);
 assert.equal(state.archives.length,1);
 assert.equal(state.archives[0].id,"a-new");
 assert.equal(calls.cycles,1);
 assert.equal(calls.resets,1);
});
test("Failed Cloud cycle RPC removes unsaved duplicate and never wipes played locks",async()=>{
 const {state,calls,manage}=setup({failCycle:true});
 await manage();
 assert.equal(calls.archive,1);
 assert.equal(state.archives.length,0);
 assert.equal(calls.resets,0);
 assert.equal(calls.renders,0);
 assert.match(calls.toast[0],/stale revision/);
 assert.equal(state.locks.every(l=>l.locked),true);
});
test("Clan switch during awaited RPC never resets another clan's planning state",async()=>{
 const {state,calls,manage}=setup({changingClan:true});
 await manage();
 assert.equal(calls.resets,0);
 assert.equal(calls.renders,0);
 assert.equal(state.locks.every(l=>l.locked),true);
});

test("Clan switch during reset confirmation never opens the new clan's cycle",async()=>{
 const {calls,manage}=setup({played:0,changingClanInDialog:true});
 await manage();
 assert.equal(calls.prompts.length,1);
 assert.equal(calls.cycles,0);
 assert.equal(calls.resets,0);
});
test("Cycle command pins clan, account, season and cycle across pending save",async()=>{
 const sync=fs.readFileSync(path.join(__dirname,"..","cloud-sync.mjs"),"utf8");
 const body=sync.slice(sync.indexOf("async function openNewPlanCycle(){"),sync.indexOf("// Isolated staging-browser opt-in"));
 for(const changed of ["none","clanId","accountEpoch","role","cycle","season"]){
  const calls=[],scope={clanId:"old",accountEpoch:1,role:"owner",cycle:"cycle-a",season:"2026-12",cloud:{active:true},planIsLocked:()=>false,reviewCycleToken:()=>({p_expected_cycle:scope.cycle,p_expected_season:scope.season}),ensureSaved:async()=>{if(changed!=="none")scope[changed]="other";},sb:{rpc:async(name,args)=>{calls.push(args);return {error:null}}},loadPlanReview:async()=>{}};
  const run=vm.runInNewContext(body+"\nopenNewPlanCycle",scope);
  if(changed==="none"){await run();assert.equal(calls.length,1);assert.equal(calls[0].p_clan,"old");assert.equal(calls[0].p_expected_cycle,"cycle-a");}
  else {await assert.rejects(run(),/Clan oder Saison/);assert.equal(calls.length,0,changed);}
 }
});
test("All member deletion dialogs abort when the active clan changes",async()=>{
 const grab=(from,to)=>html.slice(html.indexOf(from),html.indexOf(to,html.indexOf(from)));
 const script=grab("function memberRemovalScope()","function removeMembers(ids)")+
  grab("async function deleteMember(id)","function applyMemberMetric")+
  grab("async function deleteMembersFlow(ids)","function renderSummary()");
 for(const operation of ["deleteMember('m')","deleteMembersFlow(['m'])","deleteAllMembersFlow()"]){
  let clan="old",deletions=0;
  const member={id:"m",name:"Test"};
  const sandbox={state:{members:[member]},window:{CWLCloud:{active:true,getActiveClanId:()=>clan}},reviewLockedForVize:()=>false,memberById:()=>member,apiManagedRosterMember:()=>false,usedInLockedDay:()=>false,confirmInline:async()=>{clan="new";return true;},removeMembers:()=>{deletions++;return{}},selectedMembers:new Set(),renderAll:()=>{}};
  await vm.runInNewContext(script+"\n"+operation,sandbox);
  assert.equal(deletions,0,operation);
 }
});
