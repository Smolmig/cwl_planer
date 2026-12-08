// Research-only comparison: intentionally not imported by the browser,
// Collector, live assignment publisher, or checked member-rule save path.
import {planStrategicRest} from "./cwl-strategic-rest.mjs";

// Existing heuristic: 24 cost points per missing RH on a confirmed opponent,
// 12 on a provisional day. These hypotheses add to that cost, never replace
// attack evidence, reliability, rotation, medal or stability costs.
export const RH_RESEARCH_VARIANTS=Object.freeze([
 Object.freeze({id:"current",confirmedExtra:0,provisionalExtra:0}),
 Object.freeze({id:"moderate-unknown",confirmedExtra:0,provisionalExtra:6}),
 Object.freeze({id:"moderate-all",confirmedExtra:6,provisionalExtra:12})
]);
const sum=xs=>xs.reduce((a,b)=>a+b,0);
function summarize(plan,members){
 const byId=new Map(members.map(m=>[m.id,m]));
 const counts=Object.fromEntries(members.map(m=>[m.id,0]));
 const days=plan.map(d=>{
  const rhs={};
  for(const id of d.lineup){
   const m=byId.get(id);
   if(!m||!Number.isInteger(m.townHall))throw Error("invalid research lineup");
   counts[id]++;
   rhs[m.townHall]=(rhs[m.townHall]||0)+1;
  }
  return {day:d.day,slots:d.lineup.length,rhTotal:sum(d.lineup.map(id=>byId.get(id).townHall)),rhs};
 });
 return {days,counts,rhTotal:sum(days.map(d=>d.rhTotal)),slots:sum(days.map(d=>d.slots))};
}

export function compareStrategicRhVariants(input){
 if(!input||typeof input.planStandard!=="function"||!Array.isArray(input.members))
  throw Error("research comparison requires the real solver and members");
 const confirmed=new Set((input.group?.upcoming||[]).map(w=>w.day));
 const byId=new Map(input.members.map(m=>[m.id,m]));
 const standard=input.planStandard;
 const runs=[];
 for(const variant of RH_RESEARCH_VARIANTS){
  let adjustedRows=0,maxAddedCost=0;
  const wrapped=args=>{
   const objective=args.strategicObjective;
   if(!objective||variant.id==="current")return standard(args);
   // Derive the highest RH from exactly the same eligible players that
   // generated the production day costs, not the complete member list.
   const rows=objective.dayCosts;
   const levels=rows.map(row=>byId.get(row.id)?.townHall);
   if(!levels.length||levels.some(x=>!Number.isInteger(x)||x<3||x>30))
    throw Error("invalid research objective");
   const maxRh=Math.max(...levels);
   const dayCosts=rows.map((row,i)=>{
    const deficit=maxRh-levels[i];
    const costs=row.costs.map((cost,j)=>{
     if(!Number.isSafeInteger(cost)||cost<0)throw Error("invalid research cost");
     const extra=deficit*(confirmed.has(j+1)?variant.confirmedExtra:variant.provisionalExtra);
     if(extra>0){adjustedRows++;maxAddedCost=Math.max(maxAddedCost,extra)}
     return cost+extra;
    });
    return {...row,costs};
   });
   return standard({...args,strategicObjective:{...objective,dayCosts}});
  };
  const result=planStrategicRest({...input,planStandard:wrapped});
  if(!result.ok){
   if(variant.id==="current")return {ok:false,reason:result.reason,runs:[]};
   runs.push({variant:variant.id,ok:false,reason:result.reason});continue;
  }
  const metrics=summarize(result.plan,input.members);
  const baseline=runs[0];
  const changed=baseline?result.plan.map((d,i)=>({
   day:d.day,added:d.lineup.filter(id=>!baseline.plan[i].lineup.includes(id)),
   removed:baseline.plan[i].lineup.filter(id=>!d.lineup.includes(id))
  })):result.plan.map(d=>({day:d.day,added:[],removed:[]}));
  runs.push({variant:variant.id,ok:true,plan:result.plan,confirmedDays:result.confirmedDays,
   provisionalDays:result.provisionalDays,heldDays:result.heldDays,fallback:result.fallback,
   metrics,changed,changedSlots:sum(changed.map(d=>d.added.length)),
   countDelta:baseline?Object.fromEntries(Object.entries(metrics.counts).map(([id,n])=>[id,n-baseline.metrics.counts[id]])):Object.fromEntries(Object.keys(metrics.counts).map(id=>[id,0])),
   adjustedRows,maxAddedCost});
 }
 return {ok:true,mode:input.mode,calibrated:false,runs};
}
