"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const load=()=>import("../cloud-member-rule-merge.mjs");
const copy=v=>JSON.parse(JSON.stringify(v));
const member=(id,tag)=>({id,playerTag:tag,name:id,participating:true,fixed:false,targetDays:null,rotationWeight:"balanced",statuses:Array(7).fill("auto"),note:"",townHall:19});
const profile=()=>({id:"profile",config:{slots:15,days:7,strategicAuto:true},members:[member("a","#2PY"),member("b","#2PQ")],locks:Array.from({length:7},()=>({locked:false,lineup:[]})),archivedMembers:[],archives:[],updatedAt:100});
const setup=()=>{const base=profile();return{base,local:copy(base),remote:copy(base)}};
test("different players' rules merge without mutating any inputs",async()=>{
 const {mergeMemberRules}=await load(),x=setup();
 x.local.members[0].targetDays=5;x.remote.members[1].statuses[2]="out";x.remote.updatedAt=110;
 const before=copy(x),r=mergeMemberRules(x);assert.equal(r.ok,true);
 assert.equal(r.merged.members[0].targetDays,5);assert.equal(r.merged.members[1].statuses[2],"out");
 assert.equal(r.merged.updatedAt,110);assert.equal(r.requiresWrite,true);assert.equal(r.requiresValidation,true);
 assert.deepEqual(x,before);r.merged.members[0].statuses[0]="out";assert.deepEqual(x,before);
});
test("identical change already saved by another user is idempotent",async()=>{
 const {mergeMemberRules}=await load(),x=setup();
 x.local.members[0].fixed=x.remote.members[0].fixed=true;
 const r=mergeMemberRules(x);assert.equal(r.ok,true);assert.equal(r.requiresWrite,false);assert.deepEqual(r.merged,x.remote);
});
test("same member distinct day rules merge but contradictory or dependent rules require explicit review",async()=>{
 const {mergeMemberRules}=await load();let x=setup();
 x.local.members[0].statuses[1]="out";x.remote.members[0].statuses[2]="must";
 assert.deepEqual(mergeMemberRules(x).merged.members[0].statuses,["auto","out","must","auto","auto","auto","auto"]);
 x.remote.members[0].statuses[1]="must";
 let r=mergeMemberRules(x);assert.equal(r.ok,false);assert.deepEqual(r.conflicts[0],{id:"a",field:"statuses",day:2,reason:"different_values",local:"out",remote:"must"});
 x=setup();x.local.members[0].targetDays=5;x.remote.members[0].fixed=true;
 r=mergeMemberRules(x);assert.equal(r.ok,false);assert.equal(r.conflicts[0].reason,"dependent_player_rules");
 x=setup();x.local.members[0].targetDays=5;x.remote.members[0].targetDays=6;
 assert.equal(mergeMemberRules(x).conflicts[0].reason,"different_values");
});
test("changes to confirmed or already started days never auto-merge",async()=>{
 const {mergeMemberRules}=await load();
 for(const modify of [p=>{p.locks[0].locked=true},p=>{p.cwlLive={rounds:[{day:1,available:true,state:"inWar"}]}},p=>{p.cwlLive={rounds:[{day:1,available:true,state:"warEnded"}]}}]){
  const base=profile();modify(base);const x={base,local:copy(base),remote:copy(base)};
  x.local.members[0].statuses[0]="out";x.remote.members[1].fixed=true;
  const r=mergeMemberRules(x);assert.equal(r.ok,false);assert.equal(r.conflicts[0].reason,"day_not_editable");
 }
});
test("non-rule edits and ambiguous roster identities remain outside automatic merge",async()=>{
 const {mergeMemberRules}=await load();
 for(const modify of [p=>{p.config.strategicAuto=false},p=>{p.archives.push({id:"past"})},p=>{p.cocManualEmergency={pending:true}},p=>{p.members[0].note="important"},p=>{p.members[0].playerTag="#AAA"},p=>{p.members.reverse()},p=>{p.members.push(member("c","#2PR"))},p=>{p.members[1].id="a"},p=>{p.members[1].playerTag=p.members[0].playerTag}]){
  const x=setup();x.local.members[0].fixed=true;modify(x.remote);assert.equal(mergeMemberRules(x).ok,false);
 }
});
test("JSON object key ordering is not a change but arrays retain their order",async()=>{
 const {mergeMemberRules}=await load(),x=setup();
 const reverse=v=>Array.isArray(v)?v.map(reverse):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).reverse().map(k=>[k,reverse(v[k])])):v;
 x.remote=reverse(x.remote);x.local.members[0].fixed=true;
 assert.equal(mergeMemberRules(x).ok,true);
});

test("disjoint changes still need full solver validation: two individually possible rules can exceed daily capacity",async()=>{
 const {mergeMemberRules}=await load(),core=require("../cwl-planning-core.js");
 const base=profile();base.members=Array.from({length:16},(_,i)=>member("m"+i,""));
 const x={base,local:copy(base),remote:copy(base)};
 x.local.members[0].statuses[0]="out";x.remote.members[1].statuses[0]="out";
 const solve=p=>core.planCwl({members:p.members,archivedMembers:p.archivedMembers,locks:p.locks,slots:p.config.slots,days:p.config.days});
 assert.equal(solve(x.local).ok,true);assert.equal(solve(x.remote).ok,true);
 const result=mergeMemberRules(x);assert.equal(result.ok,true);assert.equal(result.requiresValidation,true);
 assert.equal(solve(result.merged).ok,false);
});
test("malformed locks, live rounds and normalized duplicate tags fail closed",async()=>{
 const {mergeMemberRules}=await load();
 for(const modify of [p=>{p.locks[0]=null},p=>{p.cwlLive={rounds:{}}},p=>{p.members[1].playerTag=p.members[0].playerTag.toLowerCase()}]){
  const x=setup();modify(x.remote);assert.equal(mergeMemberRules(x).ok,false);
 }
});

test("raw server fields survive normalized local defaults; only explicit rule deltas are applied",async()=>{
 const {prepareMemberRuleMerge}=await load(),rawBase=profile(),base=copy(rawBase),remote=copy(rawBase);
 // A harmless normalization difference is not a user edit.
 base.members[0].note="";delete rawBase.members[0].note;delete remote.members[0].note;
 rawBase.customLegacy={x:1};remote.customLegacy={x:1};
 const local=copy(base);local.members[0].targetDays=5;remote.members[1].fixed=true;
 const result=prepareMemberRuleMerge({rawBase,base,local,remote});
 assert.equal(result.ok,true);assert.equal(result.merged.members[0].targetDays,5);
 assert.equal(result.merged.members[1].fixed,true);
 assert.equal(Object.hasOwn(result.merged.members[0],"note"),false);
 assert.deepEqual(result.merged.customLegacy,{x:1});
 remote.customLegacy.x=2;
 assert.equal(prepareMemberRuleMerge({rawBase,base,local,remote}).ok,false);
});
test("normalized rule baseline mismatch or local non-rule changes cannot be retried",async()=>{
 const {prepareMemberRuleMerge}=await load(),rawBase=profile(),base=copy(rawBase),remote=copy(rawBase);
 base.members[0].statuses[0]="out";let local=copy(base);local.members[1].fixed=true;
 assert.equal(prepareMemberRuleMerge({rawBase,base,local,remote}).reason,"baseline_rule_mismatch");
 base.members[0].statuses[0]="auto";local=copy(base);local.members[1].name="Other";
 assert.equal(prepareMemberRuleMerge({rawBase,base,local,remote}).ok,false);
});
