// Candidate policy for autonomous linked history, not wired to production.
// The collector uses service-role access: never infer a permission from
// a player tag, a clan name, or the existence of another app tenant.
// Both tenants must belong to the same current owner with explicit owner
// membership. A future publish RPC must re-check the full scope atomically.
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const tag=x=>typeof x==="string"&&/^#[0289PYLQGRJCUV]{3,15}$/.test(x);
export function selectOwnerLinkedHistoryScope({clanId,clanTag,ownerId,clans,memberships,complete=false}={}){
 const fail=reason=>({ok:false,reason,sources:[]});
 if(!uuid(clanId)||!tag(clanTag)||!uuid(ownerId)||complete!==true||
    !Array.isArray(clans)||!Array.isArray(memberships))return fail("scope_unverified");
 if(clans.length>9||memberships.length>9)return fail("scope_limit");
 // The caller must query for the owner's clans and owner memberships
 // exclusively. Reject a mixed or ambiguous response rather than guessing.
 if(clans.some(c=>!uuid(c?.id)||!tag(c.clash_tag)||c.owner_user_id!==ownerId)||
    memberships.some(m=>!uuid(m?.clan_id)||m.user_id!==ownerId||m.role!=="owner"))
   return fail("scope_foreign");
 const ids=new Set(clans.map(c=>c.id)),tags=new Set(clans.map(c=>c.clash_tag));
 const owned=new Set(memberships.map(m=>m.clan_id));
 if(ids.size!==clans.length||tags.size!==clans.length||
    owned.size!==memberships.length||owned.size!==ids.size||
    [...owned].some(id=>!ids.has(id)))return fail("scope_ambiguous");
 if(!clans.some(c=>c.id===clanId&&c.clash_tag===clanTag))return fail("scope_target");
 const sources=clans.map(c=>({clanId:c.id,clanTag:c.clash_tag})).sort((a,b)=>a.clanId.localeCompare(b.clanId));
 return {ok:true,sources};
}

// Read-only shadow policy mirrors the target owner's existing explicit
// membership, without expanding any grants. Editor access is sufficient
// for comparison; viewer-only membership is intentionally not used for
// autonomous derived plans. Publication still needs a separate atomic guard.
export function selectTargetOwnerReadableHistoryScope({clanId,clanTag,ownerId,clans,memberships,complete=false}={}){
 const fail=reason=>({ok:false,reason,sources:[]});
 if(!uuid(clanId)||!tag(clanTag)||!uuid(ownerId)||complete!==true||
    !Array.isArray(clans)||!Array.isArray(memberships))return fail("scope_unverified");
 if(clans.length>9||memberships.length>9)return fail("scope_limit");
 if(clans.some(c=>!uuid(c?.id)||!tag(c.clash_tag)||!uuid(c.owner_user_id))||
    memberships.some(m=>!uuid(m?.clan_id)||m.user_id!==ownerId||!["owner","editor"].includes(m.role)))return fail("scope_foreign");
 const ids=new Set(clans.map(c=>c.id)),tags=new Set(clans.map(c=>c.clash_tag));
 const roles=new Map(memberships.map(m=>[m.clan_id,m.role]));
 if(ids.size!==clans.length||tags.size!==clans.length||roles.size!==memberships.length||
    roles.size!==ids.size||[...roles.keys()].some(id=>!ids.has(id)))return fail("scope_ambiguous");
 if(!clans.some(c=>c.id===clanId&&c.clash_tag===clanTag&&c.owner_user_id===ownerId&&roles.get(c.id)==="owner"))return fail("scope_target");
 if(clans.some(c=>(c.owner_user_id===ownerId)!==(roles.get(c.id)==="owner")))return fail("scope_role");
 return {ok:true,sources:clans.map(c=>({clanId:c.id,clanTag:c.clash_tag,sourceOwnerId:c.owner_user_id,
  role:roles.get(c.id)})).sort((a,b)=>a.clanId.localeCompare(b.clanId))};
}
