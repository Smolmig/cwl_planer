// #268: read-only normal-war archive, no client writes.
import {renderWarDetails} from "./cwl-current-war.mjs?v=1.41.0";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const results={win:["Sieg","positive"],loss:["Niederlage","negative"],draw:["Unentschieden","neutral"]};
const PAGE=20;
const validTag=v=>typeof v==="string"&&/^#[0289PYLQGRJCUV]{3,15}$/.test(v);
const number=(v,min,max)=>typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max;
const integer=(v,min,max)=>Number.isInteger(v)&&number(v,min,max);
const time=v=>Date.parse(v);
const textDate=v=>new Date(v).toLocaleDateString("de-AT",{day:"2-digit",month:"2-digit",year:"numeric"});
const pct=v=>v.toLocaleString("de-AT",{maximumFractionDigits:2})+" %";
export function isArchiveReport(row,ctx){
 const r=row?.report,n=r?.teamSize;
 if(!r||row.clan_id!==ctx.clanId||row.source_clash_tag!==ctx.clanTag||
 r.source_clash_tag!==ctx.clanTag||r.clan?.tag!==ctx.clanTag||r.war_key!==row.war_key||
 !validTag(r.opponent?.tag)||r.opponent.tag===ctx.clanTag||
 r.state!=="warEnded"||r.format_version!==1||r.complete!==true||r.source!=="api"||
 r.attacksPerMember!==2||!Object.hasOwn(results,r.result)||!integer(n,5,50)||n%5||
 !Number.isFinite(time(row.ended_at))||time(row.ended_at)!==time(r.ended_at)||
 !Number.isFinite(time(row.started_at))||time(row.started_at)!==time(r.started_at)||
 time(row.ended_at)<=time(row.started_at))return false;
 const orders=new Set(),tags=new Set();
 for(const [s,o] of [[r.clan,r.opponent],[r.opponent,r.clan]]){
  if(!s||typeof s.name!=="string"||!integer(s.stars,0,n*3)||
   !number(s.destructionPercentage,0,100)||!integer(s.attacks,0,n*2)||
   !Array.isArray(s.members)||s.members.length!==n||!Array.isArray(o.members))return false;
  const defenders=new Set(o.members.map(m=>m?.tag)),positions=new Set();
  const bestStars=new Map([...defenders].map(tag=>[tag,0]));
  let used=0;
  for(const m of s.members){
   if(!m||!validTag(m.tag)||tags.has(m.tag)||typeof m.name!=="string"||
    !integer(m.mapPosition,1,n)||positions.has(m.mapPosition)||!integer(m.townHallLevel,3,30)||
    !Array.isArray(m.attacks)||m.attacks.length>2||m.missed!==2-m.attacks.length)return false;
   tags.add(m.tag);positions.add(m.mapPosition);
   for(const a of m.attacks){
    if(!a||a.attackerTag!==m.tag||!defenders.has(a.defenderTag)||!integer(a.stars,0,3)||
     !number(a.destructionPercentage,0,100)||!integer(a.order,1,n*4)||orders.has(a.order))return false;
    orders.add(a.order);used++;
    bestStars.set(a.defenderTag,Math.max(bestStars.get(a.defenderTag),a.stars));
   }
  }
  // Match the collector's completeness proof before presenting a verified report.
  if(used!==s.attacks||[...bestStars.values()].reduce((sum,stars)=>sum+stars,0)!==s.stars)return false;
 }
 const cmp=r.clan.stars-r.opponent.stars||r.clan.destructionPercentage-r.opponent.destructionPercentage;
 return r.result===(cmp>0?"win":cmp<0?"loss":"draw")&&[...orders].every(o=>o<=orders.size);
}
// Calendar dates refer to the user's local day, inclusive end date.
export function archiveDateRange(from,to){
 const parse=v=>{
  if(!v)return null;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(v))throw Error("Ungültiges Datum.");
  const d=new Date(v+"T00:00:00");
  if(!Number.isFinite(d.getTime())||d.getFullYear()!==Number(v.slice(0,4))||
   d.getMonth()+1!==Number(v.slice(5,7))||d.getDate()!==Number(v.slice(8,10)))throw Error("Ungültiges Datum.");
  return d;
 };
 const a=parse(from),b=parse(to);
 if(a&&b&&a>b)throw Error("Das Enddatum muss nach dem Startdatum liegen.");
 if(b)b.setDate(b.getDate()+1);
 return {from:a?.toISOString()||null,to:b?.toISOString()||null};
}
export function matchesArchiveSearch(row,query){
 const q=String(query||"").trim().toLocaleLowerCase("de-AT");
 return !q||[row.report.opponent.name,row.report.opponent.tag].some(v=>String(v||"").toLocaleLowerCase("de-AT").includes(q));
}
export function archiveRowMarkup(row){
 const r=row.report,[label,tone]=results[r.result];
 return '<details class="normal-war-item"><summary><span class="normal-war-summary-name"><strong>'+esc(r.opponent.name)+
  '</strong><small>'+esc(textDate(row.ended_at))+' · '+r.teamSize+' vs. '+r.teamSize+'</small></span>'+
  '<span class="normal-war-summary-score"><strong>'+r.clan.stars+' : '+r.opponent.stars+' ★</strong><small>'+esc(pct(r.clan.destructionPercentage))+' : '+esc(pct(r.opponent.destructionPercentage))+'</small></span>'+
  '<span class="semantic-text normal-war-result" data-tone="'+tone+'">'+label+'</span></summary>'+
  '<div class="normal-war-detail"></div></details>';
}
export function createNormalWarArchiveView({sb,context,enabled=false,root=document.getElementById("normalWarArchiveSection")}){
 if(!root)return {open(){},reset(){}};
 const $=id=>root.querySelector("#"+id);
 const list=$("normalWarList"),status=$("normalWarStatus"),more=$("normalWarMore"),filters=$("normalWarFilters");
 const search=$("normalWarSearch"),from=$("normalWarFrom"),to=$("normalWarTo"),result=$("normalWarResult");
 let rows=[],epoch=0,identity="",offset=0,hasMore=false,busy=false,invalid=0,appliedFilters=null;
 const key=()=>{const c=context();return enabled&&c.active&&c.clanId&&validTag(c.clanTag)&&c.userId&&["owner","editor","viewer"].includes(c.role)?[c.clanId,c.clanTag,c.userId,c.role].join("|"):""};
 const clear=()=>{rows=[];offset=0;hasMore=false;busy=false;invalid=0;appliedFilters=null;list.replaceChildren();more.hidden=true;};
 function reset(){
  epoch++;identity="";clear();root.hidden=true;status.textContent="";
  filters.reset();
 }
 function render(){
  const visible=rows.filter(row=>matchesArchiveSearch(row,search.value));
  const existing=new Map([...list.children].map(node=>[node.dataset.warKey,node]));
  const next=[];
  for(const row of visible){
   if(existing.has(row.war_key)){next.push(existing.get(row.war_key));continue;}
   const wrapper=document.createElement("div");wrapper.innerHTML=archiveRowMarkup(row);
   const detail=wrapper.firstElementChild;detail.dataset.warKey=row.war_key;next.push(detail);
   detail.addEventListener("toggle",()=>{
    if(!detail.open||detail.dataset.loaded)return;
    if(key()!==identity){reset();return;}
    detail.querySelector(".normal-war-detail").innerHTML=renderWarDetails(row.report,{verifiedArchive:true});
    detail.dataset.loaded="1";
   });
  }
  // Keep open details and focus when loading another page or editing search.
  const keep=new Set(next);
  for(const node of [...list.children])if(!keep.has(node))node.remove();
  next.forEach((node,i)=>{if(list.children[i]!==node)list.insertBefore(node,list.children[i]||null)});
  const suffix=hasMore?" · Weitere Kriege verfügbar.":"";
  status.textContent=(visible.length?visible.length+" von "+rows.length+" geladenen Kriegen":rows.length?"Keine Treffer in den geladenen Kriegen.":"Keine vollständigen Kriegsberichte im gewählten Zeitraum.")+suffix+(invalid?" Einige Berichte konnten nicht verifiziert werden.":"");
  more.hidden=!hasMore;more.disabled=busy;
 }
 async function load({append=false}={}){
  const id=key();if(!id){reset();return;}
  if(append&&(busy||!hasMore||id!==identity))return;
  if(!append){epoch++;clear();identity=id;}
  const stamp=epoch,ctx=context();root.hidden=false;busy=true;more.disabled=true;
  status.textContent="Kriege werden geladen …";
  try{
   if(!append)appliedFilters={range:archiveDateRange(from.value,to.value),result:result.value};
   const {range,result:appliedResult}=appliedFilters;
   let q=sb.from("cwl_normal_war_details").select("clan_id,source_clash_tag,war_key,started_at,ended_at,report")
    .eq("clan_id",ctx.clanId).eq("source_clash_tag",ctx.clanTag);
   if(range.from)q=q.gte("ended_at",range.from);
   if(range.to)q=q.lt("ended_at",range.to);
   if(Object.hasOwn(results,appliedResult))q=q.eq("report->>result",appliedResult);
   const {data,error}=await q.order("ended_at",{ascending:false}).order("war_key",{ascending:true}).range(offset,offset+PAGE-1);
   if(stamp!==epoch)return;
   if(id!==key()){reset();return;}
   if(error||!Array.isArray(data))throw Error("Kriegsberichte konnten nicht geladen werden. Bitte erneut versuchen.");
   const seen=new Set(rows.map(r=>r.war_key));
   for(const row of data){
    if(!isArchiveReport(row,ctx)){invalid++;continue}
    if(!seen.has(row.war_key)){rows.push(row);seen.add(row.war_key)}
   }
   offset+=data.length;hasMore=data.length===PAGE;busy=false;render();
  }catch(e){
   if(stamp!==epoch)return;
   if(id!==key()){reset();return;}
   busy=false;more.disabled=false;status.textContent=e?.message==="Ungültiges Datum."||e?.message?.startsWith("Das Enddatum")?e.message:"Kriegsberichte konnten nicht geladen werden. Bitte erneut versuchen.";
  }
 }
 filters.addEventListener("submit",e=>{e.preventDefault();load()});
 search.addEventListener("input",()=>{if(key()===identity&&!busy)render()});
 more.addEventListener("click",()=>load({append:true}));
 $("normalWarReset").addEventListener("click",()=>{filters.reset();load()});
 function open(){const id=key();if(!id){reset();return;}if(id!==identity)filters.reset();load();}
 return {open,reset};
}

