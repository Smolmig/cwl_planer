// Optional bounded shadow collection. Reuses the already verified roster;
// no extra Clash requests, no reset claims or untrusted identifiers in output.
export const GRIND_CAPTURE_MAX_PROFILES=10;
const TIMEOUT_MS=2500,RESERVE_MS=5000;
export function queueGrindObservation(queue,clanIds,tag,details,from,to){
 if(!Array.isArray(details)||!details.length||!Number.isFinite(from)||!Number.isFinite(to)||to<from||to-from>60000)return clanIds.length;
 let skipped=0;
 for(const id of clanIds){
  if(queue.length>=GRIND_CAPTURE_MAX_PROFILES){skipped++;continue}
  queue.push({p_clan:id,p_tag:tag,p_from:new Date(from).toISOString(),p_to:new Date(to).toISOString(),
   p_members:details.map(m=>({tag:m.tag,donations:m.donations}))});
 }
 return skipped;
}
export async function flushGrindObservations(queue,write,{deadline,now=Date.now}={}){
 const counts={captured:0,disabled:0,stale:0,busy:0,failed:0,budgetSkipped:0};
 for(let i=0;i<queue.length;i++){
  if(i>=GRIND_CAPTURE_MAX_PROFILES||!Number.isFinite(deadline)||now()+TIMEOUT_MS+RESERVE_MS>=deadline){
   counts.budgetSkipped+=queue.length-i;break;
  }
  try{
   const status=await write(queue[i],TIMEOUT_MS);
   if(["captured","disabled","stale","busy"].includes(status))counts[status]++;
   else counts.failed++;
  }catch{counts.failed++}
 }
 return counts;
}
