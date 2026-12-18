"use strict";
// Roster rules of the shared module, characterised by EXECUTING the original functions of cloud-app.html (v1.74.0).
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8");
const R=require(path.join(root,"cwl-plan-rules.js"));
function extract(name,async=false){
  const start=html.search(new RegExp("^"+(async?"async ":"")+"function "+name+"\\(","m"));
  assert.ok(start>=0,"legacy function "+name+" not found in cloud-app.html (renamed? update docs/APP_SHELL_PARITY_MATRIX.md)");
  let i=html.indexOf("{",start),depth=0;
  for(let j=i;j<html.length;j++){const c=html[j];if(c==="{")depth++;else if(c==="}"&&--depth===0)return html.slice(start,j+1)}
  throw new Error("unbalanced "+name);
}
const NAMES=["manualRosterRestricted","apiManagedRosterMember","manualStrengthAllowed","reviewLockedForVize","usedInLockedDay","removeMembers"];
function legacy(state,env){
  const toasts=[];
  const window={CWLCloud:{active:env.cloudActive,hasApiClan:()=>env.hasApiClan,isEmergencyEditing:()=>env.emergencyEditing,isPlanLocked:()=>env.planLocked,isOwner:()=>env.owner}};
  const src=NAMES.map(n=>extract(n)).join("\n")+"\nreturn {"+NAMES.join(",")+"}";
  const fns=new Function("state","window","showToast","openRulePanels","selectedMembers",src)(state,window,t=>toasts.push(t),new Set(),new Set());
  return {fns,toasts};
}
const mem=(id,o={})=>({id,name:"S"+id,playerTag:"#T"+id,townHall:15,threeStar:"medium",statuses:[],participating:true,...o});
const mk=()=>({members:[mem("a",{cocOrder:1}),mem("b",{cocOrder:2,cocSyncState:"former"}),mem("c"),mem("d",{playerTag:"",cocOrder:4}),mem("e",{cocOrder:5})],archivedMembers:[mem("old")],
  locks:[{locked:true,lineup:["a","c"]},{locked:false,lineup:[]},{locked:true,lineup:["e","old"]}],config:{slots:2,days:3}});

test("manualRosterRestricted / apiManagedRosterMember / manualStrengthAllowed equal the executed originals",()=>{
  const bools=[true,false];
  for(const cloudActive of bools)for(const hasApiClan of bools)for(const emergencyEditing of bools){
    const env={cloudActive,hasApiClan,emergencyEditing,planLocked:false,owner:true};
    const {fns}=legacy(mk(),env);
    assert.equal(R.manualRosterRestricted(env),Boolean(fns.manualRosterRestricted()),JSON.stringify(env));
    assert.equal(R.manualStrengthAllowed(env),Boolean(fns.manualStrengthAllowed()),JSON.stringify(env));
    for(const m of [...mk().members,null,undefined,{playerTag:"#X",cocOrder:"3"},{playerTag:"#X",cocOrder:0}])
      assert.equal(R.apiManagedRosterMember(m,env),Boolean(fns.apiManagedRosterMember(m)),JSON.stringify([env,m]));
  }
  assert.equal(R.manualRosterRestricted({}),false,"unknown state is not restricted by an API clan we cannot prove");
  assert.equal(R.manualStrengthAllowed({}),true);
});

test("removeMembers equals the executed original for every combination (blocking, archive vs delete, no mutation)",()=>{
  const bools=[true,false];
  const batches=[["a"],["c"],["c","d"],["d"],["b"],["e","d"],["zzz"],[],["a","c","d"],["old"]];
  let blocked=0,archivedCases=0;
  for(const cloudActive of bools)for(const hasApiClan of bools)for(const emergencyEditing of bools)for(const planLocked of bools)for(const owner of bools)for(const ids of batches){
    const env={cloudActive,hasApiClan,emergencyEditing,planLocked,owner};
    const state=mk(),{fns,toasts}=legacy(state,env);
    const before=JSON.stringify(mk());
    const old=fns.removeMembers(new Set(ids));
    const reviewLocked=Boolean(fns.reviewLockedForVize());
    const input=mk(),snapshot=JSON.stringify(input);
    const mine=R.removeMembers(input,new Set(ids),{...env,reviewLocked});
    assert.equal(JSON.stringify(input),snapshot,"pure: the input profile is not mutated");
    assert.equal(Boolean(old.blocked),Boolean(mine.blocked),JSON.stringify([env,ids]));
    assert.equal(old.archived,mine.archived,JSON.stringify([env,ids]));assert.equal(old.removed,mine.removed,JSON.stringify([env,ids]));
    assert.deepEqual(mine.members,state.members,"roster after removal "+JSON.stringify([env,ids]));
    assert.deepEqual(mine.archivedMembers,state.archivedMembers,"archive after removal "+JSON.stringify([env,ids]));
    if(old.blocked){blocked++;assert.equal(toasts[0],mine.toast)}else{assert.equal(mine.toast,null);if(old.archived)archivedCases++}
    assert.ok(before!==undefined);
  }
  assert.ok(blocked>=40&&archivedCases>=100,"matrix covers blocked and archived outcomes: "+blocked+"/"+archivedCases);
  const unknownReview=R.removeMembers(mk(),["c"],{cloudActive:false,hasApiClan:false});
  assert.equal(unknownReview.blocked,"review","unknown plan-lock state fails closed");
});
