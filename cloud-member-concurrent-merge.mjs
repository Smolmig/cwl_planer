// Pure conservative three-way merge. No network, authorization or mutation.
// The caller must obtain the fresh authorized server profile and review cycle,
// revalidate the candidate and commit with the server revision CAS.
// Unknown or structural changes always require human review.
const fields=new Set(["participating","fixed","priority","threeStar","targetDays","rotationWeight","statuses","note"]);
const ruleFields=new Set([...fields].filter(k=>k!=="note"));
const plain=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const canon=v=>JSON.stringify(v,(_k,x)=>plain(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const same=(a,b)=>canon(a)===canon(b);
const copy=v=>JSON.parse(JSON.stringify(v));
const fail=(reason,conflicts=[])=>({ok:false,reason,conflicts});
const without=(obj,keys)=>Object.fromEntries(Object.entries(obj).filter(([k])=>!keys.has(k)));
const outer=new Set(["members","updatedAt"]);
const valid=(k,v)=>{
 switch(k){
  case "participating":case "fixed":return typeof v==="boolean";
  case "priority":return Number.isInteger(v)&&v>=0&&v<=5;
  case "threeStar":return ["unknown","high","medium","low","verylow"].includes(v);
  case "targetDays":return v===null||Number.isInteger(v)&&v>=1&&v<=7;
  case "rotationWeight":return v===null||["preferred","balanced","less"].includes(v);
  case "statuses":return Array.isArray(v)&&v.length===7&&v.every(s=>["auto","must","out"].includes(s));
  case "note":return typeof v==="string"&&v.length<=200;
  default:return false;
 }
};
function stableMembers(profile){
 if(!plain(profile)||!Array.isArray(profile.members))return null;
 const ids=new Set(),tags=new Set();
 for(const m of profile.members){
  if(!plain(m)||typeof m.id!=="string"||!m.id||ids.has(m.id))return null;
  ids.add(m.id);
  if(m.playerTag){if(typeof m.playerTag!=="string"||tags.has(m.playerTag))return null;tags.add(m.playerTag)}
 }
 return [...ids];
}
function changes(before,after){
 const result=new Map();
 for(const k of new Set([...Object.keys(before),...Object.keys(after)])){
  if(same(before[k],after[k]))continue;
  if(!fields.has(k)||!valid(k,after[k]))return null;
  result.set(k,after[k]);
 }
 return result;
}
function protectedDay(p,i){
 return p.locks?.[i]?.locked===true||["inWar","warEnded"].includes(p.cwlLive?.rounds?.[i]?.state);
}
export function mergeConcurrentMemberEdits({base,local,remoteBase=base,remote}={}){
 const ids=stableMembers(base);
 if(!ids||![local,remoteBase,remote].every(p=>same(stableMembers(p),ids)))return fail("roster_changed");
 if(!base.id||![local,remoteBase,remote].every(p=>p.id===base.id))return fail("profile_changed");
 // Compare normalized local state against its own baseline; compare server
 // state against the original raw server baseline. Never overwrite remote
 // fields with local normalization or old snapshots.
 if(!same(without(base,outer),without(local,outer))||!same(without(remoteBase,outer),without(remote,outer)))return fail("structural_change");
 const candidate=copy(remote),applied=[],conflicts=[];
 for(let i=0;i<ids.length;i++){
  const b=base.members[i],l=local.members[i],rb=remoteBase.members[i],r=remote.members[i],out=candidate.members[i];
  if(![l,rb,r].every(m=>m.id===b.id&&same(m.playerTag,b.playerTag)))return fail("identity_changed");
  const lc=changes(b,l),rc=changes(rb,r);
  if(!lc||!rc)return fail("unsupported_member_change");
  const reject=(field,reason)=>conflicts.push({id:b.id,name:r.name||b.name||b.id,field,reason});
  const localRules=[...lc.keys()].filter(k=>ruleFields.has(k)),remoteRules=[...rc.keys()].filter(k=>ruleFields.has(k));
  if(localRules.length&&remoteRules.length){
   // Same-player rule edits may be coupled (FIX, OUT, targetDays, etc.).
   // Only identical edits or independent day statuses may be merged.
   const identical=same(localRules.slice().sort(),remoteRules.slice().sort())&&localRules.every(k=>same(lc.get(k),rc.get(k)));
   if(!identical&&!(localRules.length===1&&remoteRules.length===1&&localRules[0]==="statuses"&&remoteRules[0]==="statuses")){
    reject("rules","dependent_rules");continue;
   }
  }
  for(const [k,value] of lc){
   if(k==="statuses"){
    if(!valid(k,b.statuses)||!valid(k,rb.statuses)||!valid(k,r.statuses)){reject(k,"unknown_day_baseline");continue}
    const next=r.statuses.slice();
    for(let d=0;d<7;d++){
     if(value[d]===b.statuses[d])continue;
     if(protectedDay(remote,d)){reject("statuses."+(d+1),"protected_day");continue}
     if(r.statuses[d]!==rb.statuses[d]&&r.statuses[d]!==value[d]){reject("statuses."+(d+1),"different_value");continue}
     if(next[d]!==value[d]){next[d]=value[d];applied.push({id:b.id,field:"statuses."+(d+1)})}
    }
    out.statuses=next;continue;
   }
   if(rc.has(k)&&!same(r[k],value)){reject(k,"different_value");continue}
   if(!same(r[k],value)){out[k]=copy(value);applied.push({id:b.id,field:k})}
  }
 }
 if(conflicts.length)return fail("overlapping_change",conflicts);
 return {ok:true,profile:candidate,changed:applied.length>0,applied};
}
