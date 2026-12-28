"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const read=name=>fs.readFileSync(path.join(__dirname,"..",name),"utf8");
const sync=read("cloud-sync.mjs"),html=read("cloud-app.html");
const block=(text,start,end)=>{
 const a=text.indexOf(start),b=text.indexOf(end,a+start.length);
 assert.ok(a>=0&&b>a,"source section exists: "+start);return text.slice(a,b);
};
function fixture(){
 let time=100000,renders=0,updates=0;
 const requests=[];
 const profile={config:{strategicAuto:true}};
 const ctx=vm.createContext({
  cloud:{active:true},accountEpoch:1,user:{id:"user"},clanId:"A",role:"owner",revision:4,planReview:{cycle_id:"cycle"},
  changedSerial:null,saving:false,hydrating:false,blocked:false,editingDialog:()=>false,navigator:{onLine:true},
  Date:{now:()=>time},document:{hidden:false},
  storage:{getProfile:()=>profile,rerender:()=>renders++,updateStrategicActivity:()=>updates++},
  sb:{from(table){
   assert.equal(table,"cwl_strategic_assignments");const filters={};
   const chain={select(){return chain},eq(k,v){filters[k]=v;return chain},maybeSingle(){return new Promise(resolve=>requests.push({filters,resolve}))}};
   return chain;
  }}
 });
 vm.runInContext(block(sync,"let betaGrant=","const betaScope="),ctx);
 return {ctx,requests,renders:()=>renders,updates:()=>updates,advance:ms=>time+=ms,
  run:(force=false)=>vm.runInContext("refreshAutomaticAssignment("+force+")",ctx),
  state:()=>vm.runInContext("automaticAssignmentActivity().state",ctx),
  plan:()=>vm.runInContext("automaticAssignment()",ctx)};
}
test("assignment fetch is scoped, single-flight, throttled and not a solver",async()=>{
 const f=fixture(),first=f.run();assert.equal(f.state(),"checking");
 await f.run();await f.run(true);assert.equal(f.requests.length,1);
 f.requests[0].resolve({data:null,error:null});await first;assert.equal(f.state(),"waiting");assert.equal(f.renders(),0);
 await f.run();assert.equal(f.requests.length,1);
 const manual=f.run(true);assert.equal(f.requests.length,2);
 const row={clan_id:"A",base_revision:4,cycle_id:"cycle",snapshot:{plan:[1]}};
 f.requests[1].resolve({data:row,error:null});await manual;
 assert.equal(f.state(),"available");assert.equal(f.plan().plan[0],1);assert.equal(f.renders(),1);
 f.advance(15000);const next=f.run();assert.equal(f.requests.length,3);
 f.requests[2].resolve({data:structuredClone(row),error:null});await next;
 assert.equal(f.renders(),1,"unchanged data must not trigger full app rendering");assert.ok(f.updates()>=6);
});
test("new scope can load immediately; late old response cannot overwrite it",async()=>{
 const f=fixture(),old=f.run();f.ctx.clanId="B";f.ctx.revision=7;f.ctx.planReview={cycle_id:"other"};
 const fresh=f.run();assert.equal(f.requests.length,2);assert.equal(f.requests[1].filters.clan_id,"B");
 f.requests[0].resolve({data:{clan_id:"A",base_revision:4,cycle_id:"cycle",snapshot:{plan:[99]}}});await old;
 assert.equal(f.state(),"checking");assert.equal(f.plan(),null);assert.equal(f.renders(),0);
 f.requests[1].resolve({data:{clan_id:"B",base_revision:7,cycle_id:"other",snapshot:{plan:[2]}}});await fresh;
 assert.equal(f.plan().plan[0],2);assert.equal(f.renders(),1);
});
test("offline, edits and failed reads never masquerade as confirmed computation",async()=>{
 const f=fixture();f.ctx.navigator.onLine=false;await f.run(true);assert.equal(f.state(),"offline");
 f.ctx.navigator.onLine=true;f.ctx.changedSerial="local edit";await f.run(true);assert.equal(f.state(),"blocked");
 assert.equal(f.requests.length,0);f.ctx.changedSerial=null;
 const p=f.run();f.requests[0].resolve({data:null,error:Error("network")});await p;
 assert.equal(f.state(),"error");assert.equal(f.plan(),null);assert.equal(f.renders(),0);
});
test("same base input reuses solver; actual member, lock, clan or mode input changes invalidate; results are isolated",()=>{
 let computes=0;const core={planCwl:()=>({dayPlans:[{lineup:["p"]}],counts:{p:++computes}})};
 const ctx=vm.createContext({core,structuredClone,input:{members:[{id:"p",participating:true}],archivedMembers:[],locks:[],days:7,slots:15}});
 vm.runInContext(block(html,"let standardPlanCache=","function calculatePlan()"),ctx);
 const run=clan=>vm.runInContext("readStandardPlan(core,"+JSON.stringify(clan)+",input)",ctx);
 const initial=run("A");initial.dayPlans[0].lineup.push("local mutation");
 const second=run("A");assert.equal(computes,1);assert.equal(second.dayPlans[0].lineup.length,1);
 second.counts.p=100;assert.equal(run("A").counts.p,1);
 ctx.input.members[0].participating=false;run("A");assert.equal(computes,2);
 ctx.input.locks.push({locked:true,lineup:["p"]});run("A");assert.equal(computes,3);
 run("B");assert.equal(computes,4);
 ctx.input.slots=30;run("B");assert.equal(computes,5);
});
test("worker releases resources on result, error, timeout and old-scope cancellation",async()=>{
 const workers=[],timers=new Map();let serial=0;
 class Worker {
  constructor(url,options){this.url=url;this.options=options;workers.push(this)}
  postMessage(data){this.payload=data}
  terminate(){this.terminated=true}
 }
 const ctx=vm.createContext({Worker,strategicPreviewWorkers:new Set(),setTimeout:fn=>{timers.set(++serial,fn);return serial},clearTimeout:id=>timers.delete(id)});
 vm.runInContext(block(sync,"function runStrategicPreviewInWorker(","async function loadStrategicPilot("),ctx);
 const run=()=>vm.runInContext("runStrategicPreviewInWorker({mode:'balanced'})",ctx);
 let p=run();workers[0].onmessage({data:{ok:true,result:{canApply:false}}});assert.equal((await p).canApply,false);assert.equal(workers[0].terminated,true);
 p=run();workers[1].onerror();await assert.rejects(p,/strategic_preview_worker_unavailable/);assert.equal(workers[1].terminated,true);
 p=run();[...timers.values()][0]();await assert.rejects(p,/strategic_preview_timeout/);assert.equal(workers[2].terminated,true);
 p=run();for(const cancel of ctx.strategicPreviewWorkers)cancel();await assert.rejects(p,/strategic_context_changed/);assert.equal(workers[3].terminated,true);
 assert.equal(ctx.strategicPreviewWorkers.size,0);assert.equal(timers.size,0);
});
test("assignment progress UI distinguishes status, leaves other controls alone and calls only read refresh",()=>{
 const nodes=Object.fromEntries(["strategicPublishedStatus","strategicAssignmentActivity","strategicAssignmentActivityText","strategicAssignmentTrack","strategicAssignmentRefresh"].map(id=>[id,{hidden:false,dataset:{planStatus:"pending"},textContent:""}]));
 let state="waiting",reads=0;
 const ctx=vm.createContext({document:{getElementById:id=>nodes[id]},window:{CWLCloud:{getAutomaticAssignmentActivity:()=>({state,pendingSince:1000}),refreshAutomaticAssignment:()=>reads++}},state:{config:{strategicAuto:true}},Date:{now:()=>2000},setInterval:()=>1,clearInterval:()=>{}});
 vm.runInContext(block(html,"let strategicElapsedTimer=","// A render or navigation"),ctx);
 const run=()=>vm.runInContext("updateStrategicActivity()",ctx);
 run();assert.equal(nodes.strategicAssignmentTrack.hidden,false);assert.match(nodes.strategicAssignmentActivityText.textContent,/Serverergebnis ausstehend/);
 nodes.strategicAssignmentRefresh.onclick();assert.equal(reads,1);
 state="checking";run();assert.equal(nodes.strategicAssignmentRefresh.disabled,false);
 state="error";run();assert.equal(nodes.strategicAssignmentTrack.hidden,true);assert.match(nodes.strategicAssignmentActivityText.textContent,/nicht geprüft/);
 nodes.strategicPublishedStatus.dataset.planStatus="published";state="available";run();assert.equal(nodes.strategicAssignmentActivity.hidden,false);assert.equal(nodes.strategicAssignmentTrack.hidden,true);assert.equal(nodes.strategicAssignmentRefresh.hidden,false);nodes.strategicAssignmentRefresh.onclick();assert.equal(reads,2);
});

