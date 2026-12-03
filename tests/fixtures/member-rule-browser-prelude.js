// Test-only adapter: actual production save functions execute inside each
// isolated browser context. Synthetic transport is shared via localhost.
const storage=window.CWLLegacy,$=id=>document.getElementById(id);
const text=(id,v)=>{if($(id))$(id).textContent=v},toggle=(id,v)=>{if($(id))$(id).hidden=!v};
let user={id:scope.actor},clanId=scope.clanId,role=scope.role,clans=[{id:clanId,clash_tag:scope.clanTag}],accountEpoch=1;
let revision=4,rawSavedProfile=structuredClone(profile),lastSerial=null,changedSerial=null,planReview={cycle_id:scope.cycleId,season:scope.season,locked:false};
let saving=false,blocked=false,hydrating=true,remotePending=false,lastNotifiedRevision=0,debounce=null,notifyTimer=null,changeToastScope=null;
const status=v=>text("saveBadge",v),error=e=>{throw e},currentSeason=()=>scope.season,manualRosterPending=()=>false;
const planIsLocked=()=>false,editingDialog=()=>false,renderPlanReview=()=>{},pollPendingAutomaticAssignment=()=>{};
const live={refreshAfterProfileChange:()=>{}},loadPlanReview=async()=>{},audit=async()=>{};
const cloud=window.CWLCloud={active:true,getActiveClanId:()=>clanId,hasApiClan:()=>true,isOwner:()=>role==="owner",isViewer:()=>false,isPlanLocked:()=>false,afterRender:()=>{},
 onLocalChange:()=>{if(!hydrating){const serial=JSON.stringify(storage.getProfile());changedSerial=serial===lastSerial?null:serial}}};
const call=async body=>{const r=await fetch("/fixture",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({session,...body})});if(!r.ok)throw Error("fixture HTTP "+r.status);return r.json()};
const sb={from(table){
 let pending=null,filters={};const q={eq(k,v){filters[k]=v;return q},update(v){pending=v;return q},
  select(){return pending?call({action:"ordinary",revision:filters.revision,profile:pending.profile_json}):q},
  maybeSingle(){return call({action:"read",table})}};return q;
},functions:{invoke(name,{body}){if(name!=="coc-member-rule-commit")throw Error("unexpected edge");return call({action:"checked",request:body})}}};
storage.switchToCloud(profile);lastSerial=JSON.stringify(storage.getProfile());hydrating=false;
document.body.classList.add("cloud-mode");
