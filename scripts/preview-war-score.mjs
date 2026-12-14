// Offline only. One already reconciled, finalized normal war. Do not mix
// rosters, hits, or partial exports from different source revisions.
import { scoreOutcome } from "../cwl-stats-archive.mjs";

function sideScore(side, opponents, size) {
  if (side?.complete !== true || !Array.isArray(side.hits) || side.hits.length !== side.used ||
      side.used > size*2 || !Array.isArray(side.lineup) || side.lineup.length !== size) return null;
  const roster=new Set(side.lineup);
  if(roster.size!==size || side.lineup.some(t=>typeof t!=="string" || !t.trim() || opponents.has(t))) return null;
  const best=new Map(), slots=new Set();
  for (const hit of side.hits) {
    if(!hit || !roster.has(hit.attacker) || !opponents.has(hit.defender) ||
       ![1,2].includes(hit.slot) || !Number.isInteger(hit.stars) || hit.stars<0 || hit.stars>3 ||
       !Number.isInteger(hit.destruction) || hit.destruction<0 || hit.destruction>100 ||
       (hit.stars===3)!==(hit.destruction===100)) return null;
    const slot=JSON.stringify([hit.attacker,hit.slot]);
    if(slots.has(slot)) return null;
    slots.add(slot);
    const prev=best.get(hit.defender);
    if(!prev || hit.stars>prev.stars || (hit.stars===prev.stars && hit.destruction>prev.destruction))
      best.set(hit.defender,hit);
  }
  let stars=0, destruction=0;
  for(const hit of best.values()){stars+=hit.stars;destruction+=hit.destruction}
  return {stars,destruction:destruction/size};
}

export function previewWarScore(war) {
  const {teamSize,own,enemy}=war;
  if(war.type!=="normal" || !war.key || war.finalized!==true || war.conflict || war.result!=null ||
     !Number.isInteger(teamSize) || teamSize<1 || teamSize>50 ||
     ![own,enemy].every(side=>side?.warKey===war.key && Array.isArray(side.lineup))) return null;
  const a=sideScore(own,new Set(enemy.lineup),teamSize);
  const b=sideScore(enemy,new Set(own.lineup),teamSize);
  if(!a || !b) return null;
  return {own:a,enemy:b,result:scoreOutcome(teamSize,a.stars,b.stars,a.destruction,b.destruction)};
}
