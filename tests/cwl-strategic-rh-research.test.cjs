"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),{planCwl}=require("../cwl-planning-core.js");
const rest=import("../cwl-strategic-rest.mjs"),research=import("../cwl-strategic-rh-research.mjs");
const abc="0289PYLQGRJCUV",tag=i=>"#P"+abc[Math.floor(i/13)%13]+abc[i%13],now=Date.UTC(2026,11,3);
function fixture(slots,days,levels=true){
 const members=Array.from({length:slots+6},(_,i)=>({id:"m"+i,name:"M"+i,playerTag:tag(i+10),townHall:levels&&i%3===0?18:19,participating:true,statuses:Array(days).fill("auto")}));
 members[0].fixed=true;members[1].statuses[2]="out";members[2].targetDays=3;
 const currentPlan=planCwl({members,slots,days}).dayPlans;
 const registered={verified:true,season:"2026-12",clanTag:tag(0),observedAt:now,tags:members.map(m=>m.playerTag)};
 const group={season:registered.season,selectedClanTag:registered.clanTag,observedAt:now,wars:[],upcoming:[{day:1,teamSize:slots,status:"confirmed_preparation_roster",opponentTag:tag(1),roster:Array.from({length:slots},(_,i)=>({tag:tag(70+i),townHall:i%3===0?18:19}))}],ownMedals:{progressComplete:true,stars:[]}};
 const evidence={profiles:members.map((m,i)=>({id:m.id,n:18,score:i===3?2.95:2.6,contexts:[{kind:"cwl",attackerTh:m.townHall,defenderTh:m.townHall,n:18,smoothedStars:i===3?2.95:2.6}]}))};
 return {members,slots,days,currentPlan,registered,group,evidence,manualLocks:[currentPlan[days-1]],stableDays:[1,2],planStandard:planCwl};
}
test("research baseline exactly reproduces live solver; hard rules stay intact for 15/30 and all modes",async()=>{
 const {planStrategicRest}=await rest,{compareStrategicRhVariants}=await research;
 for(const [slots,days] of [[15,5],[15,7],[30,7]])for(const mode of ["performance","balanced","development"]){
  const input={...fixture(slots,days),mode},before=JSON.stringify(input),x=compareStrategicRhVariants(input);
  assert.ok(x.ok,x.reason);assert.equal(x.calibrated,false);assert.equal(x.runs.length,3);
  assert.deepEqual(x.runs[0].plan,planStrategicRest(input).plan);
  for(const r of x.runs){
   assert.ok(r.ok,r.reason);assert.equal(r.metrics.slots,slots*days);
   assert.ok(r.plan.every(d=>d.lineup.length===slots&&new Set(d.lineup).size===slots&&d.lineup.includes("m0")));
   assert.equal(r.metrics.counts.m2,3);assert.ok(!r.plan[2].lineup.includes("m1"));
   assert.ok(Object.values(r.metrics.counts).every(n=>n>=1));
   assert.deepEqual(r.plan[days-1].lineup,input.currentPlan[days-1].lineup);
   assert.equal(Object.values(r.countDelta).reduce((a,b)=>a+b,0),0);
   assert.equal(r.changedSlots,r.changed.reduce((a,d)=>a+d.removed.length,0));
  }
  assert.equal(JSON.stringify(input),before);assert.deepEqual(x,compareStrategicRhVariants(input));
  console.log("RH research comparison",JSON.stringify({slots,days,mode,runs:x.runs.map(r=>({variant:r.variant,rhTotal:r.metrics.rhTotal,changedSlots:r.changedSlots,lowerRhSlots:r.metrics.days.reduce((n,d)=>n+(d.rhs[18]||0),0)}))}));
 }
});
test("same RH comparison is identical; only mixed RH eligible day costs are adjusted",async()=>{
 const {compareStrategicRhVariants}=await research;
 const same=compareStrategicRhVariants({...fixture(15,5,false),mode:"balanced"});
 assert.ok(same.ok);
 assert.ok(same.runs.every(r=>r.changedSlots===0&&r.adjustedRows===0&&r.maxAddedCost===0));
 const input=fixture(15,5),captured=[];
 const result=compareStrategicRhVariants({...input,mode:"balanced",planStandard:a=>{if(a.strategicObjective)captured.push(structuredClone(a.strategicObjective));return planCwl(a)}});
 assert.ok(result.ok);assert.equal(captured.length,3);
 for(let i=1;i<3;i++){
  assert.deepEqual(captured[i].countCosts,captured[0].countCosts);
  for(const row of captured[i].dayCosts){
   const original=captured[0].dayCosts.find(r=>r.id===row.id),m=input.members.find(m=>m.id===row.id);
   assert.deepEqual(row.costs.map((c,d)=>c-original.costs[d]),Array.from({length:5},(_,d)=>(19-m.townHall)*(i===1?(d===0?0:6):(d===0?6:12))));
  }
 }
});
test("already started rounds never change; strong RH18 remains eligible and unknown evidence stays neutral",async()=>{
 const {compareStrategicRhVariants}=await research,input=fixture(15,7);
 input.group.wars=[{day:1,state:"inWar",teamSize:15,ownRoster:input.currentPlan[0].lineup.map(id=>({tag:input.members.find(m=>m.id===id).playerTag}))}];
 input.group.upcoming[0].day=2;
 input.evidence.profiles[6]={id:"m6",n:0,score:null,contexts:[]};
 const result=compareStrategicRhVariants({...input,mode:"performance"});
 assert.ok(result.ok,result.reason);
 for(const r of result.runs){
  assert.ok(r.ok,r.reason);assert.deepEqual(r.plan[0].lineup,input.currentPlan[0].lineup);
  assert.ok(r.metrics.counts.m3>=1);assert.ok(r.metrics.counts.m6>=1);
  assert.deepEqual(r.changed[0],{day:1,added:[],removed:[]});
 }
});
