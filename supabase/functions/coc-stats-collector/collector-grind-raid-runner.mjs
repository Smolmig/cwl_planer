// #351: bounded server-side orchestration, not wired into the live collector.
// The caller must derive eligibleClanIds from authorized campaign scope.
// Never accept an HTTP/browser supplied list; the storage RPC independently
// checks the tenant's currently linked Clash tag.
import {raidObservationBatch} from "./collector-grind-activity-sources.mjs";
const tag=x=>typeof x==="string"&&/^#[0289PYLQGRJCUV]{3,15}$/.test(x);
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const integer=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max;
export async function collectRaidEvidence({linkedGroups,eligibleClanIds,read,record,deadline,now=Date.now,maxRequests=5,maxWrites=10}){
 if(!Array.isArray(linkedGroups)||linkedGroups.length>5000||!Array.isArray(eligibleClanIds)||eligibleClanIds.length>5000||
  eligibleClanIds.some(x=>!uuid(x))||typeof read!=="function"||typeof record!=="function"||
  !Number.isFinite(deadline)||typeof now!=="function"||!integer(maxRequests,5)||!integer(maxWrites,10))
  throw Error("invalid_raid_capture_context");
 const eligible=new Set(eligibleClanIds),owners=new Map(),groups=new Map();
 for(const group of linkedGroups){
  if(!Array.isArray(group)||group.length!==2||!tag(group[0])||!Array.isArray(group[1])||group[1].length>5000||group[1].some(x=>!uuid(x)))throw Error("invalid_raid_scope");
  const [gameTag,ids]=group;
  for(const id of ids){
   if(owners.has(id)&&owners.get(id)!==gameTag)throw Error("ambiguous_raid_scope");
   owners.set(id,gameTag);
   if(!eligible.has(id))continue;
   if(!groups.has(gameTag))groups.set(gameTag,new Set());
   groups.get(gameTag).add(id);
  }
 }
 const report={requests:0,writes:0,validVariants:0,successfulScopes:0,readFailures:0,writeFailures:0,emptyScopes:0,skippedScopes:0};
 for(const id of eligible)if(!owners.has(id))report.skippedScopes++;
 // The existing collector supplies its rotated, bounded group selection.
 // Reuse a single provider response per linked tag, but separate writes.
 for(const [gameTag,ids] of groups){
  if(report.requests>=maxRequests||report.writes>=maxWrites||deadline-now()<22000){report.skippedScopes+=ids.size;continue}
  report.requests++;
  let response;try{response=await read("/clans/"+encodeURIComponent(gameTag)+"/capitalraidseasons?limit=5")}catch{report.readFailures++;report.skippedScopes+=ids.size;continue}
  if(response?.status!==200){report.readFailures++;report.skippedScopes+=ids.size;continue}
  const batch=raidObservationBatch(gameTag,response.body);
  if(!batch.observations.length){report.emptyScopes+=ids.size;continue}
  report.validVariants+=batch.observations.length;
  for(const id of ids){
   if(report.writes>=maxWrites||deadline-now()<12000){report.skippedScopes++;continue}
   report.writes++;
   try{await record({p_clan:id,p_tag:gameTag,p_seasons:batch.observations});report.successfulScopes++}
   catch{report.writeFailures++}
  }
 }
 return report;
}
