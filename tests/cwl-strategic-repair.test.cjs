"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {planCwl}=require("../cwl-planning-core.js");
const mod=import("../cwl-strategic-repair.mjs");
function fixture(slots,days){
 const members=Array.from({length:slots+4},(_,i)=>({id:"m"+i,name:"M"+i,participating:true,statuses:Array(days).fill("auto")}));
 const prior=members.slice(0,slots).map(m=>m.id),reserve=members.slice(slots).map(m=>m.id);
 const preparationDay=days-1;
 const locks=Array.from({length:days},(_,i)=>i<preparationDay-1?
   {locked:true,lineup:i===1?[...prior.slice(4),...reserve]:[...prior]}:{locked:false,lineup:[]});
 const strategicObjective={mode:"performance",
   dayCosts:members.map(m=>({id:m.id,costs:Array(days).fill(prior.includes(m.id)?10000:0)})),
   countCosts:members.map(m=>({id:m.id,costs:Array(days).fill(0)}))};
 return {planStandard:planCwl,members,locks,slots,days,preparationDay,previousLineup:prior,strategicObjective};
}
test("urgent single RAUS retains 14/29 other players despite maximal contrary scores in every format",async()=>{
 const {compareUrgentLineupRepair}=await mod;
 for(const slots of [15,30])for(const days of [5,7]){
  const x=fixture(slots,days);x.members[0].statuses[x.preparationDay-1]="out";
  const before=JSON.stringify(x),r=compareUrgentLineupRepair(x);
  assert.ok(r.ok,r.reason);assert.equal(r.shadowOnly,true);
  assert.ok(r.normal.added.length>1);
  assert.deepEqual(r.repair.removed,["m0"]);assert.equal(r.repair.added.length,1);
  for(let i=0;i<x.preparationDay-1;i++)assert.deepEqual(r.plan[i].lineup,x.locks[i].lineup);
  assert.ok(r.minimumIds.every(id=>r.counts[id]>=1));
  assert.equal(JSON.stringify(x),before);
  assert.deepEqual(compareUrgentLineupRepair(x),r);
 }
});
test("no new exclusion keeps the original preparation roster even with hostile form scores",async()=>{
 const {compareUrgentLineupRepair}=await mod;
 const x=fixture(15,7);
 x.members.at(-1).statuses[x.preparationDay-1]="out"; // not in original roster
 const r=compareUrgentLineupRepair(x);assert.ok(r.ok,r.reason);
 assert.deepEqual(r.repair,{added:[],removed:[]});
 x.members.at(-1).statuses[x.preparationDay-1]="auto";
 assert.deepEqual(compareUrgentLineupRepair(x).repair,{added:[],removed:[]});
});
test("multiple explicit requirements cause only the minimum two unavoidable swaps",async()=>{
 const {compareUrgentLineupRepair}=await mod;
 const x=fixture(15,7),d=x.preparationDay-1;
 x.members[0].statuses[d]="out";x.members[15].statuses[d]="must";x.members[16].statuses[d]="must";
 const r=compareUrgentLineupRepair(x);assert.ok(r.ok,r.reason);
 assert.ok(r.repair.removed.includes("m0"));assert.deepEqual([...r.repair.added].sort(),["m15","m16"]);
 assert.equal(r.repair.removed.length,2);
});
test("an exact target can require a second change; fixed and started players are protected",async()=>{
 const {compareUrgentLineupRepair}=await mod;
 const x=fixture(15,5),d=x.preparationDay-1;
 x.members[0].statuses[d]="out";x.members[1].targetDays=2; // already played exactly twice in fixture
 x.members[2].fixed=true;
 // m1 appears on locked days 1 & 3 but not day 2.
 const r=compareUrgentLineupRepair(x);assert.ok(r.ok,r.reason);
 assert.deepEqual([...r.repair.removed].sort(),["m0","m1"]);assert.equal(r.repair.added.length,2);
 assert.equal(r.counts.m1,2);assert.ok(r.plan[d].lineup.includes("m2"));
 for(let i=0;i<d;i++)assert.deepEqual(r.plan[i].lineup,x.locks[i].lineup);
});
test("a required first appearance cannot be sacrificed to keep a previous lineup",()=>{
 const members=["a","b","c"].map(id=>({id,name:id,participating:true,statuses:["auto","auto"]}));
 const objective={mode:"performance",dayCosts:members.map(m=>({id:m.id,costs:[0,0]})),countCosts:members.map(m=>({id:m.id,costs:[0,0]}))};
 const r=planCwl({members,slots:2,days:2,locks:[{locked:true,lineup:["a","b"]}],
  strategicObjective:{...objective,repair:{day:2,lineup:["a","b"],minimumIds:["a","b","c"]}}});
 assert.ok(r.ok);assert.ok(r.dayPlans[1].lineup.includes("c"));assert.equal(r.counts.c,1);
});
test("invalid references, already started target and impossible hard rules never become repairs",async()=>{
 const {compareUrgentLineupRepair}=await mod;
 const x=fixture(15,5);
 assert.equal(compareUrgentLineupRepair({...x,preparationDay:1}).reason,"repair_reference");
 assert.equal(compareUrgentLineupRepair({...x,previousLineup:Array(15).fill("m1")}).reason,"repair_reference");
 x.members.forEach(m=>m.statuses[x.preparationDay-1]="out");
 assert.equal(compareUrgentLineupRepair(x).reason,"hard_rules");
});
