"use strict";
// Clanverwaltung (Zeilen-Zusammenfassung, offene Fälle) und Goldpass-Zugriff vs EXECUTED originals of cloud-app.html (v1.74.0).
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const html=fs.readFileSync(path.join(root,"tests","fixtures","legacy-cloud-app-rules-v1.74.0.js"),"utf8").replaceAll("3★-Quote","Hitrate"); // einzige bewusste Abweichung vom Original: Bezeichnung laut Oliver, 24.12.2026
const R=require(path.join(root,"cwl-plan-rules.js"));
function extract(name){
  const start=html.search(new RegExp("^function "+name+"\\(","m"));
  assert.ok(start>=0,"legacy function "+name+" not found in the frozen v1.74.0 fixture");
  let i=html.indexOf("){",start)+1,depth=0;
  for(let j=i;j<html.length;j++){const c=html[j];if(c==="{")depth++;else if(c==="}"&&--depth===0)return html.slice(start,j+1)}
  throw new Error("unbalanced "+name);
}
const load=(names,cloud)=>new Function("window",names.map(extract).join("\n")+"\nreturn {"+names.join(",")+"}")({CWLCloud:cloud});

test("managementOpenCases / managementRowSummary equal the executed originals over a full state matrix",()=>{
  const f=load(["managementOpenCases","managementRowSummary"],{});
  const states=[undefined,"open","acknowledged","exception"],kinds=["return_rank","performance","loyalty","other"];
  const caseSets=[[],...states.map(s=>[{kind:"performance",state:s}]),...kinds.flatMap(k=>states.map(s=>[{kind:k,state:s}])),
    [{kind:"performance",state:"exception"},{kind:"loyalty",state:"exception"}],[{kind:"performance",state:"acknowledged"},{kind:"loyalty",state:"exception"}],
    [{kind:"performance",state:"acknowledged"},{kind:"loyalty"}],[{kind:"return_rank"},{kind:"performance"}]];
  const notes=["","Belegte Clanzeit 20/30 Tage · API-AG 12/20 · 7/12 3★","anderer Text"];
  const quals=[undefined,{timeOK:true,countOK:true,quoteOK:true},{timeOK:false,countOK:true,quoteOK:true},{timeOK:true,countOK:false,quoteOK:true},{timeOK:true,countOK:true,quoteOK:false},{timeOK:false,countOK:false,quoteOK:false}];
  let n=0,distinct=new Set();
  for(const reviewCases of [...caseSets,undefined])for(const promotionNote of notes)for(const rank of ["unknown","elder","member","coLeader"])
  for(const promotionStatus of [undefined,"Nachweise offen","Daten prüfen","Empfohlen"])for(const performanceQualification of quals){
    const person={reviewCases,promotionNote,rank,promotionStatus,performanceQualification};
    const oldOpen=f.managementOpenCases(person),mineOpen=R.managementOpenCases(person);
    assert.deepEqual(mineOpen,oldOpen);
    const old=f.managementRowSummary(person,oldOpen),mine=R.managementRowSummary(person,mineOpen);
    assert.deepEqual(mine,old,JSON.stringify(person));
    distinct.add(old[0]+"|"+old[1].slice(0,20));n++;
  }
  assert.ok(n>1000&&distinct.size>=10,"covered "+n+" states with "+distinct.size+" distinct outcomes");
  assert.deepEqual(R.managementRowSummary({},[]),["Keine Empfehlung","Derzeit keine belegte Beförderungsempfehlung"],"no evidence = no recommendation");
});

test("goldpassAccess equals goldpassContext/activityGoldpassContext (owner + API clan only), fail-closed",()=>{
  const bools=[true,false];
  for(const active of bools)for(const owner of bools)for(const api of bools){
    const cloud={active,isOwner:()=>owner,hasApiClan:()=>api,getActiveClanId:()=>"c1",getActiveClanTag:()=>"#X",getGoldpassSession:()=>"gp",getActivitySession:()=>"act"};
    const f=load(["goldpassContext","activityGoldpassContext"],cloud);
    const mine={active,isOwner:owner,hasApiClan:api,clanId:"c1",clanTag:"#X",goldpassSession:"gp",activitySession:"act"};
    assert.deepEqual(R.goldpassAccess(mine),f.goldpassContext(),JSON.stringify({active,owner,api}));
    assert.deepEqual(R.goldpassAccess(mine,"activity"),f.activityGoldpassContext());
  }
  assert.equal(R.goldpassAccess({active:true,isOwner:true}),null,"unknown API-clan state = no access");
  assert.equal(R.goldpassAccess(null),null);assert.equal(R.goldpassAccess({active:true,hasApiClan:true}),null,"viewer/editor never");
});

test("raffle logic is reused from cwl-goldpass-core.mjs, not copied into the shared rules module",()=>{
  const rules=fs.readFileSync(path.join(root,"cwl-plan-rules.js"),"utf8");
  assert.ok(!/raffleTicketBreakdown|rafflePreview|sampleRaffle|getRandomValues/.test(rules),"ticket/draw logic stays in cwl-goldpass-core.mjs");
  assert.ok(!/evaluatePromotion|evaluateLoyalty|normalizeRules/.test(rules),"promotion/loyalty evaluation stays in clan-management-core.js");
});
