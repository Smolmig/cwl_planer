// Read-only bounded live evidence for the normal-war archive.
// No tags, names, raw fields, scores, exact times or provider errors in output.
import {buildFinalNormalWarReport} from "./collector-normal-war-report.mjs";
import {clashDate,tag,validTag} from "./collector-core.mjs";
export const MAX_NORMAL_PROBE_CLANS=5;
const STATES=new Set(["notInWar","preparation","inWar","warEnded"]);
const FAILURE=new Set(["invalid_linked_clan_tag","incomplete_war_identity","incomplete_war_roster","invalid_war_roster","war_key_too_long","invalid_attacker_townhall","invalid_attacks_count","incomplete_attack_evidence","invalid_defender_townhall","incomplete_normal_war_report"]);
export async function probeNormalWarApi(clanTags,read,{now=Date.now()}={}){
 if(!Array.isArray(clanTags)||typeof read!=="function"||!Number.isFinite(now))throw Error("invalid_probe_context");
 const candidates=[...new Set(clanTags.filter(t=>typeof t==="string"&&validTag(t)&&tag(t)===t))].slice(0,MAX_NORMAL_PROBE_CLANS);
 const report={mode:"normal-war-probe",requests:0,states:{},statuses:{},outcomes:{},failureClasses:{},verifiedFinalReports:0};
 const inc=(bag,k)=>bag[k]=(bag[k]||0)+1;
 for(const clan of candidates){
  report.requests++;
  let reply;try{reply=await read("/clans/"+encodeURIComponent(clan)+"/currentwar")}catch{}
  const status=Number.isInteger(reply?.status)&&reply.status>=100&&reply.status<=599?String(reply.status):reply?.status==="invalid_json"?"invalid_json":"network_error";
  inc(report.statuses,status);
  if(status!=="200"){inc(report.outcomes,"unavailable");continue}
  const raw=reply.body;
  const state=STATES.has(raw?.state)?raw.state:"unknown";
  inc(report.states,state);
  if(state==="unknown"){inc(report.outcomes,"invalid_state");continue}
  if(state!=="warEnded"){inc(report.outcomes,"not_final");continue}
  if(raw.attacksPerMember!==2||["cwl","league","friendly"].includes(String(raw.type||"").toLowerCase())){
   inc(report.outcomes,"not_eligible_two_attack_war");continue;
  }
  const end=clashDate(raw.endTime);
  if(end&&Date.parse(end)>now-60000){inc(report.outcomes,"settling");continue}
  try{
   const built=buildFinalNormalWarReport(raw,clan,{now});
   if(!built){inc(report.outcomes,"not_verified");continue}
   report.verifiedFinalReports++;inc(report.outcomes,"verified");
  }catch(e){
   const reason=FAILURE.has(e?.message)?e.message:"invalid_report";
   inc(report.failureClasses,reason);inc(report.outcomes,"invalid_report");
  }
 }
 return report;
}
