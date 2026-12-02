// #268: strictly validated two-sided final normal-war report.
// No mutation, no reconstruction from incomplete historical stats.
import {buildWarSnapshot,clashDate,tag,validTag} from "./collector-core.mjs";
const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const pct=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=100;
const requiredName=v=>typeof v==="string"&&v.trim().length>0&&v.length<=100;
const fail=()=>{throw Error("incomplete_normal_war_report")};
const badge=side=>{
 const url=side?.badgeUrls?.medium??side?.badgeUrl;
 return typeof url==="string"&&/^https:\/\/api-assets\.clashofclans\.com\//.test(url)&&url.length<=500?url:null;
};
export function buildFinalNormalWarReport(raw,clanTag,{now=Date.now()}={}){
 // A documented two-slot war is required. Unknown war types/slot counts
 // never qualify on the strength of a missing field or a default.
 if(!raw||raw.state!=="warEnded"||raw.attacksPerMember!==2||
  ["cwl","league","friendly"].includes(String(raw.type||"").toLowerCase()))return null;
 const snapshot=buildWarSnapshot(raw,clanTag,{warType:"normal",now});
 if(!snapshot)return null;
 const ownTag=tag(clanTag),own=tag(raw.clan?.tag)===ownTag?raw.clan:raw.opponent;
 const enemy=own===raw.clan?raw.opponent:raw.clan,size=raw.teamSize;
 const start=clashDate(raw.startTime),end=clashDate(raw.endTime);
 if(!integer(size,5,50)||size%5!==0||!own||!enemy||
    tag(own.tag)===tag(enemy.tag)||!snapshot.war.missed_log_complete)fail();
 const globalOrders=new Set(),allTags=new Set();
 const reportSide=(side,other)=>{
  if(!validTag(side.tag)||!requiredName(side.name)||!integer(side.stars,0,size*3)||
   !pct(side.destructionPercentage)||!integer(side.attacks,0,size*2)||
   !Array.isArray(side.members)||side.members.length!==size)fail();
  const defenders=new Set(other.members.map(m=>tag(m.tag))),positions=new Set();
  let used=0;
  const members=side.members.map(member=>{
   const playerTag=tag(member.tag);
   // Official API spells townhallLevel; the renderer uses townHallLevel.
   const townHall=member.townhallLevel??member.townHallLevel;
   if(!validTag(playerTag)||allTags.has(playerTag)||!requiredName(member.name)||
    !integer(townHall,3,30)||!integer(member.mapPosition,1,size)||positions.has(member.mapPosition))fail();
   allTags.add(playerTag);positions.add(member.mapPosition);
   const attacks=member.attacks===undefined?[]:member.attacks;
   if(!Array.isArray(attacks)||attacks.length>2)fail();
   const clean=attacks.map(a=>{
    if(!a||tag(a.attackerTag)!==playerTag||!defenders.has(tag(a.defenderTag))||
     !integer(a.stars,0,3)||!pct(a.destructionPercentage)||
     !integer(a.order,1,size*4)||globalOrders.has(a.order))fail();
    globalOrders.add(a.order);used++;
    return {attackerTag:playerTag,defenderTag:tag(a.defenderTag),
     stars:a.stars,destructionPercentage:a.destructionPercentage,order:a.order,
     duration:integer(a.duration,0,600)?a.duration:null};
   }).sort((a,b)=>a.order-b.order);
   return {tag:playerTag,name:member.name,mapPosition:member.mapPosition,
    townHallLevel:townHall,attacks:clean,missed:2-clean.length};
  }).sort((a,b)=>a.mapPosition-b.mapPosition);
  if(used!==side.attacks)fail();
  return {tag:tag(side.tag),name:side.name,badgeUrl:badge(side),stars:side.stars,
   destructionPercentage:side.destructionPercentage,attacks:used,members};
 };
 const clan=reportSide(own,enemy),opponent=reportSide(enemy,own);
 // A missing global attack cannot be interpreted as an unspent slot.
 if(globalOrders.size!==clan.attacks+opponent.attacks||
   [...globalOrders].some(order=>order>globalOrders.size))fail();
 // The published star total must agree with the best documented stars
 // on every defender. Keep official destruction precision unchanged.
 for(const [side,other] of [[clan,opponent],[opponent,clan]]){
  const best=new Map(other.members.map(m=>[m.tag,0]));
  for(const m of side.members)for(const a of m.attacks)
   best.set(a.defenderTag,Math.max(best.get(a.defenderTag),a.stars));
  if([...best.values()].reduce((a,b)=>a+b,0)!==side.stars)fail();
 }
 const comparison=clan.stars-opponent.stars||clan.destructionPercentage-opponent.destructionPercentage;
 return {format_version:1,war_key:snapshot.war.war_key,source_clash_tag:ownTag,
  state:"warEnded",teamSize:size,attacksPerMember:2,startTime:raw.startTime,endTime:raw.endTime,
  started_at:start,ended_at:end,source:"api",complete:true,
  result:comparison>0?"win":comparison<0?"loss":"draw",clan,opponent};
}
