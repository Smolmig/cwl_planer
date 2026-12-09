// Research-only pure entry point: caller must supply a verified same-cycle
// previous assignment, the current registered roster, and confirmed preparation
// day. No inference from open attacks, timestamps or untrusted client input.
export function compareUrgentLineupRepair({planStandard, members, locks=[], slots, days,
  strategicObjective, preparationDay, previousLineup}={}) {
  if (typeof planStandard !== "function" || !strategicObjective || strategicObjective.repair ||
      !Array.isArray(members) || !Array.isArray(locks) ||
      ![15,30].includes(slots) || ![5,7].includes(days) ||
      !Number.isInteger(preparationDay) || preparationDay<1 || preparationDay>days ||
      locks[preparationDay-1]?.locked ||
      !Array.isArray(previousLineup) || previousLineup.length!==slots ||
      new Set(previousLineup).size!==slots)
    return {ok:false,reason:"repair_reference"};
  const byId=new Map(members.map(m=>[m.id,m]));
  if(byId.size!==members.length || previousLineup.some(id=>!byId.has(id)))
    return {ok:false,reason:"repair_reference"};
  const standard=planStandard({members,locks,slots,days});
  if(!standard.ok)return {ok:false,reason:"hard_rules",conflicts:standard.conflicts};
  const normal=planStandard({members,locks,slots,days,strategicObjective});
  const minimumIds=members.filter(m=>m.participating&&m.cocSyncState!=="former"&&
    String(m.name||"").trim()&&standard.counts[m.id]>0).map(m=>m.id);
  const repaired=planStandard({members,locks,slots,days,strategicObjective:{
    ...strategicObjective,repair:{day:preparationDay,lineup:[...previousLineup],minimumIds}
  }});
  if(!repaired.ok)return {ok:false,reason:"repair_constraints",conflicts:repaired.conflicts};
  const changes=result=>{
    if(!result.ok)return null;
    const lineup=result.dayPlans[preparationDay-1].lineup;
    return {added:lineup.filter(id=>!previousLineup.includes(id)),
      removed:previousLineup.filter(id=>!lineup.includes(id))};
  };
  return {ok:true,day:preparationDay,normal:changes(normal),repair:changes(repaired),
    plan:repaired.dayPlans.map(d=>({day:d.day,lineup:[...d.lineup]})),
    counts:repaired.counts,minimumIds,shadowOnly:true};
}