test("stats progress reports real received counts and guards every page by request scope",()=>{
 const stats=read("cwl-stats.mjs");
 const load=block(stats,"async function load(force=false)","async function importFile(");
 assert.match(load,/notice\(message,"loading"\)/);
 for(const rows of ["ww","collected","missedRows"]){
  const at=load.indexOf(rows+".push(");
  assert.ok(at>0);
  assert.match(load.slice(at-110,at),/epoch!==version\|\|context\(\).clanId!==id/);
  assert.ok(load.slice(at,at+250).includes(rows+'.length.toLocaleString("de-AT")'));
 }
 assert.match(load,/notice\("Fehler beim Laden der Statistik: "\+String\(e.message\|\|e\),"error"\)/);
 assert.match(load,/if\(epoch===version\)\{loading=false;loadingClan=null;render\(\)\}/);
});
test("shared loading rail respects reduced motion and is attached to real operation state",()=>{
 assert.match(html,/\[data-cwl-loading="true"\]:not\(\[hidden\]\)::after/);
 assert.match(html,/@media\(prefers-reduced-motion:reduce\)\{\s*\[data-cwl-loading="true"\]::after,#statsFeedback\[data-state="loading"\]::after\{animation:none\}/);
 assert.match(read("cwl-live.mjs"),/if\(fetching\)refresh.setAttribute\("data-cwl-loading","true"\);else refresh.removeAttribute/);
 assert.match(read("cwl-group-archive.mjs"),/busy=true;loadError=false;\s*if\(!sameClan\|\|!rows.length\)render\(\);\s*else refresh\?\.setAttribute\("data-cwl-loading","true"\)/);
 for(const name of ["cwl-goldpass-view.mjs","cwl-activity-campaign-view.mjs","cwl-activity-member-view.mjs","cloud-portable-backup-ui.mjs"])
  assert.match(read(name),/cwlLoading="true"/,name);
 assert.match(sync,/loadingStatus.removeAttribute\?\.\("data-cwl-loading"\)/);
});

test("preview-only history reuse is bounded and source membership is still revalidated",()=>{
 const stats=read("cwl-stats.mjs"),view=read("cwl-strategic-pilot-view.mjs")+read("cwl-strategic-pilot-controller.mjs");
 const history=block(stats,"async function readStrategicHistory(","return {load,reset,render,captureCwl,readStrategicHistory}");
 assert.match(history,/allowRecent=false/);
 assert.match(history,/allowRecent&&!loading&&memberFormHistory&&recent\?\.version===version&&scope===ctx.clanId/);
 assert.match(history,/recent.clanId===ctx.clanId&&recent.clanTag===ctx.clanTag&&recent.role===ctx.role&&age>=0&&age<=30000/);
 assert.match(history,/await load\(true\)/);
 assert.match(history,/captured.sourceIds.some\(id=>!visible.some\(c=>c.id===id\)\)/);
 assert.match(sync,/loadStrategicPilot\(result.mode,expected,null\)/);
 assert.match(sync,/allowRecentHistory=false/);
 assert.match(view,/load\(expectedMode,\s*c,\s*draft,\s*report,\s*true\)/);
});

test("pending assignment gets a bounded foreground-only read burst without a solver or error retry storm",async()=>{
 const f=fixture(),tick=()=>vm.runInContext("pollPendingAutomaticAssignment()",f.ctx);
 tick();assert.equal(f.requests.length,1);tick();assert.equal(f.requests.length,1);
 f.requests[0].resolve({data:null,error:null});await new Promise(resolve=>setImmediate(resolve));
 assert.equal(f.state(),"waiting");tick();assert.equal(f.requests.length,1);
 f.advance(5000);f.ctx.document.hidden=true;tick();assert.equal(f.requests.length,1);
 f.ctx.document.hidden=false;tick();assert.equal(f.requests.length,2);
 f.requests[1].resolve({data:null,error:null});await new Promise(resolve=>setImmediate(resolve));
 f.advance(90000);const normal=tick();assert.equal(f.requests.length,3,"after 90 seconds reads continue at normal cadence");f.requests[2].resolve({data:null,error:null});await normal;
 f.advance(5000);tick();assert.equal(f.requests.length,3,"no fast burst after the estimate expires");
 f.ctx.revision=5;tick();assert.equal(f.requests.length,4,"new saved revision gets its own burst");
 f.requests[3].resolve({data:null,error:Error("network")});await new Promise(resolve=>setImmediate(resolve));
 f.advance(5000);tick();assert.equal(f.requests.length,4,"errors use normal poll");
 f.ctx.revision=6;tick();assert.equal(f.requests.length,5);
 f.requests[4].resolve({data:{clan_id:"A",base_revision:6,cycle_id:"cycle",snapshot:{plan:[1]}},error:null});await new Promise(resolve=>setImmediate(resolve));
 f.advance(5000);tick();assert.equal(f.requests.length,5,"published result ends burst");
});
test("foreground read timer has the same lifecycle as the normal poll; saves trigger only after commit",()=>{
 const timers=block(sync,"function stopRemoteChecks()","function hideChangeToast()");
 assert.match(timers,/clearInterval\(pendingAssignmentTimer\);pendingAssignmentTimer=null/);
 assert.match(timers,/pendingAssignmentTimer=setInterval\(\(\)=>\{pollPendingAutomaticAssignment\(\);if\(!document\.hidden\)void manualRecompute\.poll\(\)\},5000\)/);
 const write=block(sync,"async function writeCloud(","async function applyVerifiedPause(");
 assert.match(write,/rawSavedProfile=JSON.parse\(snapshot\);committed=true/);
 assert.match(write,/saving=false;\s*if\(committed&&id===clanId&&epoch===accountEpoch&&actor===user\?\.id&&!changedSerial&&!blocked\)/);
 assert.match(write,/pollPendingAutomaticAssignment\(\)/);
});

test("estimated assignment progress fills steadily, never claims completion and keeps the button stable",()=>{
 const nodes=Object.fromEntries(["strategicPublishedStatus","strategicAssignmentActivity","strategicAssignmentActivityText","strategicAssignmentTrack","strategicAssignmentRefresh","strategicAssignmentEstimate","strategicAssignmentPercent","strategicAssignmentRemaining"].map(id=>[id,{hidden:false,dataset:{planStatus:"pending"},textContent:"",style:{setProperty(k,v){this[k]=v}}}]));
 let now=43000,activity={state:"waiting",pendingSince:1000,checkedAt:40000},timer=null;
 const ctx=vm.createContext({document:{getElementById:id=>nodes[id]},window:{CWLCloud:{getAutomaticAssignmentActivity:()=>activity}},state:{config:{strategicAuto:true}},Date:class extends Date{static now(){return now}},setInterval:fn=>{timer=fn;return 1},clearInterval:()=>{timer=null}});
 vm.runInContext(block(html,"let strategicElapsedTimer=","// A render or navigation"),ctx);
 const run=()=>vm.runInContext("updateStrategicActivity()",ctx);
 run();assert.equal(nodes.strategicAssignmentTrack.hidden,false);
 assert.equal(nodes.strategicAssignmentPercent.textContent,"ca. 60 %");
 assert.equal(nodes.strategicAssignmentRemaining.textContent,"Noch ca. 28 s");
 assert.equal(nodes.strategicAssignmentTrack.style["--assignment-progress"],"60%");
 assert.equal(nodes.strategicAssignmentRefresh.disabled,false);
 const label=nodes.strategicAssignmentActivityText.textContent;activity={...activity,state:"checking"};run();
 assert.equal(nodes.strategicAssignmentActivityText.textContent,label);assert.equal(nodes.strategicAssignmentTrack.hidden,false);
 assert.equal(nodes.strategicAssignmentRefresh.disabled,false);
 now+=7000;timer();assert.equal(nodes.strategicAssignmentPercent.textContent,"ca. 70 %");
 assert.equal(nodes.strategicAssignmentRemaining.textContent,"Noch ca. 21 s");
 now=95000;timer();assert.equal(nodes.strategicAssignmentPercent.textContent,"Ergebnis ausstehend");assert.equal(nodes.strategicAssignmentTrack.hidden,true);
 assert.match(nodes.strategicAssignmentRemaining.textContent,/länger als erwartet/);
 activity={state:"waiting",pendingSince:now};run();assert.equal(nodes.strategicAssignmentPercent.textContent,"ca. 0 %");
 activity={state:"offline"};run();assert.equal(nodes.strategicAssignmentRefresh.disabled,true);assert.equal(nodes.strategicAssignmentEstimate.hidden,true);assert.equal(timer,null);
 activity={state:"waiting",pendingSince:now};run();assert.equal(nodes.strategicAssignmentRefresh.disabled,false);
 nodes.strategicPublishedStatus.dataset.planStatus="published";run();assert.equal(timer,null);assert.equal(nodes.strategicAssignmentEstimate.hidden,true);assert.equal(nodes.strategicAssignmentRefresh.hidden,false);assert.equal(nodes.strategicAssignmentTrack.hidden,true);
});
test("estimate is not presented without a known wait start",()=>{
 const ctx=vm.createContext({});vm.runInContext(block(html,"let strategicElapsedTimer=","function updateStrategicActivity()"),ctx);
 assert.equal(vm.runInContext("estimateAssignmentWait(null,5000)",ctx),null);
 assert.equal(vm.runInContext("estimateAssignmentWait(1000,500)",ctx).percent,0);
 assert.equal(vm.runInContext("estimateAssignmentWait(1000,71000)",ctx).remaining,null);
});

test("pending intelligent fallback never presents actionable Clash swaps; refresh is available on the war tab",()=>{
 const live=read("cwl-live.mjs");
 assert.match(live,/const assignmentPending=planning\?\.assignmentPending===true/);
 assert.match(live,/const reviewFresh=fresh&&round.state==="preparation"&&!assignmentPending/);
 assert.match(live,/Die vorläufige Standardaufstellung ist keine Wechselanweisung/);
 assert.match(html,/assignmentPending:state.config.strategicAuto===true/);
 assert.match(html,/#view-plan\[data-live-plan-view="days"\] #planOverview>\.plan-actions>:not\(#cwlLiveRefresh\)/);
 assert.match(live,/pendingProfileRefresh=\{clanId:ctx.clanId,profile:ctx.profile,role:ctx.role\}/);
 assert.match(sync,/live.refreshAfterProfileChange\?\.\(\)/);
});
test("daily strategy presents single-level separate medal and target sections with compact change rows",()=>{
 const view=read("cwl-strategic-pilot-view.mjs")+read("cwl-strategic-pilot-model.mjs");
 assert.match(view,/function dailyPlayerDetails\(p\)/);
 assert.match(view,/medalPane.hidden=target;targetPane.hidden=!target/);
 assert.match(view,/m.detail !== "0 bestätigte Vorbereitungseinsätze"/);
 assert.match(view,/out.className="strategic-change-out";incoming.className="strategic-change-in"/);
 assert.match(html,/#planStrategicPilot \.strategic-medal-grid\{display:grid/);
});

test("CWL refresh rail occupies a separate full-width grid row, even on mobile",()=>{
 assert.match(html,/#cwlLiveRefresh\{display:grid;grid-template-columns:minmax\(0,1fr\)/);
 assert.match(html,/#cwlLiveRefresh\[data-cwl-loading="true"\]::after\{grid-column:1\/-1;width:100%;margin:0;min-width:0;justify-self:stretch\}/);
 assert.match(html,/#view-plan\[data-live-plan-view="days"\] #cwlLiveRefresh\{min-height:44px;width:100%\}/);
});
test("valid published plan remains available during a manual read; no false calculation progress",()=>{
 const nodes=Object.fromEntries(["strategicPublishedStatus","strategicAssignmentActivity","strategicAssignmentActivityText","strategicAssignmentTrack","strategicAssignmentRefresh","strategicAssignmentEstimate","strategicAssignmentPercent","strategicAssignmentRemaining"].map(id=>[id,{hidden:false,dataset:{planStatus:"published"},textContent:""}]));
 let activity={state:"available",checkedAt:1000},reads=0;
 const ctx=vm.createContext({document:{getElementById:id=>nodes[id]},window:{CWLCloud:{getAutomaticAssignmentActivity:()=>activity,refreshAutomaticAssignment:()=>reads++}},state:{config:{strategicAuto:true}},Date,setInterval:()=>{throw Error("no timer for published plan")},clearInterval:()=>{}});
 vm.runInContext(block(html,"let strategicElapsedTimer=","// A render or navigation"),ctx);
 const run=()=>vm.runInContext("updateStrategicActivity()",ctx);
 run();assert.match(nodes.strategicAssignmentActivityText.textContent,/Serverstand geprüft/);
 nodes.strategicAssignmentRefresh.onclick();assert.equal(reads,1);
 activity={...activity,state:"checking",pendingSince:2000};run();assert.equal(nodes.strategicAssignmentTrack.hidden,true);assert.equal(nodes.strategicAssignmentEstimate.hidden,true);assert.equal(nodes.strategicAssignmentRefresh.disabled,false);
 activity={state:"error"};run();assert.match(nodes.strategicAssignmentActivityText.textContent,/nicht geprüft/);
 ctx.state.config.strategicAuto=false;run();assert.equal(nodes.strategicAssignmentActivity.hidden,true);
});


test("calculation timestamps are scope-bound and do not rerender unchanged lineups",async()=>{
 const f=fixture(),row={clan_id:"A",base_revision:4,cycle_id:"cycle",snapshot:{plan:[1]}};
 const get=()=>vm.runInContext("automaticAssignmentActivity()",f.ctx);
 let p=f.run();f.requests[0].resolve({data:row,error:null});await p;
 assert.equal(f.renders(),1);assert.equal(get().calculatedAt,null);
 f.advance(15000);p=f.run();f.requests[1].resolve({data:{...row,last_calculated_at:"2026-12-03T17:10:00Z",lineup_changed_at:"2026-12-03T17:05:00Z",calculation_observed_at:"2026-12-03T17:09:59Z"},error:null});await p;
 assert.equal(f.renders(),1,"a calculation without a change must not rebuild the UI");
 assert.equal(get().calculatedAt,"2026-12-03T17:10:00Z");assert.equal(get().lineupChangedAt,"2026-12-03T17:05:00Z");assert.equal(get().dataObservedAt,"2026-12-03T17:09:59Z");
 f.advance(15000);p=f.run();assert.equal(get().calculatedAt,"2026-12-03T17:10:00Z","background poll keeps timestamps visible");
 f.ctx.clanId="B";f.ctx.revision=7;assert.equal(get().calculatedAt,undefined);f.requests[2].resolve({data:{...row,last_calculated_at:"2026-12-03T17:11:00Z"},error:null});await p;
 assert.equal(get().calculatedAt,undefined,"late receipt does not leak previous clan timestamps");
});
test("old schema fallback keeps the current assignment readable",async()=>{
 const f=fixture(),p=f.run();f.requests[0].resolve({data:null,error:{code:"42703"}});await new Promise(r=>setImmediate(r));
 assert.equal(f.requests.length,2);
 f.requests[1].resolve({data:{clan_id:"A",base_revision:4,cycle_id:"cycle",snapshot:{plan:[1]}},error:null});await p;
 assert.equal(f.state(),"available");assert.equal(f.plan().plan[0],1);
});


test("a published server result can repair a still-pending visible plan without repeated normal rendering",async()=>{
 const f=fixture(),host={dataset:{planStatus:"pending"}};
 f.ctx.document.getElementById=id=>id==="strategicPublishedStatus"?host:null;
 const row={clan_id:"A",base_revision:4,cycle_id:"cycle",snapshot:{plan:[1]}};
 let p=f.run();f.requests[0].resolve({data:row,error:null});await p;assert.equal(f.renders(),1);
 f.advance(15000);p=f.run();f.requests[1].resolve({data:row,error:null});await p;assert.equal(f.renders(),2);
 host.dataset.planStatus="published";f.advance(15000);p=f.run();f.requests[2].resolve({data:row,error:null});await p;assert.equal(f.renders(),2);
});
