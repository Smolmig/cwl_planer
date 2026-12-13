// Independent public-API source for exactly the player in the event scope.
import {battleObservationBatch} from "../coc-stats-collector/collector-grind-battle-evidence.mjs";
import {gamesChampionSnapshot,raidObservationBatch,liveRaidPreview} from "../coc-stats-collector/collector-grind-activity-sources.mjs";
import {buildWarSnapshot,clashDate} from "../coc-stats-collector/collector-core.mjs";
const tag=x=>typeof x==="string"&&/^#[0289PYLQGRJCUV]{3,15}$/.test(x);
const counter=x=>Number.isSafeInteger(x)&&x>=0?x:null;
export async function collectExceptionFacts(scope,read,now=()=>Date.now()){
 const {player_tag:player,extra_clan_tag:clan}=scope;
 const start=new Date(scope.start_at).toISOString(),end=new Date(scope.end_at).toISOString();
 if(!tag(player)||!tag(clan)||start>=end||typeof read!=="function")throw Error("invalid_exception_scope");
 const playerPath="/players/"+encodeURIComponent(player),clanPath="/clans/"+encodeURIComponent(clan);
 const safe=async path=>{try{return await read(path)}catch{return {status:"unavailable"}}};
 const [profile,raid,war]=await Promise.all([safe(playerPath),safe(clanPath+"/capitalraidseasons?limit=5"),safe(clanPath+"/currentwar")]);
 const facts=[];
 const member=profile?.status===200&&profile.body?.tag===player;
 const present=member&&profile.body?.clan?.tag===clan;
 if(member){
  const at=new Date(now()).toISOString();
  const games=present?gamesChampionSnapshot(player,profile.body,at):null;
  facts.push({kind:"profile",identity:at,data:{present,donations:present?counter(profile.body.donations):null,games:games?.value??null}});
 }
 if(present){
  const result=await safe(playerPath+"/battlelog");
  if(result?.status===200){
   const batch=battleObservationBatch(player,profile.body.tag,result.body,new Date(now()).toISOString(),[{start,end}]);
   if(!batch.issues.length)for(const b of batch.observations){
    if(b.timestamp<start||b.timestamp>=end)continue;
    facts.push({kind:"battle",identity:b.timestamp,data:{mode:b.mode,stars:b.stars,destruction:b.destruction,opponentTag:b.opponentTag}});
   }
  }
 }
 if(raid?.status===200){
  const batch=raidObservationBatch(clan,raid.body);
  for(const s of batch.observations){
   const m=s.members.find(p=>p.tag===player);
   if(m&&s.end>start&&s.end<end)facts.push({kind:"raid",identity:s.start,data:{end:s.end,finalized:true,attacks:m.attacks,limit:m.limit,capitalGold:m.capitalGold}});
  }
  const live=liveRaidPreview(clan,raid.body,now()),m=live?.members.find(p=>p.tag===player);
  if(m&&live.end>start&&live.end<end)facts.push({kind:"raid",identity:live.start,data:{end:live.end,finalized:false,attacks:m.attacks,limit:m.limit,capitalGold:0}});
 }
 if(war?.status===200&&war.body?.type!=="cwl"&&war.body?.type!=="league"){
  try{
   const snap=buildWarSnapshot(war.body,clan,{warType:"normal",now:now()});
   if(snap?.war.roster_tags.includes(player)&&snap.war.started_at>=start&&snap.war.started_at<end){
    const ended=clashDate(war.body.endTime);
    if(ended)facts.push({kind:"war",identity:snap.war.war_key,data:{start:snap.war.started_at,end:ended,finalized:snap.war.finalized,attacks:snap.attacks.filter(a=>a.attacker_tag===player).sort((a,b)=>a.attack_order-b.attack_order).map(a=>a.stars)}});
   }
  }catch{/* Incomplete/invalid war snapshot cannot be evidence. */}
 }
 return {facts,profileObserved:member,present};
}
