"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{planCwl}=require("../cwl-planning-core.js");
const tag=i=>"#P"+String(i).padStart(3,"0"),now=Date.UTC(2026,11,5);
function fixture(){
 const days=7,slots=15;
 const members=Array.from({length:16},(_,i)=>({id:"p"+i,name:"P"+i,playerTag:tag(i+1),townHall:19,participating:true,statuses:Array(days).fill("auto")}));
 const galaxy=members[15],currentPlan=Array.from({length:days},(_,i)=>({day:i+1,lineup:members.filter((m,j)=>j!==(i<3?15:i-3)).map(m=>m.id)}));
 const registered={verified:true,season:"2026-12",clanTag:"#P100",observedAt:now,tags:members.map(m=>m.playerTag)};
 const group={season:registered.season,selectedClanTag:registered.clanTag,observedAt:now,
  wars:[1,2].map(day=>({day,state:"warEnded",teamSize:slots,ownRoster:currentPlan[day-1].lineup.map(id=>({tag:members.find(m=>m.id===id).playerTag}))})),
  upcoming:[{day:3,teamSize:slots,status:"confirmed_preparation_roster",opponentTag:"#P101",roster:Array.from({length:slots},(_,i)=>({tag:tag(100+i),townHall:i<6?18:19}))}],
  ownMedals:{complete:false,stars:[]}};
 const evidence={profiles:members.map((m,i)=>({id:m.id,n:17,score:i===15?2.12:2.8,previousRhN:i===15?17:0,
  contexts:i===15?[{kind:"normal",attackerTh:19,defenderTh:19,n:17,smoothedStars:2.12}]:[{kind:"cwl",attackerTh:19,defenderTh:19,n:17,smoothedStars:2.8}],previousRhContexts:[]}))};
 // Keep the revealed preparation day more expensive for Galaxy than unknown days.
 evidence.profiles[15].contexts[0].smoothedStars=1.95;
 return {galaxy,input:{members,currentPlan,registered,group,evidence,manualLocks:[],slots,days,mode:"performance",stableDays:[3,4,5,6,7],planStandard:planCwl}};
}
test("Galaxy-like synthetic case: bounded early alternatives use real solver and preserve completed days",async()=>{
 const {compareEarlyOpportunity}=await import("../scripts/research-cwl-early-opportunity.mjs"),{input,galaxy}=fixture(),before=JSON.stringify(input);
 const result=compareEarlyOpportunity(input);
 assert.ok(result.baseline.ok,result.baseline.reason);
 assert.ok(result.experiments.length>0,JSON.stringify(result.baseline));
 assert.equal(result.experiments.length,3);
 for(const x of result.experiments){
  assert.equal(x.id,galaxy.id);assert.equal(x.day,3);assert.equal(x.lowerRhTargets,6);assert.equal(x.equalRhTargets,9);
  assert.ok(x.effective<=x.discount);assert.ok(Number.isInteger(x.originalDayCostDelta));
  assert.deepEqual(x.plan.slice(0,2),result.baseline.plan.slice(0,2));
  assert.ok(x.plan.every(d=>d.lineup.length===15&&new Set(d.lineup).size===15));
  assert.equal(x.earlyOpportunity,x.afterFirst!==null&&x.afterFirst<=3);
 }
 assert.equal(JSON.stringify(input),before);
 assert.deepEqual(compareEarlyOpportunity(input),result);
});
test("no exploration for out, fix, exact, prior CWL evidence or unverified earlier round",async()=>{
 const {compareEarlyOpportunity}=await import("../scripts/research-cwl-early-opportunity.mjs");
 for(const edit of [
  ({galaxy})=>galaxy.statuses[2]="out",
  ({galaxy})=>galaxy.rotationWeight="less",
  ({galaxy})=>galaxy.targetDays=4,
  ({input,galaxy})=>input.evidence.profiles.find(p=>p.id===galaxy.id).previousRhContexts.push({kind:"cwl",n:1}),
  ({input})=>input.group.wars.pop(),
  ({input})=>input.manualLocks=[input.currentPlan[2]],
  ({input})=>input.group.upcoming[0].roster.forEach(o=>o.townHall=20),
 ]){
  const f=fixture();edit(f);const result=compareEarlyOpportunity(f.input);
  assert.ok(result.baseline.ok,result.baseline.reason);
  assert.deepEqual(result.experiments,[]);
 }
});
