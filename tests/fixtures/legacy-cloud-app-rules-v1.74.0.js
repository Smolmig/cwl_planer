// FROZEN ORIGINALS of the inline rule functions of cloud-app.html at v1.74.0 (base commit f334b9b3, tag 2e75bed).
// Source for the characterisation tests (tests/cwl-*-parity.test.cjs). After the shared module cwl-plan-rules.js took over
// these rules, cloud-app.html only delegates; the originals live here so the parity proof stays executable.
// Do NOT edit by hand and do not load in the product. sha256 of the body: 474f08c684128b0bf78c8c1bbc213668e1467551e28ca1595ba85c733bd1e45c
const STRENGTH_LABELS={unknown:"Unbekannt",high:"Oft 3★",medium:"Solide / teils 3★",low:"Selten 3★",verylow:"Normal kein 3★"};
function normalizePlayerTag(v){const t=String(v||"").trim().replace(/\s+/g,"").toUpperCase();if(!t)return"";return t.startsWith("#")?t:"#"+t}
function memberById(id){return state.members.find(m=>m.id===id)||state.archivedMembers.find(m=>m.id===id)}
function playerSnapshot(m){return{id:m.id,name:m.name,playerTag:m.playerTag||"",townHall:m.townHall,threeStar:m.threeStar,fixed:!!m.fixed}}
function normalizeSnapshot(m){if(!m||typeof m!=="object")return null;return{id:String(m.id||""),name:String(m.name||"Unbekannt"),playerTag:normalizePlayerTag(m.playerTag),townHall:Number(m.townHall)>=3&&Number(m.townHall)<=20?Number(m.townHall):null,threeStar:Object.prototype.hasOwnProperty.call(STRENGTH_LABELS,m.threeStar)?m.threeStar:"unknown",fixed:!!m.fixed}}
function normalizeSnapshots(raw){const result={};if(raw&&typeof raw==="object")for(const [id,value] of Object.entries(raw)){const m=normalizeSnapshot(value);if(m)result[id]=m}return result}
function lineupPlayer(id,day){const m=memberById(id),past=state.locks[day]?.locked?state.locks[day]?.snapshots?.[id]:null;return past?{...m,...past,id}:m}
function allKnownMembers(){return [...state.members,...state.archivedMembers]}
function playedCount(){return state.locks.slice(0,state.config.days).filter(l=>l.locked).length}
function playedPrefixLength(){let n=0;for(let i=0;i<state.config.days&&state.locks[i]?.locked;i++)n++;return n}
function lastUnlockableDay(){for(let i=state.config.days-1;i>=0;i--)if(state.locks[i]?.locked)return i;return-1}
function usedInLockedDay(id){return state.locks.slice(0,state.config.days).some(l=>l.locked&&l.lineup.includes(id))}
function confirmedCwlPlanningLocks(){
  const locks=[...state.locks];
  const live=state.cwlLive;
  if(!window.CWLCloud?.active||!window.CWLCloud.hasApiClan?.()||
     !live||live.season===state.cwlLiveIgnoredSeason||!Array.isArray(live.rounds))return locks;
  const date=new Date(),month=date.getUTCFullYear()*12+date.getUTCMonth()+1;
  const season=/^(\d{4})-(\d{2})$/.exec(String(live.season||""));
  const seasonMonth=season?Number(season[1])*12+Number(season[2]):0;
  if(!seasonMonth||month-seasonMonth<0||month-seasonMonth>1)return locks;
  const tags=new Map(allKnownMembers().filter(m=>m.playerTag).map(m=>[normalizePlayerTag(m.playerTag),m.id]));
  for(let d=0;d<state.config.days;d++){
    if(locks[d]?.locked)continue;
    const round=live.rounds[d],players=round?.clan?.members;
    if(round?.available!==true||!["inWar","warEnded"].includes(round.state)||
       round.teamSize!==state.config.slots||!Array.isArray(players)||
       players.length!==state.config.slots)continue;
    const ids=players.map(m=>tags.get(normalizePlayerTag(m.tag)));
    if(ids.some(id=>!id)||new Set(ids).size!==state.config.slots)continue;
    locks[d]={locked:true,lineup:ids,source:"coc-roster-fixed-readonly"};
  }
  return locks;
}
function manualRosterRestricted(){
 return !!(window.CWLCloud?.active&&window.CWLCloud?.hasApiClan?.()&&!window.CWLCloud?.isEmergencyEditing?.());
}
function apiManagedRosterMember(m){
 return manualRosterRestricted()&&!!m?.playerTag&&Number.isInteger(m.cocOrder)&&m.cocSyncState!=="former";
}
function manualStrengthAllowed(){return !(window.CWLCloud?.active&&window.CWLCloud?.hasApiClan?.())}
function reviewLockedForVize(){return window.CWLCloud?.active&&window.CWLCloud?.isPlanLocked?.()&&!window.CWLCloud?.isOwner?.()}
function removeMembers(ids){if([...ids].some(id=>apiManagedRosterMember(state.members.find(m=>m.id===id)))){
 showToast("Spieler aus dem Clash-Clan können nur über den Mitgliederabgleich entfernt werden");
 return {archived:0,removed:0,blocked:true};
}if(reviewLockedForVize()){showToast("Plan freigegeben – Änderungen bitte als Vorschlag einreichen");return {archived:0,removed:0,blocked:true}}let archived=0,removed=0;for(const id of [...ids]){const m=state.members.find(x=>x.id===id);if(!m)continue;if(usedInLockedDay(id)){if(!state.archivedMembers.some(x=>x.id===id))state.archivedMembers.push({...m,statuses:[...m.statuses],participating:false});archived++}else removed++;state.members=state.members.filter(x=>x.id!==id);openRulePanels.delete(id);selectedMembers.delete(id)}return{archived,removed}}
function effectiveStatus(m,d){return m.statuses[d]||"auto"}
function duplicateNameKeys(){const counts={};for(const m of state.members){const k=m.name.trim().toLocaleLowerCase("de");if(k)counts[k]=(counts[k]||0)+1}return new Set(Object.entries(counts).filter(([,n])=>n>1).map(([k])=>k))}
function isDuplicateMember(m){return duplicateNameKeys().has(m.name.trim().toLocaleLowerCase("de"))}
function displayMemberName(m,forCopy=false){if(!m)return"Unbekannt";if(isDuplicateMember(m)&&m.playerTag)return`${m.name} (${m.playerTag})`;return m.name}
function sortIdsByMemberOrder(ids){const order=new Map(state.members.map((m,i)=>[m.id,i]));state.archivedMembers.forEach((m,i)=>order.set(m.id,state.members.length+i));return [...ids].sort((a,b)=>(order.get(a)??9999)-(order.get(b)??9999)||displayMemberName(memberById(a)).localeCompare(displayMemberName(memberById(b)),"de"))}
function futureEligibilityCount(m,start){let n=0;for(let k=start;k<state.config.days;k++)if(m.participating&&m.name.trim()&&effectiveStatus(m,k)!=="out")n++;return n}
function fairnessCandidateScore(m,d,counts){
  return {used:counts[m.id]||0,remaining:futureEligibilityCount(m,d+1),priority:m.priority};
}
function rotationStats(){const rows=state.members.filter(m=>m.participating&&!m.fixed&&m.name.trim()).map(m=>lastPlan.counts[m.id]||0);if(!rows.length)return null;return{min:Math.min(...rows),max:Math.max(...rows),spread:Math.max(...rows)-Math.min(...rows)}}
function rotationWeightLabel(m){
 if(m.rotationWeight==="preferred")return "Bevorzugt";
 if(m.rotationWeight==="less")return "Seltener";
 if(m.rotationWeight==="balanced"||!(m.priority>0))return "Ausgewogen";
 return "Bisher Prio "+m.priority;
}
function availabilityLabel(m){return m.targetDays&&!m.fixed?`Ziel: ${Math.min(m.targetDays,state.config.days)} Einsätze`:""}
function setFirstDay(m,value){if(value&&m.outFromDay&&value>=m.outFromDay){showToast("Erst-ab muss vor Raus-ab liegen");renderMembers();return}m.firstDay=value;if(value)for(let d=0;d<value-1;d++)m.statuses[d]="auto";renderAll("Verfügbarkeit gespeichert · Plan aktualisiert ✓")}
function setOutFromDay(m,value){if(value&&m.firstDay&&value<=m.firstDay){showToast("Raus-ab muss nach Erst-ab liegen");renderMembers();return}m.outFromDay=value;if(value)for(let d=value-1;d<7;d++)m.statuses[d]="auto";renderAll("Verfügbarkeit gespeichert · Plan aktualisiert ✓")}
function memberMetric(){
 const cloud=window.CWLCloud,raw=cloud?.getMemberMetricPreference?.();
 if(["cw","cwl","combined","stars","triples","reliability"].includes(raw))return raw;
 const old=cloud?.getMemberSortPreference?.()||state.config.memberSort;
 return ({"form-cw":"cw","form-combined":"combined","recent-stars":"stars"})[old]||"cwl";
}
function memberFormMode(metric=memberMetric()){
 return ["cw","cwl","combined"].includes(metric)?metric:"combined";
}
function memberMetricValue(b,metric=memberMetric()){
 if(!b)return null;
 if(metric==="reliability")return Number.isFinite(b.currentReliability)?b.currentReliability:null;
 if(!(b.attacks>0)||b.historical||b.tier>2)return null;
 const n=metric==="stars"?b.averageStars:metric==="triples"?b.hitRate:b.formIndex??b.performanceIndex;
 return Number.isFinite(n)?(metric==="stars"?Math.round(n*100)/100:Math.round(n)):null;
}
function currentCwlTripleRate(tag){
 const normalized=normalizePlayerTag(tag);
 const results=Object.values(window.CWLCloud?.getPlayedAttackResults?.()||{})
   .map(day=>day?.[normalized]).filter(r=>r&&!r.missed&&Number.isInteger(r.stars));
 const triples=results.filter(r=>r.stars===3).length;
 const attacks=results.length;
 return {triples,attacks,label:attacks?
  "CWL aktuell · 3★-Quote: "+Math.round(100*triples/attacks)+" % ("+
  triples+"/"+attacks+" Dreier)": "CWL aktuell · 3★-Quote: noch keine belegten Angriffe"};
}
function currentCwlDisplayProgress(results=window.CWLCloud?.getObservedCwlAttackResults?.()||window.CWLCloud?.getPlayedAttackResults?.()||{}){
 if(!window.CWLCloud?.active||!lastPlan)return null;
 const days=Number(state.config.days)||7;
 const members=allKnownMembers();
 const tagOwners=new Map(),duplicates=new Set();
 for(const m of members){
  const tag=normalizePlayerTag(m.playerTag);
  if(!tag)continue;
  if(tagOwners.has(tag))duplicates.add(tag);
  else tagOwners.set(tag,m.id);
 }
 const byId=new Map();
 for(const m of members){
  const tag=normalizePlayerTag(m.playerTag);
  const uniqueTag=tag&&!duplicates.has(tag)&&tagOwners.get(tag)===m.id;
  const scheduled=new Set(lastPlan.dayPlans.filter(dp=>dp.lineup.includes(m.id)).map(dp=>dp.day));
  const executed=new Map(),missed=new Set();
  if(uniqueTag)for(let day=1;day<=days;day++){
   const r=results[day]?.[tag];
   if(!r)continue;
   if(r.missed===true&&r.state==="warEnded")missed.add(day);
   else if(r.missed!==true&&Number.isInteger(r.stars)&&r.stars>=0&&r.stars<=3)
    executed.set(day,r);
  }
  const isClosed=day=>!!state.locks[day-1]?.locked;
  const unknown=[...scheduled].filter(day=>isClosed(day)&&!executed.has(day)&&!missed.has(day)).length;
  const open=[...scheduled].filter(day=>!isClosed(day)&&!executed.has(day)&&!missed.has(day)).length;
  const total=new Set([...scheduled,...executed.keys()]).size;
  const attacks=executed.size;
  const stars=[...executed.values()].reduce((n,r)=>n+r.stars,0);
  const threes=[...executed.values()].filter(r=>r.stars===3).length;
  const running=[...executed.values()].filter(r=>r.state==="inWar").length;
  const completed=[...scheduled].filter(isClosed).length;
  byId.set(m.id,{identifiable:!!uniqueTag,executed:attacks,open,unknown,missed:missed.size,total,
   completed,threes,stars,running,
   hitRate:attacks?Math.round(threes/attacks*100):null,
   averageStars:attacks?stars/attacks:null});
 }
 return byId;
}
function managementOpenCases(person){
 return (person.reviewCases||[]).filter(item=>
   item.state!=="acknowledged"&&item.state!=="exception");
}
function managementRowSummary(person,openCases){
 const kinds=new Set(openCases.map(item=>item.kind));
 if(kinds.has("return_rank"))
  return ["Früheren Rang prüfen","Als Ältester vor einem beobachteten Austritt erfasst"];
 if(kinds.has("performance")){
  const evidence=String(person.promotionNote||"").match(
   /Belegte Clanzeit (\d+)\/(\d+) Tage · API-AG (\d+)\/(\d+) · (\d+)\/(\d+) 3★/);
  return ["Beförderung prüfen",evidence?
   evidence[1]+"/"+evidence[2]+" Clantage · "+evidence[3]+"/"+evidence[4]+
   " Angriffe · "+evidence[5]+" von "+evidence[6]+" mit 3★":
   "Belegte Clanzeit und Angriffsleistung erfüllen die gewählten Kriterien"];
 }
 if(kinds.has("loyalty"))
  return ["Beförderung prüfen","Belegte Clanzeit und Spendenentwicklung erfüllen die Kriterien"];
 const cases=person.reviewCases||[];
 if(cases.length&&cases.every(x=>x.state==="exception"))
  return ["Ausgeblendet","Diese Prüfung wurde für diesen Clan ausgenommen"];
 if(cases.length&&cases.every(x=>x.state==="acknowledged"||x.state==="exception"))
  return ["Bereits geprüft","Ein Hinweis wurde bereits quittiert oder ausgeblendet"];
 if(person.rank==="unknown")return ["Rang unklar","Der aktuelle Clash-Rang ist nicht bestätigt"];
 const q=person.performanceQualification;
 if(q&&person.promotionStatus==="Nachweise offen"){
  const missing=[];
  if(!q.timeOK)missing.push("Clanzeit");
  if(!q.countOK)missing.push("Angriffsstichprobe");
  else if(!q.quoteOK)missing.push("3★-Quote");
  if(missing.length)return ["Kriterien noch nicht erreicht",missing.join(" · ")];
 }
 if(["Nachweise offen","Daten prüfen"].includes(person.promotionStatus))
  return ["Nachweise offen","Aktuelle Clanzeit oder Angriffsdaten nicht bestätigt"];
 if(person.rank==="elder")return ["Keine Empfehlung","Aktuell als Ältester im Clan geführt"];
 return ["Keine Empfehlung","Derzeit keine belegte Beförderungsempfehlung"];
}
function goldpassContext(){
 const c=window.CWLCloud;
 return c?.active&&c.isOwner?.()&&c.hasApiClan?.()?{owner:true,clanId:c.getActiveClanId(),clanTag:c.getActiveClanTag?.(),session:c.getGoldpassSession?.()}:null;
}
function activityGoldpassContext(){
 const c=window.CWLCloud;
 return c?.active&&c.isOwner?.()&&c.hasApiClan?.()?{owner:true,clanId:c.getActiveClanId(),clanTag:c.getActiveClanTag?.(),session:c.getActivitySession?.()}:null;
}
