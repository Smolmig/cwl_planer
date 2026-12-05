// Isolated research only. Never imported by the application or collector.
import {planStrategicRest} from "../cwl-strategic-rest.mjs";
const tag=x=>String(x??"").trim().toUpperCase();
const discounts=[24,48,96];
const first=(plan,id)=>plan.find(d=>d.lineup.includes(id))?.day??null;
const count=(plan,id)=>plan.filter(d=>d.lineup.includes(id)).length;
const changed=(a,b)=>a.flatMap((d,i)=>{
 const added=b[i].lineup.filter(id=>!d.lineup.includes(id)),removed=d.lineup.filter(id=>!b[i].lineup.includes(id));
 return added.length||removed.length?[{day:d.day,added,removed}]:[];
});
function cwlN(p){
 const cells=[...(p.contexts??[]),...(p.previousRhContexts??[])];
 return cells.filter(c=>c.kind==="cwl").reduce((n,c)=>n+c.n,0);
}
// One independent candidate/day per experiment, not a simultaneous subsidy.
// A revealed weaker RH is only an opportunity, never a guaranteed target.
export function compareEarlyOpportunity(input){
 const solve=input.planStandard;
 if(typeof solve!=="function")throw TypeError("solver required");
 let objective;
 const baseline=planStrategicRest({...input,planStandard:a=>{
  if(a.strategicObjective)objective=a.strategicObjective;
  return solve(a);
 }});
 if(!baseline.ok||!objective||baseline.fallback)return {baseline,experiments:[]};
 // With a missing earlier round, absence of an appearance cannot be verified.
 if(baseline.heldDays.length)return {baseline,experiments:[],reason:"unverified_prefix"};
 const {group,members,evidence,registered}=input;
 const started=new Set((group.wars??[]).flatMap(w=>(w.ownRoster??[]).map(m=>tag(m.tag))));
 const profiles=new Map(evidence.profiles.map(p=>[p.id,p]));
 const dayCosts=new Map(objective.dayCosts.map(r=>[r.id,r.costs]));
 const experiments=[];
 for(const m of members){
  const p=profiles.get(m.id),oldFirst=first(baseline.plan,m.id);
  if(!p||!Array.isArray(p.contexts)||!Array.isArray(p.previousRhContexts)||
   [...p.contexts,...p.previousRhContexts].some(c=>!Number.isInteger(c.n)||c.n<1)||
   cwlN(p)!==0||!dayCosts.has(m.id)||!registered.tags.includes(tag(m.playerTag))||
   started.has(tag(m.playerTag))||m.fixed||m.targetDays!=null&&m.targetDays!==""||
   m.rotationWeight==="less"||!oldFirst||oldFirst<=3)continue;
  for(const d of baseline.confirmedDays.filter(d=>d<=3&&d<oldFirst)){
   if(m.statuses?.[d-1]!=="auto")continue;
   const w=group.upcoming.find(w=>w.day===d);
   const lowerRhTargets=w.roster.filter(o=>o.townHall<m.townHall).length;
   const equalRhTargets=w.roster.filter(o=>o.townHall===m.townHall).length;
   if(!lowerRhTargets&&!equalRhTargets)continue;
   for(const discount of discounts){
    const original=dayCosts.get(m.id)[d-1],effective=Math.min(original,discount);
    const candidate=planStrategicRest({...input,planStandard:a=>{
     if(!a.strategicObjective)return solve(a);
     return solve({...a,strategicObjective:{...a.strategicObjective,
      dayCosts:a.strategicObjective.dayCosts.map(row=>row.id!==m.id?row:
       {...row,costs:row.costs.map((v,i)=>i===d-1?Math.max(0,v-discount):v)})}});
    }});
    if(!candidate.ok||candidate.fallback)continue;
    const changes=changed(baseline.plan,candidate.plan),newFirst=first(candidate.plan,m.id);
    // Difference in the original day-cost component only, NOT full
    // objective, expected stars, win probability, or opportunity cost.
    const delta=changes.reduce((sum,c)=>sum+c.added.reduce((n,id)=>n+(dayCosts.get(id)?.[c.day-1]??0),0)
     -c.removed.reduce((n,id)=>n+(dayCosts.get(id)?.[c.day-1]??0),0),0);
    experiments.push({id:m.id,day:d,discount,effective,lowerRhTargets,equalRhTargets,
     beforeFirst:oldFirst,afterFirst:newFirst,beforeCount:count(baseline.plan,m.id),
     afterCount:count(candidate.plan,m.id),earlyOpportunity:newFirst!==null&&newFirst<=3,
     originalDayCostDelta:delta,changes,plan:candidate.plan});
   }
  }
 }
 return {baseline,experiments,calibrated:false};
}
