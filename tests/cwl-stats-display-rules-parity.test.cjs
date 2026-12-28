"use strict";
// Statistik-Darstellungsregeln (unbekannt ≠ 0) vs the EXECUTED originals of cloud-app.html (v1.74.0).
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
const NAMES=["normalizePlayerTag","allKnownMembers","memberMetric","memberFormMode","memberMetricValue","currentCwlTripleRate","currentCwlDisplayProgress"];
function legacy({state,lastPlan,cloud}){
  const src=NAMES.map(extract).join("\n")+"\nreturn {"+NAMES.join(",")+"}";
  return new Function("state","lastPlan","window",src)(state,lastPlan,{CWLCloud:cloud});
}
// small deterministic PRNG so the matrix is reproducible
let seed=12345;const rnd=()=>(seed=(seed*1664525+1013904223)>>>0)/2**32;
const pick=a=>a[Math.floor(rnd()*a.length)];

test("memberMetric / memberFormMode / memberMetricValue equal the executed originals",()=>{
  const prefs=[undefined,"cw","cwl","combined","stars","triples","reliability","bogus"],sorts=[undefined,"form-cw","form-combined","recent-stars","name","form-cwl"],configs=[undefined,"form-cw","manual"];
  for(const metric of prefs)for(const sort of sorts)for(const configSort of configs){
    const f=legacy({state:{config:{memberSort:configSort}},lastPlan:null,cloud:{getMemberMetricPreference:()=>metric,getMemberSortPreference:()=>sort}});
    assert.equal(R.memberMetric({metric,sort,configSort}),f.memberMetric(),JSON.stringify([metric,sort,configSort]));
  }
  const f=legacy({state:{config:{}},lastPlan:null,cloud:{}});
  for(const metric of ["cw","cwl","combined","stars","triples","reliability","x"])assert.equal(R.memberFormMode(metric),f.memberFormMode(metric));
  const buckets=[null,undefined,{},{attacks:0,formIndex:80},{attacks:5,formIndex:80.6,tier:1},{attacks:5,performanceIndex:55.4,tier:2},{attacks:5,formIndex:null,performanceIndex:70,tier:2},{attacks:5,formIndex:80,tier:3},{attacks:5,formIndex:80,historical:true},
    {attacks:4,averageStars:2.456,hitRate:61.5,formIndex:0,tier:0},{attacks:4,averageStars:NaN,tier:1},{currentReliability:93.2},{currentReliability:NaN},{currentReliability:0},{attacks:3,hitRate:0,tier:1}];
  for(const b of buckets)for(const metric of ["cw","cwl","combined","stars","triples","reliability"])assert.equal(R.memberMetricValue(b,metric),f.memberMetricValue(b,metric),JSON.stringify([b,metric]));
  assert.equal(R.memberMetricValue({attacks:0,formIndex:0},"combined"),null,"no attacks is unknown, never 0");
});

test("currentCwlTripleRate equals the executed original (only documented attacks count)",()=>{
  const results={1:{"#A":{stars:3},"#B":{stars:2}},2:{"#A":{stars:3,missed:false},"#B":{missed:true,stars:0}},3:{"#A":{stars:2},"#B":{stars:"3"}},4:null,5:{"#A":{stars:1.5}}};
  const f=legacy({state:{config:{}},lastPlan:null,cloud:{getPlayedAttackResults:()=>results}});
  for(const tag of ["#A","a"," #b","#B","#C","",null,undefined])assert.deepEqual(R.currentCwlTripleRate(results,tag),f.currentCwlTripleRate(tag),String(tag));
  const e=legacy({state:{config:{}},lastPlan:null,cloud:{getPlayedAttackResults:()=>null}});
  assert.deepEqual(R.currentCwlTripleRate(null,"#A"),e.currentCwlTripleRate("#A"));
  assert.match(R.currentCwlTripleRate({},"#A").label,/noch keine belegten Angriffe/,"no evidence is stated, not shown as 0 %");
});

test("currentCwlDisplayProgress equals the executed original over randomised CWL states (unknown stays unknown)",()=>{
  let cases=0,withUnknown=0,withMissed=0,notIdentifiable=0;
  for(let n=0;n<400;n++){
    const days=pick([5,7]),count=3+Math.floor(rnd()*5);
    const members=Array.from({length:count},(_,i)=>({id:"m"+i,name:"S"+i,playerTag:pick(["#T"+i,"#T"+i,"#T"+i,"#DUP","","  #t"+i+" "])}));
    const archived=rnd()<0.4?[{id:"old",name:"Alt",playerTag:rnd()<0.5?"#DUP":"#OLD"}]:[];
    const locks=Array.from({length:days},()=>({locked:rnd()<0.4,lineup:[]}));
    const dayPlans=Array.from({length:days},(_,d)=>({day:d+1,lineup:[...members,...archived].filter(()=>rnd()<0.5).map(m=>m.id)}));
    const results={};
    for(let d=1;d<=days;d++){if(rnd()<0.2)continue;results[d]={};for(const m of [...members,...archived]){const tag=(m.playerTag||"").trim().toUpperCase().replace(/\s+/g,"");const norm=tag?(tag.startsWith("#")?tag:"#"+tag):"";if(!norm||rnd()<0.3)continue;
      results[d][norm]=pick([{stars:3,state:"warEnded"},{stars:0,state:"warEnded"},{stars:2,state:"inWar"},{missed:true,state:"warEnded"},{missed:true,state:"inWar"},{stars:7,state:"warEnded"},{stars:-1},{stars:"3"}])}}
    const state={members,archivedMembers:archived,locks,config:{days}},lastPlan={dayPlans,counts:{},playedCounts:{}};
    const f=legacy({state:JSON.parse(JSON.stringify(state)),lastPlan,cloud:{active:true}});
    const old=f.currentCwlDisplayProgress(results);
    const mine=R.currentCwlDisplayProgress(JSON.parse(JSON.stringify(state)),lastPlan,results,{cloudActive:true});
    assert.deepEqual([...mine.entries()],[...old.entries()],"case "+n);
    cases++;for(const v of mine.values()){if(v.unknown)withUnknown++;if(v.missed)withMissed++;if(!v.identifiable)notIdentifiable++}
  }
  assert.ok(cases===400&&withUnknown>50&&withMissed>50&&notIdentifiable>20,"matrix exercised unknown/missed/duplicate-tag cases: "+[withUnknown,withMissed,notIdentifiable]);
  // gates
  const state={members:[],archivedMembers:[],locks:[],config:{days:7}};
  assert.equal(R.currentCwlDisplayProgress(state,{dayPlans:[]},{},{cloudActive:false}),null);
  assert.equal(R.currentCwlDisplayProgress(state,null,{},{cloudActive:true}),null);
  assert.equal(R.currentCwlDisplayProgress(state,{dayPlans:[]},{},{}),null,"unknown cloud state = no progress claim");
  assert.equal(legacy({state,lastPlan:null,cloud:{active:true}}).currentCwlDisplayProgress({}),null);
});
