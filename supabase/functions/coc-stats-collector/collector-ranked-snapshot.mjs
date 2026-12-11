// #403: pure normalization of a verified player-specific leaguegroup response.
// Undated logs are tournament snapshots, NOT individual historical battle facts.
// Never append snapshots as attacks or infer missing rows from attackWins.
const tag=x=>typeof x==="string"&&/^#[0289PYLQGRJCUV]{3,15}$/.test(x);
const season=x=>typeof x==="string"&&/^[0-9]{1,20}(?:-[0-9]{2}-[0-9]{2})?$/.test(x)?x:Number.isSafeInteger(x)&&x>=0?String(x):null;
const int=x=>Number.isSafeInteger(x)&&x>=0;
const iso=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString()===x;
function summarize(rows){
 if(!Array.isArray(rows)||rows.length>200)return {status:"unknown",entries:null,validEntries:null,starsSum:null,triples:null,destructionSum:null,averageStars:null,tripleRate:null,averageDestruction:null};
 let n=0,stars=0,triples=0,destruction=0;
 for(const r of rows){
  if(!int(r?.stars)||r.stars>3||typeof r.destructionPercentage!=="number"||!Number.isFinite(r.destructionPercentage)||r.destructionPercentage<0||r.destructionPercentage>100)continue;
  n++;stars+=r.stars;triples+=Number(r.stars===3);destruction+=r.destructionPercentage;
 }
 return {status:n===rows.length?"observed":"partial",entries:rows.length,validEntries:n,starsSum:n?stars:null,triples:n?triples:null,destructionSum:n?destruction:null,averageStars:n?stars/n:null,tripleRate:n?triples/n:null,averageDestruction:n?destruction/n:null};
}
export function normalizeRankedSnapshot({playerTag,clanTag,groupTag,seasonId,profile,response,observedAt}={}){
 const sid=season(seasonId);
 if(!tag(playerTag)||!tag(clanTag)||!tag(groupTag)||sid===null||!iso(observedAt))return {status:"invalid_context"};
 if(profile?.tag!==playerTag||profile?.clan?.tag!==clanTag||profile.currentLeagueGroupTag!==groupTag||season(profile.currentLeagueSeasonId)!==sid)return {status:"identity_or_scope_mismatch"};
 if(!response||!Array.isArray(response.members)||response.members.length>200||response.members.filter(m=>(m?.tag===playerTag||m?.playerTag===playerTag)&&(!m.tag||m.tag===playerTag)&&(!m.playerTag||m.playerTag===playerTag)).length!==1)return {status:"membership_unverified"};
 // Response fields, when available, must agree with the verified request.
 if((response.tag!=null&&response.tag!==groupTag)||(response.seasonId!=null&&season(response.seasonId)!==sid))return {status:"group_mismatch"};
 const attack=summarize(response.attackLogs),defense=summarize(response.defenseLogs);
 return {status:"observed",playerTag,clanTag,groupTag,seasonId:sid,observedAt,
  townHallLevel:int(profile.townHallLevel)&&profile.townHallLevel>0?profile.townHallLevel:null,
  tierId:int(profile.leagueTier?.id)?profile.leagueTier.id:null,
  attack,defense,coverage:"unknown",modifierContext:"unknown",source:"player_leaguegroup_snapshot"};
}
// Scope identity excludes observedAt: repeated reads replace a snapshot, never add
// its aggregate counts. No overwrite of a newer snapshot or of another group.
// Partial/missing data is preserved explicitly rather than manufacturing zeros.
export function chooseRankedSnapshot(previous,next){
 if(next?.status!=="observed")return previous??null;
 if(!previous)return next;
 if(previous.status!=="observed"||["playerTag","clanTag","groupTag","seasonId"].some(k=>previous[k]!==next[k]))throw Error("ranked_snapshot_scope_mismatch");
 if(next.observedAt<=previous.observedAt)return previous;
 return next;
}
