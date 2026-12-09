"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8");
const cloud=fs.readFileSync(path.join(root,"cloud-sync.mjs"),"utf8");
const {planCwl}=require(path.join(root,"cwl-planning-core.js"));
const start=cloud.indexOf("function assertPlanningReady(profile){");
const end=cloud.indexOf("function suggestionChanges(",start);
assert.ok(start>=0&&end>start);
const member=(id,o={})=>({id,name:id,participating:true,fixed:false,priority:0,
 targetDays:null,statuses:Array(7).fill("auto"),...o});
const profile=(a={},b={})=>({config:{slots:15,days:7},archivedMembers:[],locks:[],
 members:[...Array.from({length:14},(_,i)=>member("fix"+i,{fixed:true})),
  member("A",a),member("B",b)]});
const build=(core)=>vm.runInNewContext(cloud.slice(start,end)+"\nassertPlanningReady",{
 window:{CWLPlanningCore:core?{planCwl}:{}}
});
test("Owner may approve an exactly feasible global plan",()=>{
 const approve=build(true),p=profile({targetDays:5});
 const before=JSON.stringify(p);
 const res=approve(p);
 assert.equal(res.ok,true);
 assert.equal(res.counts.A,5);
 assert.equal(res.counts.B,2);
 assert.equal(JSON.stringify(p),before,"approval checks must not mutate stored profile");
});
test("Owner cannot approve 5+5 target conflict, nor a plan with played 3 vs target 2",()=>{
 const approve=build(true);
 assert.throws(()=>approve(profile({targetDays:5},{targetDays:5})),/nicht freigabefähig/);
 const p=profile({targetDays:2});
 p.locks=Array.from({length:3},()=>({
  locked:true,lineup:[...p.members.filter(m=>m.fixed).map(m=>m.id),"A"]
 }));
 assert.throws(()=>approve(p),/Bereits 3 Einsätze gespielt/);
});
test("No approval when planner engine fails to load or profile is invalid",()=>{
 assert.throws(()=>build(false)(profile()),/nicht verfügbar/);
 assert.throws(()=>build(true)(null),/Keine gültige CWL-Planung/);
});
test("Owner lock, editor submission and owner acceptance all enforce validation",()=>{
 assert.match(cloud,/if\(lock\)assertPlanningReady\(storage\.getProfile\(\)\)/);
 assert.match(cloud,/assertPlanningReady\(proposal\)/);
 assert.match(cloud,/assertPlanningReady\(preview\.profile\)/);
 assert.match(cloud,/toggleButton\.disabled=invalid/);
 assert.match(cloud,/submitButton\.disabled=!changedSerial\|\|storage\.getPlanningState/);
 assert.match(html,/getPlanningState:\(\)=>\(\{ok:lastPlan\?\.ok===true/);
});

test("fresh preview validates actual started roster even before history lock is persisted",()=>{
 const approve=build(true),p=profile({targetDays:1,statuses:["auto","must","auto","auto","auto","auto","auto"]});
 p.members.forEach((m,i)=>m.playerTag="#P"+i);
 p.cwlLive={season:new Date().toISOString().slice(0,7),clanTag:"#P02",rounds:[{
  day:1,available:true,state:"inWar",teamSize:15,clan:{tag:"#P02",members:p.members.filter(m=>m.id!=="B").map(m=>({tag:m.playerTag}))}
 }]};
 const before=JSON.stringify(p);
 assert.throws(()=>approve(p),/nicht freigabefähig/);
 assert.equal(JSON.stringify(p),before);
 p.members.find(m=>m.id==="A").statuses[1]="auto";
 const result=approve(p);
 assert.equal(result.counts.A,1);
 assert.equal(result.dayPlans[0].locked,true);
 assert.equal(p.locks.length,0);
 p.cwlLive.rounds[0].clan.members.pop();
 assert.throws(()=>approve(p),/noch nicht vollständig bestätigt/);
});
