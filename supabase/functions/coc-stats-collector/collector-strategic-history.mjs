// Read-only origin recovery. Never grant another tenant access or mutate
// source_clash_tag. Only exact, archived, completed own CWL matches qualify.
import {reconcileClashPerkApiHistory} from "../../../cwl-stats-source-reconciliation.mjs";
const tag=t=>typeof t==="string"?t.trim().toUpperCase():"";
const valid=t=>/^#[0289PYLQGRJCUV]{3,15}$/.test(t);
const same=(a,b)=>a.length===b.length&&new Set(a).size===a.length&&new Set(b).size===b.length&&a.every(x=>b.includes(x));
const stamp=x=>Date.parse(x);
const key=(t,rh,s,d)=>JSON.stringify([t,rh,s,Math.round(d)]);
export function selectVerifiedStrategicHistory({clanId,clanTag,wars=[],attacks=[],missedEvents=[],groups=[],lineups=[],asOf}={}){
 if(!clanId||!valid(clanTag)||!Number.isFinite(asOf)||[wars,attacks,missedEvents,groups,lineups].some(xs=>!Array.isArray(xs)||xs.some(x=>x.clan_id!==clanId)))throw Error("history_scope");
 const attackMap=new Map();
 for(const a of attacks){if(!(stamp(a.created_at)<=asOf))continue;if(!attackMap.has(a.war_key))attackMap.set(a.war_key,[]);attackMap.get(a.war_key).push(a)}
 const witnessed=w=>{
  if(w.source!=="api"||w.war_type!=="cwl"||w.finalized!==true||!String(w.war_key).startsWith("cwl:")||![15,30].includes(w.team_size))return false;
  const warTag=w.war_key.slice(4),season=String(w.started_at).slice(0,7);
  if(!valid(warTag)||!valid(tag(w.opponent_tag))||!Array.isArray(w.roster_tags))return false;
  const g=groups.filter(g=>g.season===season&&g.clan_tag===clanTag&&g.group_json?.clanTag===clanTag&&g.group_json?.season===season&&stamp(g.updated_at)<=asOf);
  if(g.length!==1||!Array.isArray(g[0].group_json.rounds))return false;
  const matches=g[0].group_json.rounds.flatMap(r=>(Array.isArray(r.matches)?r.matches:[]).filter(m=>m.warTag===warTag).map(m=>({day:r.day,m})));
  if(matches.length!==1)return false;
  const {day,m}=matches[0],our=m.clan?.tag===clanTag?m.clan:m.opponent?.tag===clanTag?m.opponent:null,op=our===m.clan?m.opponent:m.clan;
  if(!our||op?.tag!==w.opponent_tag||m.state!=="warEnded"||m.available!==true||m.teamSize!==w.team_size)return false;
  const a=lineups.filter(a=>a.season===season&&a.day===day&&a.war_tag===warTag&&a.state==="warEnded"&&a.team_size===w.team_size&&stamp(a.updated_at)<=asOf);
  if(a.length!==1||!Array.isArray(a[0].lineup_json?.members))return false;
  const members=a[0].lineup_json.members,roster=members.map(x=>tag(x.tag)),stored=w.roster_tags.map(tag);
  if(roster.length!==w.team_size||!roster.every(valid)||!same(roster,stored))return false;
  const expected=[];
  for(const p of members){
   if(!Number.isInteger(p.townHallLevel)||!Array.isArray(p.attacks)||p.attacks.length>1)return false;
   for(const hit of p.attacks){if(!Number.isInteger(hit.stars)||hit.stars<0||hit.stars>3||!Number.isFinite(hit.destructionPercentage)||hit.destructionPercentage<0||hit.destructionPercentage>100)return false;expected.push(key(tag(p.tag),p.townHallLevel,hit.stars,hit.destructionPercentage))}
  }
  const actual=(attackMap.get(w.war_key)||[]).map(h=>key(tag(h.attacker_tag),h.attacker_th,h.stars,h.destruction));
  return expected.length===our.attacks&&same(expected,actual);
 };
 const eligible=wars.filter(w=>w.finalized===true&&stamp(w.started_at)<=asOf&&stamp(w.updated_at)<=asOf);
 const trusted=new Set(eligible.filter(w=>w.source_clash_tag===clanTag||w.source_clash_tag==null&&witnessed(w)).map(w=>w.war_key));
 // Untagged imports can enrich a witnessed API war only through verified
 // full attack identity reconciliation, never independently enter evidence.
 const candidates=eligible.filter(w=>trusted.has(w.war_key)||w.source_clash_tag==null&&w.source==="import"&&w.war_type==="cwl");
 const keys=new Set(candidates.map(w=>w.war_key));
 const before=reconcileClashPerkApiHistory(candidates,attacks.filter(a=>keys.has(a.war_key)&&stamp(a.created_at)<=asOf),missedEvents.filter(m=>keys.has(m.war_key)&&stamp(m.created_at)<=asOf));
 const conflicts=new Set(before.conflicts.map(c=>c.importKey));
 const selected=before.wars.filter(w=>trusted.has(w.war_key)&&!conflicts.has(w.war_key));
 const accepted=new Set(selected.map(w=>w.war_key));
 return {wars:selected.map(w=>({...w,source_clash_tag:clanTag})),attacks:before.attacks.filter(a=>accepted.has(a.war_key)),missedEvents:before.missedEvents.filter(m=>accepted.has(m.war_key))};
}
