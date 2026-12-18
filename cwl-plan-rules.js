// Shared, pure CWL plan rules: played days, frozen player snapshots, lock/unlock decisions, API-confirmed planning locks.
// ONE implementation for the existing app and the new shell. Behaviour is characterised against the original inline
// functions of cloud-app.html (tests/cwl-plan-rules-parity.test.cjs). No DOM, no storage, no network, no clock (passed in).
// Day indexes are 0-based like state.locks in cloud-app.html. `profile` = {members, archivedMembers, locks, config:{slots,days}}.
(function(root){
const STRENGTH_KEYS=Object.freeze(["unknown","high","medium","low","verylow"]);
const own=v=>Array.isArray(v)?v:[];
// Storage boundary: reject anything that is not a real CWL configuration instead of guessing (fail closed).
const validDays=d=>Number.isInteger(d)&&d>=1&&d<=7;
const validSlots=n=>Number.isInteger(n)&&n>=1&&n<=50;
const validDay=(profile,day)=>validDays(profile.config?.days)&&Number.isInteger(day)&&day>=0&&day<profile.config.days;

function normalizePlayerTag(v){const t=String(v||"").trim().replace(/\s+/g,"").toUpperCase();if(!t)return"";return t.startsWith("#")?t:"#"+t}
function memberById(profile,id){return own(profile.members).find(m=>m.id===id)||own(profile.archivedMembers).find(m=>m.id===id)}
function allKnownMembers(profile){return [...own(profile.members),...own(profile.archivedMembers)]}

/** What a played lineup freezes about a player. */
function playerSnapshot(m){return{id:m.id,name:m.name,playerTag:m.playerTag||"",townHall:m.townHall,threeStar:m.threeStar,fixed:!!m.fixed}}
function normalizeSnapshot(m){
  if(!m||typeof m!=="object")return null;
  return{id:String(m.id||""),name:String(m.name||"Unbekannt"),playerTag:normalizePlayerTag(m.playerTag),
    townHall:Number(m.townHall)>=3&&Number(m.townHall)<=20?Number(m.townHall):null,
    threeStar:STRENGTH_KEYS.includes(m.threeStar)?m.threeStar:"unknown",fixed:!!m.fixed};
}
// Own, plain-object entries only: a key like "constructor" or "__proto__" must never resolve through the prototype chain.
const hasOwn=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const isPlain=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
function ownSnapshot(snapshots,id){return isPlain(snapshots)&&hasOwn(snapshots,id)&&isPlain(snapshots[id])?snapshots[id]:null}
function normalizeSnapshots(raw){
  const result={};
  if(isPlain(raw))for(const [id,value] of Object.entries(raw)){
    const m=normalizeSnapshot(value);
    // defineProperty creates an OWN property even for "__proto__" (plain assignment would change the prototype)
    if(m)Object.defineProperty(result,id,{value:m,enumerable:true,writable:true,configurable:true});
  }
  return result;
}

/** A played day shows its frozen snapshot over the current member; members who left (archived) still resolve. */
function lineupPlayer(profile,id,day){
  const m=memberById(profile,id),past=profile.locks?.[day]?.locked?ownSnapshot(profile.locks[day].snapshots,id):null;
  return past?{...m,...past,id}:m;
}
const lockedDays=profile=>own(profile.locks).slice(0,profile.config.days);
function playedCount(profile){return lockedDays(profile).filter(l=>l?.locked).length}
/** Number of consecutive played days from day 0; the next day that may be confirmed. */
function playedPrefixLength(profile){let n=0;for(let i=0;i<profile.config.days&&profile.locks?.[i]?.locked;i++)n++;return n}
/** The only day that may be unlocked again (-1 = none). */
function lastUnlockableDay(profile){for(let i=profile.config.days-1;i>=0;i--)if(profile.locks?.[i]?.locked)return i;return-1}
function usedInLockedDay(profile,id){return lockedDays(profile).some(l=>l?.locked&&own(l.lineup).includes(id))}

/** Vize (not owner) may not change played days while the plan is released. `ctx` comes from the cloud layer. */
const reviewLockedForVize=ctx=>!!(ctx?.cloudActive&&ctx.planReleased&&!ctx.isOwner);

/**
 * May the lineup of `day` be (re)confirmed now? Mirrors openLineupModal + the day-card actions:
 * released plan blocks Vize; a running API war (completion blocked) cannot be confirmed manually unless already played;
 * a new day must be the next playable one; an already played day may always be edited.
 */
function canConfirmDay(profile,day,ctx={}){
  if(!validDay(profile,day))return{ok:false,reason:"invalid_day"};
  if(reviewLockedForVize(ctx))return{ok:false,reason:"vize_released"};
  const played=!!profile.locks?.[day]?.locked;
  if(!played&&ctx.completionBlocked)return{ok:false,reason:"war_not_finished"};
  if(!played&&day!==playedPrefixLength(profile))return{ok:false,reason:"previous_days_first"};
  return{ok:true,edit:played};
}
/** Lock entry for `ids`: snapshots keep an existing frozen state (edit) and fall back to the current member (new). */
function buildLockEntry(profile,day,ids){
  const list=[...ids];
  return{locked:true,lineup:list,snapshots:Object.fromEntries(list.map(id=>[id,lineupPlayer(profile,id,day)||memberById(profile,id)])
    .map(([id,m])=>[id,m?playerSnapshot(m):null]).filter(x=>x[1]))};
}
/** Full save rule of the lineup dialog: the selection must fill every slot. */
function confirmDay(profile,day,ids,ctx={}){
  const can=canConfirmDay(profile,day,ctx);
  if(!can.ok)return can;
  if(!validSlots(profile.config?.slots))return{ok:false,reason:"invalid_slots"};
  if(!Array.isArray(ids)||new Set(ids).size!==ids.length||ids.length!==profile.config.slots)return{ok:false,reason:"lineup_size"};
  // every player must resolve (current, archived, or the frozen snapshot of THIS played day); no partial snapshots
  if(ids.some(id=>typeof id!=="string"||!id||!lineupPlayer(profile,id,day)))return{ok:false,reason:"unknown_player"};
  return{ok:true,edit:can.edit,entry:buildLockEntry(profile,day,ids)};
}
/** Unlocking: Vize-block first, then only the last confirmed day; the caller must ask for confirmation. */
function canUnlockDay(profile,day,ctx={}){
  if(reviewLockedForVize(ctx))return{ok:false,reason:"vize_released"};
  if(!validDay(profile,day)||!profile.locks?.[day]?.locked||day!==lastUnlockableDay(profile))return{ok:false,reason:"only_last_day"};
  return{ok:true,needsConfirmation:true};
}

/**
 * Read-only planning locks from a running/finished API CWL: once a battle starts its roster is immutable.
 * Does NOT mark a day played and never touches stored data. `env`: {cloudActive, hasApiClan, now: Date}.
 */
function confirmedPlanningLocks(profile,env={}){
  const locks=[...own(profile.locks)],live=profile.cwlLive;
  if(!env.cloudActive||!env.hasApiClan||!live||live.season===profile.cwlLiveIgnoredSeason||!Array.isArray(live.rounds))return locks;
  const date=env.now instanceof Date?env.now:new Date(),month=date.getUTCFullYear()*12+date.getUTCMonth()+1;
  const season=/^(\d{4})-(\d{2})$/.exec(String(live.season||""));
  const seasonMonth=season?Number(season[1])*12+Number(season[2]):0;
  if(!seasonMonth||month-seasonMonth<0||month-seasonMonth>1)return locks;
  const tags=new Map(allKnownMembers(profile).filter(m=>m.playerTag).map(m=>[normalizePlayerTag(m.playerTag),m.id]));
  for(let d=0;d<profile.config.days;d++){
    if(locks[d]?.locked)continue;
    const round=live.rounds[d],players=round?.clan?.members;
    if(round?.available!==true||!["inWar","warEnded"].includes(round.state)||
       round.teamSize!==profile.config.slots||!Array.isArray(players)||players.length!==profile.config.slots)continue;
    const ids=players.map(m=>tags.get(normalizePlayerTag(m.tag)));
    if(ids.some(id=>!id)||new Set(ids).size!==profile.config.slots)continue;
    locks[d]={locked:true,lineup:ids,source:"coc-roster-fixed-readonly"};
  }
  return locks;
}

const api=Object.freeze({STRENGTH_KEYS,normalizePlayerTag,memberById,allKnownMembers,playerSnapshot,normalizeSnapshot,normalizeSnapshots,
  lineupPlayer,playedCount,playedPrefixLength,lastUnlockableDay,usedInLockedDay,reviewLockedForVize,canConfirmDay,buildLockEntry,
  confirmDay,canUnlockDay,confirmedPlanningLocks});
if(typeof module!=="undefined"&&module.exports)module.exports=api;
root.CWLPlanRules=api;
})(typeof globalThis!=="undefined"?globalThis:this);
