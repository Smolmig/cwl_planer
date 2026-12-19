"use strict";
// Einsätze/Rotation/Verfügbarkeit: rules of the shared module vs the EXECUTED originals of cloud-app.html (v1.74.0).
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8");
const R=require(path.join(root,"cwl-plan-rules.js"));
function extract(name){
  const start=html.search(new RegExp("^function "+name+"\\(","m"));
  assert.ok(start>=0,"legacy function "+name+" not found in cloud-app.html (renamed? update docs/APP_SHELL_PARITY_MATRIX.md)");
  let i=html.indexOf("{",start),depth=0;
  for(let j=i;j<html.length;j++){const c=html[j];if(c==="{")depth++;else if(c==="}"&&--depth===0)return html.slice(start,j+1)}
  throw new Error("unbalanced "+name);
}
const NAMES=["effectiveStatus","memberById","duplicateNameKeys","isDuplicateMember","displayMemberName","sortIdsByMemberOrder","futureEligibilityCount","fairnessCandidateScore","rotationStats","rotationWeightLabel","availabilityLabel","setFirstDay","setOutFromDay"];
function legacy(state,lastPlan={counts:{}}){
  const toasts=[];
  const src=NAMES.map(extract).join("\n")+"\nreturn {"+NAMES.join(",")+"}";
  const fns=new Function("state","lastPlan","showToast","renderAll","renderMembers",src)(state,lastPlan,t=>toasts.push(t),()=>{},()=>{});
  return {fns,toasts};
}
const mem=(id,o={})=>({id,name:"Spieler "+id,playerTag:"#T"+id,participating:true,fixed:false,statuses:[],priority:0,...o});
const profile=()=>({
  members:[mem("a"),mem("b",{name:"Doppelt",playerTag:"#B"}),mem("c",{name:" doppelt "}),mem("d",{participating:false}),mem("e",{fixed:true,statuses:["out","auto","out"]}),mem("f",{name:"  ",statuses:[]}),
    mem("g",{statuses:[undefined,"out","in","out",,"auto"],priority:3,rotationWeight:"preferred"}),mem("h",{rotationWeight:"less",targetDays:9}),mem("i",{rotationWeight:"balanced",priority:5,targetDays:2}),mem("j",{priority:2,firstDay:2,outFromDay:5})],
  archivedMembers:[mem("old1",{name:"Ausgetreten"}),mem("old2",{name:"Doppelt",playerTag:"#O"})],
  locks:[],config:{slots:2,days:7}});
const counts={a:3,b:2,c:2,d:5,e:4,g:1,h:0,i:2,j:3};

test("effectiveStatus / futureEligibilityCount / fairnessCandidateScore / rotationStats equal the executed originals",()=>{
  for(const days of [5,7]){
    const p=profile();p.config.days=days;
    const {fns}=legacy(JSON.parse(JSON.stringify(p)),{counts});
    const live=JSON.parse(JSON.stringify(p)),{fns:f2}=legacy(live,{counts});
    for(const m of live.members)for(let d=0;d<days;d++){
      assert.equal(R.effectiveStatus(m,d),f2.effectiveStatus(m,d),m.id+" d"+d);
      assert.equal(R.futureEligibilityCount(live,m,d),f2.futureEligibilityCount(m,d));
      assert.deepEqual(R.fairnessCandidateScore(live,m,d,counts),f2.fairnessCandidateScore(m,d,counts));
    }
    assert.deepEqual(R.rotationStats(live,counts),f2.rotationStats());
    assert.ok(fns);
  }
  const empty={members:[mem("x",{fixed:true}),mem("y",{participating:false})],archivedMembers:[],config:{days:7}};
  assert.equal(R.rotationStats(empty,{}),null);assert.equal(legacy(JSON.parse(JSON.stringify(empty)),{counts:{}}).fns.rotationStats(),null,"no rotating member = no statistic (same as old app)");
});

test("rotationWeightLabel / availabilityLabel / displayMemberName / sortIdsByMemberOrder equal the executed originals",()=>{
  const p=profile(),{fns}=legacy(JSON.parse(JSON.stringify(p)),{counts});
  const state=JSON.parse(JSON.stringify(p)),{fns:f}=legacy(state,{counts});
  for(const m of [...state.members,...state.archivedMembers,{rotationWeight:"x",priority:0},{rotationWeight:"preferred"},{priority:-1}]){
    assert.equal(R.rotationWeightLabel(m),f.rotationWeightLabel(m),JSON.stringify(m));
    if(m.id)assert.equal(R.availabilityLabel(state,m),f.availabilityLabel(m),m.id);
    if(m.name)assert.equal(R.displayMemberName(state,m),f.displayMemberName(m),m.id);
  }
  assert.equal(R.displayMemberName(state,null),f.displayMemberName(null));
  const ids=["old2","zzz","j","b","c","old1","a","e","unknown2"];
  assert.deepEqual(R.sortIdsByMemberOrder(state,ids),f.sortIdsByMemberOrder(ids));
  assert.deepEqual(R.sortIdsByMemberOrder(state,[]),f.sortIdsByMemberOrder([]));
  assert.ok(fns);
});

test("setFirstDay / setOutFromDay equal the executed originals (validation, status reset, no input mutation)",()=>{
  const values=[0,null,undefined,1,2,3,5,6,7,8];
  for(const first of [null,undefined,2,4])for(const out of [null,undefined,3,6])for(const v of values)for(const which of ["setFirstDay","setOutFromDay"]){
    const base=mem("m",{firstDay:first,outFromDay:out,statuses:["out","out","out","out","out","out","out"]});
    const live=JSON.parse(JSON.stringify(base)),before=JSON.stringify(base);
    const {fns,toasts}=legacy({members:[live],archivedMembers:[],config:{days:7}});
    fns[which](live,v);
    const mine=R[which](base,v);
    assert.equal(JSON.stringify(base),before,"pure: input not mutated");
    const okOld=toasts.length===0;
    assert.equal(mine.ok,okOld,which+JSON.stringify([first,out,v]));
    if(!okOld)assert.equal(mine.error,toasts[0]);
    assert.deepEqual(JSON.parse(JSON.stringify(mine.member)),JSON.parse(JSON.stringify(live)),which+" result "+JSON.stringify([first,out,v]));
  }
});
