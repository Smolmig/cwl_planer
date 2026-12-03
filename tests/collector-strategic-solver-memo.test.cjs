"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const mod=import("../supabase/functions/coc-stats-collector/collector-strategic-solver-memo.mjs");
const actual=require("../cwl-planning-core.js");
const input=()=>({members:Array.from({length:19},(_,i)=>({id:"m"+i,name:"Member "+i,participating:true,statuses:[],townHall:19})),locks:[],slots:15,days:7});
test("warm solver memo returns exact actual solver result, not a mutable reference",async()=>{
 const {createStrategicSolverMemo}=await mod,cache=createStrategicSolverMemo();
 let runs=0;const core={planCwl:x=>{runs++;return actual.planCwl(x)}};
 const a=cache.wrap(core,["clan-A","owner","cycle",false,1]),x=input(),expected=actual.planCwl(x);
 const first=a.plan(x);assert.deepEqual(first,expected);first.dayPlans[0].lineup.push("bad");
 assert.deepEqual(a.plan(x),expected);assert.equal(runs,1);
 const b=cache.wrap(core,["clan-A","owner","cycle",false,1]);
 assert.deepEqual(b.plan(input()),expected);assert.equal(b.metrics.hits,1);assert.equal(b.metrics.solves,0);
 assert.equal(runs,1);
});
test("every change to rules, order, cost or scope causes a fresh solve",async()=>{
 const {createStrategicSolverMemo}=await mod,cache=createStrategicSolverMemo();
 const core={planCwl:actual.planCwl};const scope=["A","owner","cycle",false,1];
 const a=cache.wrap(core,scope);a.plan(input());
 for(const mutate of [x=>x.members[0].fixed=true,x=>x.members.reverse(),x=>x.members[0].statuses=["out"],x=>x.members[0].targetDays=3,x=>x.locks=[{locked:true,lineup:x.members.slice(0,15).map(m=>m.id)}],x=>x.strategicObjective={mode:"performance",dayCosts:[{id:"m0",costs:[1,1,1,1,1,1,1]}],countCosts:[]}]){
  const x=input();mutate(x);const before=a.metrics.solves;assert.deepEqual(a.plan(x),actual.planCwl(x));assert.equal(a.metrics.solves,before+1);
 }
 for(const changed of [["B","owner","cycle",false,1],["A","other","cycle",false,1],["A","owner","new",false,1],["A","owner","cycle",true,1],["A","owner","cycle",false,2]]){
  const b=cache.wrap(core,changed);b.plan(input());assert.equal(b.metrics.solves,1);
 }
});
test("expiry, capacity, scope and failed results cannot silently reuse stale work",async()=>{
 const {createStrategicSolverMemo}=await mod;let now=1000,runs=0;
 const cache=createStrategicSolverMemo({maxEntries:2,maxAgeMs:100,clock:()=>now});
 const core={planCwl:x=>({ok:!x.fail,value:++runs})};
 let a=cache.wrap(core,["A"]);a.plan({x:1});a.plan({x:2});a.plan({x:3});
 a=cache.wrap(core,["A"]);a.plan({x:1});assert.equal(a.metrics.solves,1);
 now+=101;a=cache.wrap(core,["A"]);a.plan({x:1});assert.equal(a.metrics.solves,1);
 a.plan({fail:true});a.plan({fail:true});assert.equal(a.metrics.solves,3);
 const isolated=cache.wrap(core,["A"],{warm:false});isolated.plan({x:1});assert.equal(isolated.metrics.solves,1);
 const changed=cache.wrap({planCwl:core.planCwl},["A"]);changed.plan({x:1});assert.equal(changed.metrics.solves,1);
});
test("automatic path still validates history, fresh projection and publish CAS independently",()=>{
 const root=path.join(__dirname,"..","supabase","functions","coc-stats-collector");
 const runner=fs.readFileSync(path.join(root,"collector-strategic-runner.mjs"),"utf8"),cycle=fs.readFileSync(path.join(root,"collector-strategic-cycle.mjs"),"utf8");
 assert.ok(runner.indexOf("const memo=solverMemo.wrap")>runner.indexOf("const read=await readVerifiedAutomaticHistory"));
 assert.match(runner,/core,solve:memo.plan,now/);assert.match(cycle,/planStandard:solve,stableDays/);
 assert.match(cycle,/resolvePublishedStrategicPlan\(\{profile:\{\.\.\.p,strategicPlan:s\}/);
 assert.match(runner,/p_owner:context.ownerId,p_tag:context.clanTag,p_cycle:result.expectedCycle/);
 assert.match(runner,/p_revision:result.expectedRevision/);
 assert.match(runner,/result.shadowOnly===true/);
});