// Latest completed normal war for the Plan. Never infer an end from a
// missing currentwar payload, a pending league, or a failed API request.
export function archivedWarFallbackWindow(lifecycle,payload,clanTag){
 if(!payload?.ok||payload.pending||!validTag(clanTag)||payload.clanTag!==clanTag)return null;
 if(payload.currentWar&&payload.currentWar.state!=="notInWar")return null;
 if(lifecycle?.mode==="idle"&&!payload.active)return {after:null};
 if(lifecycle?.mode!=="postseason"||lifecycle.snapshot?.clanTag!==clanTag)return null;
 const rounds=lifecycle.snapshot.rounds;
 const count=lifecycle.warCount;
 if(!integer(count,1,7)||!Array.isArray(rounds))return null;
 const final=rounds.find(r=>r.day===count);
 if(!final?.available||final.state!=="warEnded")return null;
 const raw=String(final.endTime||"");
 const normalized=raw.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(?:\.\d+)?Z$/,"$1-$2-$3T$4:$5:$6Z");
 const after=time(normalized);
 return Number.isFinite(after)?{after:new Date(after).toISOString()}:null;
}
export async function loadLatestArchivedNormalWar({sb,context,payload,lifecycle}){
 const ctx=context(),window=archivedWarFallbackWindow(lifecycle,payload,ctx.clanTag);
 if(!ctx.active||!ctx.clanId||!ctx.userId||!["owner","editor","viewer"].includes(ctx.role)||!window)return null;
 let query=sb.from("cwl_normal_war_details").select("clan_id,source_clash_tag,war_key,started_at,ended_at,report")
  .eq("clan_id",ctx.clanId).eq("source_clash_tag",ctx.clanTag);
 if(window.after)query=query.gte("started_at",window.after);
 const {data,error}=await query.order("ended_at",{ascending:false}).order("war_key",{ascending:true}).limit(1);
 const next=context();
 if(error||!next.active||ctx.clanId!==next.clanId||ctx.clanTag!==next.clanTag||ctx.userId!==next.userId||ctx.role!==next.role)return null;
 const row=Array.isArray(data)?data[0]:null;
 if(!isArchiveReport(row,ctx)||time(row.ended_at)>Date.now()||(window.after&&time(row.started_at)<time(window.after)))return null;
 return row.report;
}
