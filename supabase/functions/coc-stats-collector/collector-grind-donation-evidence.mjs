// #366 reference model for the future Grind-specific evidence pipeline.
// Not wired to the collector or production DB yet. Do not treat inferred
// season/rejoin resets or an observed positive return counter as verified zero.
const MAX_GAP=3*60*60*1000;
const tag=x=>typeof x==="string"&&/^#[0289PYLQGRJCUV]{3,15}$/.test(x);
const time=x=>Number.isSafeInteger(x)&&x>=0;
const counter=x=>Number.isSafeInteger(x)&&x>=0&&x<=9999999;
export function donationIntervals(scope,observations){
 if(!scope||typeof scope.clanId!=="string"||!scope.clanId||!tag(scope.clanTag)||!tag(scope.playerTag)||!Array.isArray(observations))throw Error("invalid_scope");
 const byTime=new Map();
 for(const x of observations){
  if(x?.clanId!==scope.clanId||x.clanTag!==scope.clanTag||x.playerTag!==scope.playerTag)throw Error("foreign_scope");
  if(!time(x.observedAt)||typeof x.present!=="boolean"||
     !(x.count===null||counter(x.count))||(!x.present&&x.count!==null))throw Error("invalid_observation");
  const row={observedAt:x.observedAt,present:x.present,count:x.count};
  if(byTime.has(row.observedAt)){
   const old=byTime.get(row.observedAt);
   if(old&& (old.present!==row.present||old.count!==row.count))byTime.set(row.observedAt,null);
  }else byTime.set(row.observedAt,row);
 }
 const events=[],issues=[];let previous=null;
 for(const [at,row] of [...byTime.entries()].sort((a,b)=>a[0]-b[0])){
  if(!row){issues.push({at,reason:"conflicting_observation"});previous=null;continue}
  if(!row.present||row.count===null){issues.push({at,reason:row.present?"missing_counter":"absent"});previous=null;continue}
  if(!previous){issues.push({at,reason:"baseline"});previous=row;continue}
  const elapsed=at-previous.observedAt;
  if(elapsed>MAX_GAP){issues.push({at,reason:"observation_gap"});previous=row;continue}
  if(row.count<previous.count){issues.push({at,reason:"counter_reset_or_correction"});previous=row;continue}
  const delta=row.count-previous.count;
  if(delta>0)events.push({...scope,from:previous.observedAt,to:at,delta});
  previous=row;
 }
 return {events,issues};
}
// Exact interval boundaries are required for new observations. Historical
// positive deltas may use the proved max 3h producer bound, not a guessed
// interval start. Only call legacy adaptation on validated historical events.
export function legacyDonationInterval(scope,{observedAt,positiveDelta}){
 if(!time(observedAt)||observedAt<MAX_GAP||!counter(positiveDelta)||positiveDelta===0)throw Error("invalid_legacy_event");
 return {...scope,from:observedAt-MAX_GAP,to:observedAt,delta:positiveDelta,legacyBound:true};
}
export function donationWindow(scope,events,{start,end}){
 if(!time(start)||!time(end)||end<=start||!Array.isArray(events))throw Error("invalid_window");
 let value=0,ambiguous=0;const unique=new Map();
 for(const e of events){
  if(e?.clanId!==scope.clanId||e.clanTag!==scope.clanTag||e.playerTag!==scope.playerTag)throw Error("foreign_scope");
  if(!time(e.from)||!time(e.to)||e.to<=e.from||e.to-e.from>MAX_GAP||!counter(e.delta)||!e.delta)throw Error("invalid_interval");
  if(unique.has(e.to)){
   const old=unique.get(e.to);
   if(old.delta!==e.delta)throw Error("conflicting_event");
   if(old.from!==e.from){
    // Historical envelopes can overlap and may be refined by an exact interval.
    if(old.legacyBound===true&&e.legacyBound!==true&&e.from>=old.from)unique.set(e.to,e);
    else if(!(e.legacyBound===true&&old.legacyBound!==true&&old.from>=e.from))throw Error("conflicting_event");
   }else if(old.legacyBound===true&&e.legacyBound!==true)unique.set(e.to,e);
  }else unique.set(e.to,e);
 }
 let priorEnd=-1;
 for(const e of [...unique.values()].sort((a,b)=>a.to-b.to)){
  // A legacy three-hour envelope is not the true interval. Two such
  // envelopes can overlap even when their archived deltas are independent.
  if(e.legacyBound!==true){
   if(e.from<priorEnd)throw Error("overlapping_event");
   priorEnd=e.to;
  }
  // Campaign bounds are [start,end), matching the existing Vienna dates.
  if(e.to<=start||e.from>=end)continue;
  if(e.from<start||e.to>=end){ambiguous++;continue}
  value+=e.delta;
  if(!Number.isSafeInteger(value))throw Error("unsafe_total");
 }
 return {value,coverage:"lower_bound",ambiguous};
}
