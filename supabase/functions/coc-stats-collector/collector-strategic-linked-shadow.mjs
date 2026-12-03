// Explicit read-only comparison. NOT called by the production collector.
// No linked candidate may be published until all source permissions can be
// revalidated atomically by the database at the point of publication.
import {selectTargetOwnerReadableHistoryScope} from "./collector-strategic-linked-scope.mjs";
import {readStrategicArchives,readVerifiedAutomaticHistory} from "./collector-strategic-runner.mjs";
import {buildAutomaticStrategicCandidate} from "./collector-strategic-cycle.mjs";
import {projectStrategicGroup} from "../coc-cwl-status/strategic-projection.mjs";
import {selectStrategicCwlScope,mergeStrategicCwlScopes,inStrategicWindow} from "../../../cwl-strategic-history-adapter.mjs";
import {mergeMemberFormClans} from "../../../cwl-member-form-history.mjs";
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const fail=reason=>({ok:false,reason,shadowOnly:true});
export async function readOwnerScope({rest,settings,context}){
 const {clanId,clanTag,ownerId}=context;
 if(!uuid(ownerId)||!uuid(clanId))return fail("scope_unverified");
 const owner=encodeURIComponent(ownerId);
 // The service-role client must first discover the target owner's actual
 // memberships, never enumerate all clans or infer access from their names.
 const memberships=await rest(settings,"cwl_clan_memberships?select=clan_id,user_id,role&user_id=eq."+owner+"&role=in.(owner,editor)&order=clan_id.asc&limit=10");
 if(!Array.isArray(memberships)||!memberships.length||memberships.length>=10||
    memberships.some(m=>!uuid(m?.clan_id)||m.user_id!==ownerId||!["owner","editor"].includes(m.role))||
    new Set(memberships.map(m=>m.clan_id)).size!==memberships.length||
    !memberships.some(m=>m.clan_id===clanId&&m.role==="owner"))return fail("scope_unverified");
 const ids=memberships.map(m=>m.clan_id).sort();
 const clans=await rest(settings,"cwl_clans?select=id,clash_tag,owner_user_id&id=in.("+ids.join(",")+")&order=id.asc&limit=10");
 return selectTargetOwnerReadableHistoryScope({clanId,clanTag,ownerId,clans,memberships,
  complete:Array.isArray(clans)&&clans.length===ids.length});
}
export async function loadLinkedShadowHistory({rest,settings,context,asOf,activeSeason,liveRounds=[],deadline}){
 if(!Number.isFinite(asOf)||!Number.isFinite(deadline)||Date.now()>deadline-35000)return fail("budget_or_cutoff");
 const args={rest,settings,context};
 try{
  const owner=await readOwnerScope(args);
  if(!owner.ok)return fail(owner.reason);
  const primary=owner.sources.find(s=>s.clanId===context.clanId);
  const others=owner.sources.filter(s=>s!==primary);
  const sourceArgs=src=>({rest,settings,...src});
  const groups=await readStrategicArchives(sourceArgs(primary));
  const primaryScope=selectStrategicCwlScope({...primary,groups,asOf,activeSeason,liveRounds});
  const histories=[],supplements=[];
  for(const src of [primary,...others]){
   if(Date.now()>deadline-35000)return fail("budget");
   const gs=src===primary?groups:await readStrategicArchives(sourceArgs(src));
   let scope=primaryScope;
   if(src!==primary){
    const base={...src,asOf};
    const scopes=[];
    if(primaryScope.completedSeason)scopes.push(selectStrategicCwlScope({...base,groups:gs.filter(g=>g.season===primaryScope.completedSeason)}));
    if(primaryScope.activeSeason)scopes.push(selectStrategicCwlScope({...base,groups:gs.filter(g=>g.season===primaryScope.activeSeason),activeSeason:primaryScope.activeSeason}));
    supplements.push(...scopes);
    scope=mergeStrategicCwlScopes({...primaryScope,completedWarKeys:[],activeWarKeys:[]},scopes);
   }
   const read=await readVerifiedAutomaticHistory({...sourceArgs(src),groups:gs,asOf,activeSeason,
     completedSeason:primaryScope.completedSeason,deadline});
   if(!read.ok)return fail(read.reason);
   const {historyRows:h}=read;
   const wars=h.wars.filter(w=>inStrategicWindow({kind:w.war_type,warKey:src.clanTag+"|"+w.war_key,eventAt:Date.parse(w.started_at),asOf,cwlScope:scope}));
   const keys=new Set(wars.map(w=>w.war_key));
   histories.push({...src,wars,attacks:h.attacks.filter(a=>keys.has(a.war_key)),missedEvents:h.missedEvents.filter(m=>keys.has(m.war_key))});
  }
  // Even read-only comparisons must discard a scope changed during reading.
  // This is NOT a substitute for the future atomic publication guard.
  const finalOwner=await readOwnerScope(args);
  if(!finalOwner.ok||JSON.stringify(owner.sources)!==JSON.stringify(finalOwner.sources))return fail("scope_changed");
  const history=mergeMemberFormClans(histories[0],histories.slice(1));
  if(history.partial)return fail("history_conflict");
  return {ok:true,shadowOnly:true,primaryRows:histories[0],history,authorizedClanIds:owner.sources.map(s=>s.clanId),
   cwlScope:mergeStrategicCwlScopes(primaryScope,supplements)};
 }catch{return fail("history_unavailable")}
}
export async function calculateLinkedAutomaticShadow({rest,settings,context,scan,deadline}){
 if(!scan?.strategicGroup||!(scan.strategicResults instanceof Map)||!Number.isFinite(scan.strategicObservedAt))return fail("budget_or_group");
 const asOf=scan.strategicObservedAt,activeSeason=context.review?.season;
 if(!activeSeason)return fail("scope_unverified");
 const projection=projectStrategicGroup({group:scan.strategicGroup,results:scan.strategicResults,clanTag:context.clanTag,season:activeSeason,observedAt:asOf,readStartedAt:scan.strategicStartedAt});
 if(projection.status!=="preview_data")return fail("unverified_group");
 const rows=await loadLinkedShadowHistory({rest,settings,context,asOf,activeSeason,deadline,
  liveRounds:(projection.group?.wars||[]).filter(w=>Array.isArray(w.ownRoster))});
 if(!rows.ok)return rows;
 const result=buildAutomaticStrategicCandidate({...context,projection,historyRows:rows.primaryRows,shadowHistory:rows,
  liveSnapshots:scan.snaps,core:globalThis.CWLPlanningCore,now:Date.now()});
 return {...result,shadowOnly:true};
}
