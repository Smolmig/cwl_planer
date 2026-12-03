"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const mod=import("../cloud-member-concurrent-merge.mjs");
const clone=x=>JSON.parse(JSON.stringify(x));
const member=(id)=>({id,name:"Spieler "+id,playerTag:"#"+id,participating:true,fixed:false,priority:0,threeStar:"unknown",targetDays:null,rotationWeight:"balanced",statuses:Array(7).fill("auto"),note:""});
const fixture=()=>({id:"profile",config:{slots:15,days:7},members:[member("AAA"),member("BBB")],locks:Array.from({length:7},()=>({locked:false,lineup:[]})),cwlLive:{season:"2026-12",rounds:[{state:"preparation"}]},archives:[],updatedAt:1});
async function merge(editA,editB,setup=()=>{}){
 const {mergeConcurrentMemberEdits}=await mod,base=fixture();setup(base);
 const local=clone(base),remote=clone(base);editA(local);editB(remote);
 const before=JSON.stringify({base,local,remote}),result=mergeConcurrentMemberEdits({base,local,remote});
 assert.equal(JSON.stringify({base,local,remote}),before,"inputs must not mutate");
 return {result,base,local,remote};
}
test("different members are merged without overwriting the remote profile",async()=>{
 const {result}=await merge(p=>p.members[0].targetDays=5,p=>{p.members[1].fixed=true;p.updatedAt=2});
 assert.equal(result.ok,true);assert.equal(result.changed,true);
 assert.equal(result.profile.members[0].targetDays,5);assert.equal(result.profile.members[1].fixed,true);
 assert.equal(result.profile.updatedAt,2);
});
test("identical edits are idempotent and do not demand another write",async()=>{
 const set=p=>p.members[0].statuses[2]="out";
 const {result}=await merge(set,set);assert.equal(result.ok,true);assert.equal(result.changed,false);
});
test("independent days on the same player are merged; opposing values require review",async()=>{
 const a=p=>p.members[0].statuses[1]="out";
 let {result}=await merge(a,p=>p.members[0].statuses[4]="must");
 assert.equal(result.ok,true);assert.equal(result.profile.members[0].statuses[1],"out");assert.equal(result.profile.members[0].statuses[4],"must");
 ({result}=await merge(a,p=>p.members[0].statuses[1]="must"));
 assert.equal(result.ok,false);assert.equal(result.conflicts[0].field,"statuses.2");
});
test("coupled same-player rules are not silently combined",async()=>{
 const {result}=await merge(p=>p.members[0].targetDays=3,p=>p.members[0].fixed=true);
 assert.equal(result.ok,false);assert.equal(result.conflicts[0].reason,"dependent_rules");
});
test("notes can merge with a rule; different notes cannot silently overwrite",async()=>{
 let {result}=await merge(p=>p.members[0].note="Urlaub",p=>p.members[0].targetDays=4);
 assert.equal(result.ok,true);assert.equal(result.profile.members[0].note,"Urlaub");assert.equal(result.profile.members[0].targetDays,4);
 ({result}=await merge(p=>p.members[0].note="A",p=>p.members[0].note="B"));assert.equal(result.ok,false);
});
test("structural changes, member identity changes, duplicate IDs and protected days fail closed",async()=>{
 for(const edit of [p=>p.config.days=5,p=>p.cwlLive.season="2027-01",p=>p.locks[0].locked=true,p=>p.archives.push({}),p=>p.members.reverse(),p=>p.members[0].name="Other",p=>p.members[0].playerTag="#NEW",p=>p.members[1].id=p.members[0].id,p=>p.members[0].firstDay=3]){
  const {result}=await merge(p=>p.members[1].targetDays=4,edit);assert.equal(result.ok,false);
 }
 for(const setup of [p=>p.locks[0].locked=true,p=>p.cwlLive.rounds[0].state="inWar",p=>p.cwlLive.rounds[0].state="warEnded"]){
  const {result}=await merge(p=>p.members[0].statuses[0]="out",p=>p.members[1].note="B",setup);
  assert.equal(result.ok,false);assert.equal(result.conflicts[0].reason,"protected_day");
 }
});
test("raw server fields survive local normalization and unknown server changes never disappear",async()=>{
 const {mergeConcurrentMemberEdits}=await mod,raw=fixture(),base=clone(raw),local=clone(base),remote=clone(raw);
 raw.members[0].unknownLegacyField={a:1,b:2};remote.members[0].unknownLegacyField={b:2,a:1};
 local.members[1].note="B";remote.members[0].targetDays=3;
 const result=mergeConcurrentMemberEdits({base,local,remoteBase:raw,remote});
 assert.equal(result.ok,true);assert.deepEqual(result.profile.members[0].unknownLegacyField,{a:1,b:2});
 remote.members[0].unknownLegacyField.b=3;
 assert.equal(mergeConcurrentMemberEdits({base,local,remoteBase:raw,remote}).ok,false);
});
test("invalid field values cannot be merged",async()=>{
 const {result}=await merge(p=>p.members[0].targetDays=99,p=>p.members[1].note="B");
 assert.equal(result.ok,false);
});
