import {mountStatistics} from "./cwl-stats-workspace.mjs?v=1.70.0";
import {validateHistoryFile,computeWarStats,selectStatWars,computeRecentAttackStats,computeThMatchupComparison,groupCwlRuns,computeStatsTimeline,computeTrendPlotGeometry,formatTrendPeriod,computePlayerDuel,describeWarSelection,selectWarDateScope,computePlayerFormWindows,computeMemberFormSummary,computeMemberFormV2,compareMemberFormV2,sortPlayerFormRows,cleanTag} from "./cwl-stats-core.mjs?v=1.70.0";
import {loadMemberFormClans,mergeMemberFormClans} from "./cwl-member-form-history.mjs?v=1.70.0";
import {loadAccessiblePlayerHistory} from "./cwl-player-linked-history.mjs?v=1.21.0";
import {inspectClashPerkFiles,parseClashPerkSheets,hasClashPerkAttackSheets,parseClashPerkMissedOnly} from "./cwl-clashperk-xlsx.mjs?v=1.70.0";
import {readAllStatWars,planClashPerkMerge,commitClashPerkMerge} from "./cwl-clashperk-import-db.mjs?v=1.70.0";
import {reconcileClashPerkApiHistory,classifyClashPerkApiCandidates,isPotentialClashPerkApiOverlap} from "./cwl-stats-source-reconciliation.mjs?v=1.70.0";
import {sanitizeSnapshot} from "./cwl-live-core.mjs?v=1.3.6";
import {computeComparableForm} from "./cwl-comparable-form.mjs?v=1.16.3";
const $=id=>document.getElementById(id);
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pct=x=>x===null?"–":x+"%";
const attackCount=n=>n+(n===1?" Angriff":" Angriffe");
const formatDate=value=>value?new Date(value).toLocaleDateString("de-AT"):"–";
const chunks=(xs,n)=>Array.from({length:Math.ceil(xs.length/n)},(_,i)=>xs.slice(i*n,(i+1)*n));
/* Server freshness is distinct from historical completeness. GitHub's
   scheduled collector may be delayed; an old success must not look current. */
export function collectorHealthDisplay(health,enabled,now=Date.now()){
  if(!enabled)return {state:"none",
    text:"Für die automatische Erfassung melde dich an und wähle einen Clan aus."};
  const last=health?.last_success_at?new Date(health.last_success_at):null;
  const valid=last&&!Number.isNaN(last.getTime());
  const lastText=valid?
    last.toLocaleString("de-AT",{dateStyle:"short",timeStyle:"short"}):
    "noch kein erfolgreicher Abgleich";
  if(health?.last_error)return {state:"error",
    text:"Der letzte automatische Abgleich ist fehlgeschlagen. Zuletzt erfolgreich: "+lastText+"."};
  if(!valid)return {state:"none",
    text:"Noch kein erfolgreicher automatischer Abgleich bestätigt."};
  const hoursSinceSuccess=now-last.getTime();
  if(!Number.isFinite(hoursSinceSuccess)||hoursSinceSuccess>3*60*60*1000)
    return {state:"stale",
      text:"Neue Kriegsdaten kommen möglicherweise verspätet. Zuletzt erfolgreich: "+lastText+". Neue Angriffe könnten noch fehlen."};
  return {state:"ok",
    text:"Kriegsdaten zuletzt erfolgreich geprüft: "+lastText+". Laufende Kriege bleiben bis zum Abschluss vorläufig."};
}
export function statsLoadNotice(wars=[]){
  const items=Array.isArray(wars)?wars:[];
  const finished=items.filter(w=>w?.finalized===true).length;
  const unconfirmed=items.length-finished;
  if(!items.length)return "Noch keine Kriege gespeichert.";
  const finishedText=finished?
    finished+" abgeschlossene"+(finished===1?"r Krieg":" Kriege")+" gespeichert":
    "Noch keine abgeschlossenen Kriege";
  const pendingText=unconfirmed?
    " · "+unconfirmed+(unconfirmed===1?
      " weiterer Krieg noch nicht bestätigt":" weitere Kriege noch nicht bestätigt"):"";
  return "Historie geladen · "+finishedText+pendingText+".";
}
export function createCloudStats({sb,context,notify,confirmAction,askAction}) {
  let memberFormHistory=null,strategicSnapshot=null;
  let scope=null,wars=[],attacks=[],missedEvents=[],collectorHealth=null,loading=false,loadingClan=null,importing=false,version=0,lastCapture=new Set();
  let sourceReconciliation={deduplicatedWars:0,deduplicatedAttacks:0,conflicts:[]};
  let type="all",last="all",cwlSeasons="all",playerDays="all",sameHigher=false,showFormer=true,search="",order="attacks",section="overview";
  let formWindow=90,formKind="all",formSearch="",formSort="evidence",compareType="all",compareDays="all";
  let trendType="all",trendDays="all";
  let duelLeft="",duelRight="",duelSameTH=true,trendMetric="hitRate",trendGranularity="week";
  const notice=(message,kind="status")=>{
    const e=$("statsFeedback");if(!e)return;
    e.textContent=message||"";
    e.dataset.state=kind;
    e.setAttribute("role",kind==="error"?"alert":"status");
  };
  let cachedPlayerStats=new Map(),cachedRecentStats=new Map(),cachedMemberForms=new Map(),cachedMemberFormsV2=new Map(),lastMemberFormVersion=-1,lastMetricSignature="";
  let comparableProfiles=new Map(),comparableSummary=null,lastComparableRowsMarkup=null;
  let lastFormRowsVersion=-1,lastFormRowsClan=null;
  let viewComparableProfiles=new Map(),viewComparableSummary=null;
  const openStatsPlayers=new Set();
  let cachedSummary=null,lastRowsMarkup=null,lastRowsHost=null,lastRowsVersion=-1,lastRowsClan=null,lastMembersNotifiedVersion=-1;
  let historyAttacksByWar=new Map();
  let lastMatchupVersion=-1,lastMatchupClan=null,lastDuelVersion=-1,lastDuelClan=null,lastTrendVersion=-1,lastTrendClan=null;

  // Preserve a focused native disclosure and its reading position only
  // during data reloads in the same clan. Explicit filter changes should
  // remain free to move the content instead of forcing an old scroll offset.
  function captureRefreshDisclosure(host,selector,priorVersion,priorClan,area){
    const element=host.querySelector(selector);
    const active=document.activeElement;
    const focused=!!element&&active===element;
    const reload=priorVersion>=0&&priorVersion!==version&&
      priorClan===context().clanId&&section===area&&
      $("view-stats")?.classList.contains("active");
    return {focused,top:reload&&element?element.getBoundingClientRect().top:null};
  }
  function restoreRefreshDisclosure(host,selector,captured){
    const element=host.querySelector(selector);
    if(captured.focused)element?.focus({preventScroll:true});
    if(captured.top!==null&&element)
      window.scrollBy(0,element.getBoundingClientRect().top-captured.top);
  }
  function getPlayerStats(tag){return scope===context().clanId?cachedPlayerStats.get(cleanTag(tag))||null:null}
  function getRecentPlayerStats(tag){return scope===context().clanId?cachedRecentStats.get(cleanTag(tag))||null:null}
  function getComparablePlayerStats(tag){return scope===context().clanId?comparableProfiles.get(cleanTag(tag))||null:null}
  function getMemberForm(tag){return scope===context().clanId?cachedMemberForms.get(cleanTag(tag))||null:null}
  function getMemberFormV2(tag){return scope===context().clanId?cachedMemberFormsV2.get(cleanTag(tag))||null:null}
  window.CWLCloudStats={getPlayerStats,getRecentPlayerStats,getComparablePlayerStats,getMemberForm,getMemberFormV2,compareMemberFormV2,onUpdate:()=>window.CWLRefreshMembers?.()};
  // Current roster names are presentation-only. Historic attack identities and
  // former members remain unchanged; values and saved war records are untouched.
  function withCurrentRosterNames(rows,ctx=context()){
    const active=new Set((ctx.memberTags||[]).map(cleanTag));
    const names=new Map();
    for(const member of ctx.memberProfiles||[]){
      const tag=cleanTag(member?.playerTag);
      if(!active.has(tag))continue;
      const name=String(member?.name||"").trim().slice(0,80);
      if(name)names.set(tag,name);
    }
    return rows.map(p=>{
      const name=names.get(cleanTag(p.tag));
      return name&&name!==p.name?{...p,name}:p;
    });
  }
  const formPct=rate=>rate===null||!Number.isFinite(rate)?"–":rate+" %";
  const formStar=number=>number===null||!Number.isFinite(number)?"–":
    number.toLocaleString("de-AT",{minimumFractionDigits:2,maximumFractionDigits:2})+" ★";
  function renderComparableForm(){
    const host=$("statsFormRows"),desc=$("statsFormIntro");
    const ctx=context();
    if(!host||!ctx.active||scope!==ctx.clanId)return;
    const key=JSON.stringify([version,formKind,ctx.memberTags,ctx.memberProfiles,Math.floor(Date.now()/60000)]);
    const data=formMemo?.key===key?formMemo.value:computePlayerFormWindows(wars,attacks,{
      windows:[30,90,180],memberTags:ctx.memberTags||[],memberProfiles:ctx.memberProfiles||[],
      missedEvents,warType:formKind
    });
    formMemo={key,value:data};
    for(const button of document.querySelectorAll("#view-stats [data-form-kind]")){
      const active=button.dataset.formKind===formKind;
      button.classList.toggle("active",active);
      button.setAttribute("aria-pressed",String(active));
    }
    const term=formSearch.trim().toLocaleLowerCase("de");
    const rows=sortPlayerFormRows(data.players.filter(p=>
      !term||p.name.toLocaleLowerCase("de").includes(term)||p.tag.toLowerCase().includes(term)
    ),formWindow,formSort);
    for(const button of document.querySelectorAll("#view-stats [data-form-window]")){
      const active=Number(button.dataset.formWindow)===formWindow;
      button.classList.toggle("active",active);
      button.setAttribute("aria-pressed",String(active));
    }
    const usable=rows.filter(p=>p.windows[formWindow].attacks>0).length;
    const unassessed=rows.length-usable;
    if(desc)desc.textContent=
      (formKind==="cwl"?"Nur CWL-Kriegstage":"CWs und CWL-Kriegstage")+" · "+
      usable+" Spieler mit vergleichbaren Angriffen · "+
      unassessed+" ohne gleich-RH-Angriffe. "+
      (formSort==="evidence"?
        "Sortiert nach Formwert · Gleichstand: Ø Sterne, dann Ø Zerstörung (nur vollständig belegt).":
        formSort==="hitRate"?"Sortiert nach 3★-Quote; bei Gleichstand Ø Sterne, dann Ø Zerstörung (nur vollständig erfasst).":
        formSort==="reliability"?"Sortiert nach nachgewiesener Zuverlässigkeit.":
        "Alphabetisch sortiert.");
    const sameClanRefresh=section==="form"&&$("view-stats")?.classList.contains("active")&&
      lastFormRowsVersion>=0&&lastFormRowsVersion!==version&&lastFormRowsClan===ctx.clanId;
    const topMargin=Math.max(0,document.querySelector(".topbar")
      ?.getBoundingClientRect().bottom||0)+4;
    const anchor=sameClanRefresh?[...host.querySelectorAll(".stats-form-row")].find(el=>{
      const box=el.getBoundingClientRect();
      return box.bottom>topMargin&&box.top<window.innerHeight-24;
    }):null;
    const anchorTag=anchor?.dataset.formTag,anchorTop=anchor?.getBoundingClientRect().top;
    const markup=rows.length?rows.map((p,i)=>{
      const b=p.windows[formWindow],hasAttacks=b.attacks>0;
      const documented=attacks.some(a=>cleanTag(a.attacker_tag)===p.tag);
      const triples=hasAttacks?b.triples+" von "+b.attacks:"Keine";
      const pct=b.hitRate===null?"–":b.hitRate+" %";
      const destructionText=b.averageDestruction===null?"nicht erfasst":
        b.averageDestruction.toLocaleString("de-AT",{maximumFractionDigits:2})+" %";
      const destructionCoverage=b.destructionSamples+"/"+b.attacks+" gleich-RH-Angriffe";
      const provisional=b.reliabilityProvisional===true;
      const quality=hasAttacks?b.quality:"Keine gleich-RH-Angriffe";
      const sortByForm=formSort==="evidence"||formSort==="name";
      const mainLabel=formSort==="reliability"?"Zuverlässigkeit":
        formSort==="hitRate"?"3★-Quote":
        b.formIndex!==null?(b.formProvisional?"Vorläufiger Formwert":"Formwert"):
        "Leistungswert";
      const mainValue=formSort==="reliability"?
          (b.reliability!==null?(provisional?"≈ ":"")+b.reliability+" %":"–"):
        formSort==="hitRate"?pct:
        b.formIndex!==null?(b.formProvisional?"≈ ":"")+b.formIndex+" / 100":
        b.performanceIndex!==null?b.performanceIndex+" / 100":"–";
      const reliability=b.reliability!==null?
        (provisional?"Vorläufige Zuverlässigkeit ≈ ":"Zuverlässigkeit ")+
        b.reliability+" % · "+b.performed+" ausgeführt, "+
        b.missedKnown+" nachweislich verpasst"+
        (provisional?" · Daten unvollständig, tatsächlicher Wert kann abweichen":""):
        (b.performed+b.missedKnown?
          "Zuverlässigkeit nicht vollständig belegbar · "+
            b.performed+" ausgeführt, "+b.missedKnown+" nachweislich verpasst":
          "Zuverlässigkeit nicht belegbar");
      const scoreHint=b.formProvisional?
        " · Vorläufige Schätzung aus belegten Angriffen, nicht abschließend":
        sortByForm&&b.formIndex===null&&b.performanceIndex!==null?
        " · Nur Leistungswert, weil Fehlangriffe nicht vollständig belegt sind":"";
      const rateLine="3★-Quote "+pct+" · "+(hasAttacks?
        b.triples+" von "+b.attacks+" Angriffen gegen gleiches RH":
        "keine vergleichbaren Angriffe");
      const other=b.excludedDifferentRH+b.excludedUnknownRH;
      const details= [
        "Ø Sterne "+(hasAttacks?
          b.averageStars.toLocaleString("de-AT",{minimumFractionDigits:2,maximumFractionDigits:2})+" ★":"–"),
        "Ø Zerstörung "+destructionText+" ("+destructionCoverage+")"+
          (!b.destructionComplete&&hasAttacks?
            " · lückenhaft, nicht zur Rangfolge verwendet":""),
        "Gleiches RH: "+b.attacks+" Angriffe (CW "+b.normal+" / CWL "+b.cwl+")",
        other?b.excludedDifferentRH+" andere RH · "+b.excludedUnknownRH+" RH unbekannt":null,
        b.newest?"Letzter gleich-RH-Angriff: "+new Date(b.newest).toLocaleDateString("de-AT"):null
      ].filter(Boolean);
      return "<div class='stats-form-row' data-form-tag='"+esc(p.tag)+"'>"+
        "<div class='stats-form-top'>"+
          "<div class='stats-form-person'><span class='stats-form-rank' aria-label='Listenposition "+(i+1)+"'>"+(i+1)+".</span>"+
            "<button type='button' class='sxLink' data-stat-profile='"+esc(p.tag)+"'><b>"+esc(p.name)+"</b></button><small>"+(p.former?"Ehemaliger Spieler · ":"")+esc(quality)+"</small></div>"+
          "<div class='stats-form-primary' aria-label='"+esc(mainLabel+" "+mainValue)+"'>"+
            "<span>"+esc(mainLabel)+"</span><strong>"+esc(mainValue)+"</strong></div>"+
        "</div>"+
        "<div class='stats-form-results'>"+
          "<small class='stats-form-rate'>"+esc(rateLine)+"</small>"+
          "<div class='stats-bar-track' role='img' aria-label='"+esc(hasAttacks?"3★-Quote "+pct:"Keine auswertbaren Angriffe gegen gleiches RH")+"'>"+
            (hasAttacks?"<div class='stats-bar-fill' style='width:"+b.hitRate+"%'></div>":"")+
          "</div>"+
          "<small class='stats-form-evidence'>"+esc(reliability+scoreHint)+"</small>"+
          "<details class='stats-form-player-details'><summary>Angriffsdetails</summary>"+
            "<ul>"+details.map(text=>"<li>"+esc(text)+"</li>").join("")+"</ul>"+
            (documented?
              "<button type='button' class='stats-current-profile-action' data-current-profile='"+esc(p.tag)+"'>Aktuelles RH prüfen</button>"+
              "<div class='stats-current-profile-result' role='status' aria-live='polite'></div>":"")+
            "<button type='button' class='stats-linked-history-action' data-linked-player='"+esc(p.tag)+"'>Weitere zugängliche Clans prüfen</button>"+
            "<div class='stats-linked-history-result' role='status' aria-live='polite'></div>"+
          "</details>"+
        "</div></div>";
    }).join(""):"<p class='stats-note'>"+(term?
      "Keine Spieler für diese Suche.":"Noch keine Clanmitglieder oder dokumentierten Angriffe vorhanden.")+"</p>";
    if(lastComparableRowsMarkup!==markup){
      host.innerHTML=markup;lastComparableRowsMarkup=markup;
      if(anchorTag&&Number.isFinite(anchorTop)){
        const restored=[...host.querySelectorAll(".stats-form-row")]
          .find(el=>el.dataset.formTag===anchorTag);
        if(restored)window.scrollBy(0,restored.getBoundingClientRect().top-anchorTop);
      }
    }
    lastFormRowsVersion=version;lastFormRowsClan=ctx.clanId;
  }
  let rankedView,rankedImport,overviewMemo,formMemo,rankSnapshot,scopeMemo;
  function readRanked(){
    const clan=context().clanId;
    if(rankSnapshot?.clan===clan&&Date.now()-rankSnapshot.at<300000)return rankSnapshot.pending;
    const pending=Promise.resolve().then(()=>sb.rpc("cwl_ranked_overview",{p_clan:clan,p_season:null}));
    rankSnapshot={clan,at:Date.now(),pending};
    return pending;
  }
  const workspace=$("sx-profile")&&mountStatistics({root:$("view-stats"),sb,readRanked,context,
    navigate:next=>{setStatsSection(next);if(next!=="ranked")render()},
    openRanked:row=>rankedImport?.then(()=>{if(section==="ranked")rankedView?.openPlayer(row)})});
  function clearWorkspace(){workspace?.reset();overviewMemo=formMemo=rankSnapshot=scopeMemo=null}

  function showRanked(){
    const root=$("statsRanked");
    if(!root || !context().active || !context().clanId)return;
    if(rankedView){rankedView.show();return}
    rankedImport??=import("./cwl-ranked-view.mjs?v=1.70.0").then(({createRankedView})=>{
      rankedView=createRankedView({root,sb,context,readRanked,onProfile:workspace?.openRankedProfile});
      if(section==="ranked")rankedView.show();
    }).catch(()=>{
      rankedImport=null;
      root.querySelector(".ranked-list-status").textContent="Ranked konnte nicht geöffnet werden.";
    });
  }
  function setStatsSection(next){
    if(!["overview","players","form","compare","history","ranked"].includes(next))return;
    section=next;
    for(const button of document.querySelectorAll("#statsSectionTabs [data-stats-section]")){
      const active=button.dataset.statsSection===section;
      button.classList.toggle("active",active);
      button.setAttribute("aria-pressed",String(active));
    }
    for(const panel of document.querySelectorAll("#view-stats [data-stats-panel]"))
      panel.hidden=panel.dataset.statsPanel!==section;
    if($("statsCollectorHealth"))$("statsCollectorHealth").hidden=section==="ranked";
    const description=$("statsHeaderDescription");
    if(description)description.textContent=section==="ranked" ?
      "Turniere, Angriffe und Verteidigungen deines Clans." :
      "Angriffe, Sterne und Zuverlässigkeit – aus den Kriegen, die tatsächlich erfasst wurden.";
    if(section==="ranked")showRanked();
  }
  function comparisonWars(){
    return selectWarDateScope(wars,{type:compareType,days:compareDays});
  }
  function starStack(dist,count){
    if(!count)return "<p class='stats-note'>Keine Sternverteilung dokumentiert.</p>";
    return "<div class='stats-stacked-stars' role='img' aria-label='"+
      esc([0,1,2,3].map(i=>i+" Sterne: "+dist[i]+" von "+count).join("; "))+"'>"+
      dist.map((n,i)=>"<span class='stars-"+i+"' style='width:"+
        (n/count*100).toFixed(2)+"%'></span>").join("")+"</div>"+
      "<div class='stats-star-legend'>"+dist.map((n,i)=>
        "<span class='stats-star-key stars-"+i+"'><i aria-hidden='true'></i>"+
        "<b>"+i+"★</b><span>"+n+" Angriff"+(n===1?"":"e")+"</span></span>"
      ).join("")+"</div>";
  }
  function renderMatchups(){
    const host=$("statsMatchupComparison"),label=$("statsCompareScope");
    if(!host)return;
    const chosen=comparisonWars();
    const warTypeLabel=compareType==="normal"?"normale CWs":
      compareType==="cwl"?"CWL-Kriegstage":"CW-/CWL-Kriegstage";
    if(label)label.textContent=chosen.length?
      chosen.length+" abgeschlossene "+warTypeLabel+
        " ausgewählt. Die übrige Statistik bleibt unverändert.":
      wars.length?
        "Keine abgeschlossenen Kriege für diese Auswahl. Zeitraum oder Kriegsart ändern.":
        "Noch keine abgeschlossenen Kriege erfasst.";
        const data=computeThMatchupComparison(chosen,attacks,{type:"all",last:"all",cwlSeasons:"all"});
    if(!data.some(row=>row.attacks>0)){
      host.innerHTML="<p class='stats-note'>"+(chosen.length?
        "Für diese Kriege sind noch keine Angriffe erfasst. Eine 3★-Quote ist deshalb nicht bekannt.":
        "Keine Kriege für diesen Vergleich. Wähle einen anderen Zeitraum oder eine andere Kriegsart.")+
        "</p>";
      lastMatchupVersion=version;lastMatchupClan=context().clanId;
      return;
    }
    const labels={lower:"Gegner-RH niedriger",same:"Gleiches Rathaus",higher:"Gegner-RH höher",unknown:"RH unbekannt"};
    // Only show the selected war type in the optional breakdown. A CW-only
    // filter must not leave an empty CWL panel (or vice versa).
    const kinds=compareType==="normal"?[["normal","Normale Clankriege"]]:
      compareType==="cwl"?[["cwl","CWL"]]:
      [["normal","Normale Clankriege"],["cwl","CWL"]];
    // First-glance comparison uses the same filtered attacks as the detail view.
    // Comparing a CW against lower RH with CWL at equal RH is an observation,
    // not evidence of a particular player quality or a causal league effect.
    const threeFor=kind=>[
      {kind,matchup:"lower",label:(kind==="cwl"?"CWL":"CW")+" · niedrigeres RH"},
      {kind,matchup:"same",label:(kind==="cwl"?"CWL":"CW")+" · gleiches RH"},
      {kind,matchup:"higher",label:(kind==="cwl"?"CWL":"CW")+" · höheres RH"}
    ];
    const highlights=compareType==="normal"?threeFor("normal"):
      compareType==="cwl"?threeFor("cwl"):
      [threeFor("normal")[0],threeFor("normal")[1],threeFor("cwl")[1]];
    const intro=compareType==="all"?
      "CW gegen niedrigeres und gleiches RH sowie CWL gegen gleiches RH – mit belegter Angriffszahl.":
      "3★-Quoten gegen niedrigere, gleiche und höhere Rathausstufen – nur für "+
      (compareType==="normal"?"normale Clankriege.":"CWL-Kriegstage.");
    const highlightsHtml="<p class='stats-highlight-intro'>"+intro+"</p>"+
      "<div class='stats-highlight-cols' role='group' aria-label='Drei-Sterne-Quote nach Gegnerstärke und Kriegsart'>"+
      highlights.map(item=>{
        const row=data.find(r=>r.type===item.kind&&r.matchup===item.matchup);
        const count=row?.attacks||0;
        const quote=count?row.hitRate:null;
        const height=quote===null?0:Math.max(2,Math.min(100,Number(quote)||0));
        return "<div class='stats-highlight-col'><strong>"+(quote===null?"–":quote+" %")+"</strong>"+
          "<div class='stats-highlight-plot' role='img' aria-label='"+esc(item.label+": "+
            (quote===null?"keine Daten":quote+" Prozent aus "+count+" Angriffen"))+"'>"+
            (quote===null?"":"<div class='stats-highlight-fill' style='height:"+height+"%'></div>")+
          "</div><span>"+esc(item.label)+"</span><small>"+
            (count?row.triples+" von "+count+" Angriffen": "Keine Angriffe")+
            (count>0&&count<6?" · wenige Daten":"")+"</small></div>";
      }).join("")+"</div>"+
      "<p class='stats-note'>Die Werte beschreiben eure dokumentierten Angriffe. "+
      "Unterschiedliche Gegnerbasen, Anzahl der Angriffe und CWL-Bedingungen können die Quoten beeinflussen.</p>";
    const wasBreakdownOpen=host.querySelector(".stats-matchup-breakdown")?.open===true;
    const focusContext=captureRefreshDisclosure(host,
      ".stats-matchup-breakdown > summary",lastMatchupVersion,lastMatchupClan,"compare");
    host.innerHTML=highlightsHtml+"<details class='stats-matchup-breakdown'"+
      (wasBreakdownOpen?" open":"")+"><summary>Weitere Rathaus-Kombinationen und Sternverteilungen</summary>"+
      "<div class='stats-matchup-grid'>"+kinds.map(([kind,title])=>{
      const rows=data.filter(row=>row.type===kind);
      const n=rows.reduce((sum,row)=>sum+row.attacks,0);
      return "<div class='stats-matchup-group'><h4>"+title+" · "+n+" Angriffe</h4>"+
        "<div class='stats-compare-bars'>"+
        rows.map(row=>"<div class='stats-compare-line'>"+
          "<div class='stats-compare-line-head'><span>"+labels[row.matchup]+"</span>"+
          "<strong>"+(row.attacks?row.hitRate+" % 3★":"–")+"</strong></div>"+
          "<div class='stats-bar-track' role='img' aria-label='"+esc(labels[row.matchup]+": "+
            (row.attacks?row.hitRate+" Prozent aus "+row.attacks+" Angriffen":"Keine Angriffe"))+"'>"+
            (row.attacks?"<div class='stats-bar-fill' style='width:"+row.hitRate+"%'></div>":"")+
          "</div><small>"+(row.attacks?row.triples+" von "+row.attacks+
            " Dreier · Ø "+row.averageStars.toLocaleString("de-AT",
              {minimumFractionDigits:2,maximumFractionDigits:2})+" ★":
            "Keine Angriffe dokumentiert")+"</small>"+
          (row.attacks?starStack(row.starDistribution,row.attacks):"")+
        "</div>").join("")+"</div></div>";
    }).join("")+"</div></details>";
    lastMatchupVersion=version;lastMatchupClan=context().clanId;
    restoreRefreshDisclosure(host,".stats-matchup-breakdown > summary",focusContext);
  }
  function renderDuel(){
    const host=$("statsDuelResults"),first=$("statsDuelLeft"),second=$("statsDuelRight");
    if(!host||!first||!second)return;
    const chosen=comparisonWars();
    const available=withCurrentRosterNames(computeWarStats(chosen,attacks,{
      type:"all",last:"all",cwlSeasons:"all",showFormer:true
    }).rows).filter(p=>p.tag&&p.attacks>0)
      .sort((a,b)=>a.name.localeCompare(b.name,"de"));
    const keyed=new Map(available.map(p=>[cleanTag(p.tag),p]));
    if(!keyed.has(duelLeft))duelLeft=available[0]?.tag||"";
    if(!keyed.has(duelRight)||duelRight===duelLeft)
      duelRight=available.find(p=>p.tag!==duelLeft)?.tag||"";
    const options="<option value=''>Spieler wählen</option>"+available
      .map(p=>"<option value='"+esc(p.tag)+"'>"+esc(p.name)+"</option>").join("");
    const signature=available.map(p=>p.tag+":"+p.name).join("|");
    for(const select of [first,second]){
      if(select.dataset.optionSignature!==signature){
        select.innerHTML=options;select.dataset.optionSignature=signature;
      }
    }
    first.value=duelLeft;second.value=duelRight;
    if($("statsDuelSameTH"))$("statsDuelSameTH").checked=duelSameTH;
    if(!duelLeft||!duelRight){
      host.innerHTML="<p class='stats-note'>Für einen direkten Vergleich brauchst du zwei Spieler mit erfassten Angriffen. Wähle bei Bedarf einen größeren Zeitraum.</p>";
      return;
    }
    const results=computePlayerDuel(chosen,attacks,duelLeft,duelRight,{
      type:"all",last:"all",cwlSeasons:"all",sameTH:duelSameTH
    });
    const human=n=>n===null?"–":String(n)+" %";
    const fmtAvg=n=>n===null?"–":n.toLocaleString("de-AT",{
      minimumFractionDigits:2,maximumFractionDigits:2})+" ★";
    const dataQuality=n=>n===0?"Keine Angriffe":n<6?"Wenige Daten":
      n<15?"Erste Tendenz":"Viele Angriffe erfasst";
    // Render the same underlying numbers, but with a single visible
    // comparison hierarchy. Detailed star charts belong behind one disclosure.
    const renderOne=(p,i)=>{
      const name=keyed.get(cleanTag(p.tag))?.name||p.tag;
      return "<div class='stats-duel-person'><h4><span class='stats-duel-player-key'>Spieler "+
        (i===0?"A":"B")+"</span><button type='button' class='sxLink' data-stat-profile='"+esc(p.tag)+"'>"+esc(name)+"</button></h4>"+
        "<div class='stats-form-figure'><span>3★-Quote</span><strong>"+
          human(p.hitRate)+"</strong></div>"+
        "<div class='stats-bar-track' role='img' aria-label='"+esc(
          p.attacks?p.triples+" von "+p.attacks+" Dreier, "+human(p.hitRate):
            "Keine passenden Angriffe dokumentiert")+"'>"+
          (p.attacks?"<div class='stats-bar-fill' style='width:"+
            p.hitRate+"%'></div>":"")+
        "</div><p class='stats-duel-sample'>"+
          (p.attacks?p.triples+" von "+p.attacks+" Angriffen":
            "Keine passenden Angriffe")+
        "</p><small class='stats-duel-quality'>"+dataQuality(p.attacks)+
        "</small></div>";
    };
    const row=(kind,label)=>{
      const [a,b]=results.players.map(p=>p[kind]);
      const cell=(g,side)=>{
        const value=g.attacks?human(g.hitRate)+" · "+g.triples+"/"+g.attacks+" Dreier":
          "Keine Angriffe";
        return "<span class='stats-duel-split-value' aria-label='"+
          esc("Spieler "+side+": "+label+", "+value)+"'>"+value+"</span>";
      };
      return "<div class='stats-duel-split-row'><span class='stats-duel-split-label'>"+
        label+"</span>"+cell(a,"A")+cell(b,"B")+"</div>";
    };
    const previousOpen=host.querySelector(".stats-duel-details")?.open===true;
    const focusContext=captureRefreshDisclosure(host,
      ".stats-duel-details > summary",lastDuelVersion,lastDuelClan,"compare");
    const extra=p=>{
      const name=keyed.get(cleanTag(p.tag))?.name||p.tag;
      return "<div class='stats-duel-extra'><h4>"+esc(name)+"</h4>"+
        "<p>"+p.wars+" Kriege · Ø "+fmtAvg(p.averageStars)+
        (p.lastWar?" · letzter Krieg "+
          esc(new Date(p.lastWar).toLocaleDateString("de-AT")):"")+"</p>"+
        starStack(p.starDistribution,p.attacks)+"</div>";
    };
    const lowSample=results.players.some(p=>p.attacks<6);
    host.innerHTML="<div class='stats-duel-grid'>"+
      results.players.map(renderOne).join("")+"</div>"+
      "<div class='stats-duel-splits' role='group' aria-label='CWL und normale Clankriege pro Spieler'>"+
        "<div class='stats-duel-split-head'><span>Kriegsart</span>"+
          "<span>Spieler A</span><span>Spieler B</span></div>"+
        row("normal","Normaler CW")+row("cwl","CWL")+"</div>"+
      "<p class='stats-note stats-duel-caveat'>"+
        (duelSameTH?"Nur Angriffe gegen dasselbe Rathaus.":
          "Alle Gegner-Rathäuser, auch niedrigere und höhere.")+
        " Gleiche Auswahl von "+results.selectedWars+
        " Kriegen, aber unterschiedliche Gegner und Angriffszahlen. "+
        (lowSample?"Wenige Angriffe erlauben noch keinen belastbaren Vergleich.":
          "Die Quoten sind keine allgemeine Spielstärkebewertung.")+
      "</p>"+
      "<details class='stats-duel-details'"+(previousOpen?" open":"")+">"+
        "<summary>Sternverteilung und weitere Angriffsdaten</summary>"+
        "<div class='stats-duel-extra-grid'>"+
          results.players.map(extra).join("")+"</div></details>";
    lastDuelVersion=version;lastDuelClan=context().clanId;
    restoreRefreshDisclosure(host,".stats-duel-details > summary",focusContext);
  }
  function renderTimeline(){
    const chart=$("statsTrendChart"),detail=$("statsTrendTable");
    if(!chart||!detail)return;
    const ownWars=selectWarDateScope(wars,{type:trendType,days:trendDays});
    const trend=computeStatsTimeline(ownWars,attacks,{type:"all",last:"all",cwlSeasons:"all",granularity:trendGranularity});
    const all=trend.rows,rows=all.slice(-20);
    const W=760,H=252,L=48,R=18,T=20,B=43;
    const layout=computeTrendPlotGeometry(rows,{
      granularity:trendGranularity,width:W,left:L,right:R
    });
    const missingLabel=trendGranularity==="week"?"Wochen":
      trendGranularity==="day"?"Tage":"Monate";
    const coverage=rows.length===0?
      "Noch keine Angriffe für einen Verlauf erfasst.":
      rows.length===1?
        "Nur ein beobachteter Zeitraum – ein Trend ist daraus nicht ableitbar.":
        layout.missingPeriods?
          "Zwischen den dargestellten Punkten liegen "+layout.missingPeriods+" "+
            missingLabel+" ohne dokumentierte Angriffe – keine 0-%-Werte.":
          "Zwischen den dargestellten Punkten gibt es keine ganzen unbeobachteten "+missingLabel+".";
    if($("statsTrendScope"))$("statsTrendScope").textContent=!ownWars.length?
      (wars.length?
        "Keine abgeschlossenen Kriege für diese Auswahl. Zeitraum oder Kriegsart ändern.":
        "Noch keine abgeschlossenen Kriege erfasst."):
      ownWars.length+(ownWars.length===1?" ausgewählter Krieg · ":" ausgewählte Kriege · ")+
      trend.recordedAttacks+(trend.recordedAttacks===1?
        " erfasster Angriff. ":" erfasste Angriffe. ")+coverage+
      (rows.length>1?" Lücken bleiben im Diagramm offen.":"");
        const signature=[version,trendType,trendDays,trendMetric,trendGranularity].join("|");
    if(chart.dataset.signature===signature)return;
    chart.dataset.signature=signature;
    const label=trendMetric==="hitRate"?"3★-Quote":"Ø Sterne";
    const colors={normal:"series-cw",cwl:"series-cwl"};
    if(!rows.length){
      chart.innerHTML="<p class='stats-note'>Noch kein Verlauf möglich: In dieser Auswahl sind keine Angriffe erfasst.</p>";
      detail.replaceChildren();return;
    }
    const plotH=H-T-B,maximum=trendMetric==="hitRate"?100:3;
    const x=i=>layout.positions[i];
    const y=value=>T+(maximum-value)/maximum*plotH;
    const point=(kind,i,row)=>{
      const v=row[kind][trendMetric],n=row[kind].attacks;
      if(v===null)return null;
      return {x:x(i),y:y(v),value:v,n,key:row.key,
        title:(kind==="cwl"?"CWL":"Normaler CW")+" · "+formatTrendPeriod(row.key,trendGranularity)+
          " · "+(trendMetric==="hitRate"?"3★-Quote: ":"Ø Sterne je Angriff: ")+
          v+(trendMetric==="hitRate"?" %":" ★")+
          " · "+attackCount(n)};
    };
    const grid=[0,.25,.5,.75,1].map(part=>{
      const yy=y(part*maximum),v=part*maximum;
      return "<line class='gridline' x1='"+L+"' x2='"+(W-R)+"' y1='"+yy+"' y2='"+yy+"'/>"+
        "<text class='axislabel' text-anchor='end' x='"+(L-8)+"' y='"+(yy+4)+"'>"+
        (trendMetric==="hitRate"?Math.round(v)+"%":v.toFixed(2).replace(".",","))+"</text>";
    }).join("");
    // Tick labels are spaced by actual pixels, not by number of observations.
    let previousTick=-Infinity;
    const axis=rows.map((row,i)=>{
      if(i!==0&&x(i)-previousTick<95)return "";
      previousTick=x(i);
      return "<text class='axislabel' text-anchor='middle' x='"+x(i).toFixed(1)+
        "' y='"+(H-18)+"'>"+
        esc(formatTrendPeriod(row.key,trendGranularity,{short:true}))+"</text>";
    }).join("");
    const gaps=layout.gaps.map(g=>{
      const yy=H-B+8;
      return "<path class='stats-gap-mark' d='M "+(g.midX-6).toFixed(1)+" "+
        yy+" l4 -7 m3 7 l4 -7'><title>"+
        esc(g.skipped+" "+(g.skipped===1?
          (trendGranularity==="month"?"Monat":trendGranularity==="week"?"Woche":"Tag"):
          missingLabel)+" ohne dokumentierte Angriffe")+"</title></path>";
    }).join("");
    const series=["normal","cwl"].map(kind=>{
      const pts=rows.map((row,i)=>point(kind,i,row)).filter(Boolean);
      if(!pts.length)return "";
      const lines=layout.segments[kind].map(indices=>
        "<polyline class='statline "+colors[kind]+
        "' points='"+indices.map(i=>{
          const p=point(kind,i,rows[i]);
          return p.x.toFixed(1)+","+p.y.toFixed(1);
        }).join(" ")+"'/>").join("");
      const dots=pts.map(p=>kind==="cwl"?
        "<polygon class='statpoint "+colors[kind]+"' points='"+
          [[p.x,p.y-6],[p.x+6,p.y],[p.x,p.y+6],[p.x-6,p.y]]
            .map(v=>v.map(n=>n.toFixed(1)).join(",")).join(" ")+"'><title>"+
          esc(p.title)+"</title></polygon>":
        "<circle class='statpoint "+colors[kind]+"' cx='"+
          p.x.toFixed(1)+"' cy='"+p.y.toFixed(1)+"' r='5'><title>"+
          esc(p.title)+"</title></circle>").join("");
      return lines+dots;
    }).join("");
    chart.innerHTML="<svg role='img' aria-label='"+esc(label+
      " nach "+(trendGranularity==="week"?"Wochen":trendGranularity==="day"?"Tagen":"Monaten")+
      "; Kalenderabstände maßstabsgetreu; Lücken ohne gemessene Angriffe bleiben ohne Linie. Kreise: normale CWs, Rauten: CWL. Angriffsanzahl steht in der Datentabelle")+
      "' viewBox='0 0 "+W+" "+H+"' preserveAspectRatio='xMidYMid meet'>"+
      grid+gaps+axis+series+"</svg>";
    const wasOpen=detail.querySelector("details")?.open===true;
    const focusContext=captureRefreshDisclosure(detail,
      "details > summary",lastTrendVersion,lastTrendClan,"history");
    const previousTable=detail.querySelector(".stats-war-history-scroll");
    const reloadTable=lastTrendVersion>=0&&lastTrendVersion!==version&&
      lastTrendClan===context().clanId&&section==="history"&&
      $("view-stats")?.classList.contains("active");
    const tableScrollLeft=reloadTable&&previousTable?previousTable.scrollLeft:null;
    const tableFocused=reloadTable&&document.activeElement===previousTable;
    const fmt=(data)=>{
      const val=data[trendMetric];
      return data.attacks?(val+(trendMetric==="hitRate"?" %":" ★")+
        " ("+attackCount(data.attacks)+")"):"–";
    };
    const table=all.slice().reverse().map(row=>"<tr><td>"+esc(formatTrendPeriod(row.key,trendGranularity))+
      "</td><td>"+fmt(row.normal)+"</td><td>"+fmt(row.cwl)+"</td></tr>").join("");
    detail.innerHTML="<details"+(wasOpen?" open":"")+"><summary>Alle "+all.length+
      " erfassten Zeiträume mit Angriffsanzahl anzeigen</summary>"+
      "<div class='stats-war-history-scroll' role='region' tabindex='0' "+
        "aria-label='Verlaufstabelle; auf kleinen Bildschirmen seitlich scrollen'>"+
      "<table><thead><tr><th scope='col'>Zeitraum</th><th scope='col'>CW</th><th scope='col'>CWL</th></tr></thead><tbody>"+
      table+"</tbody></table></div></details>"+
      (all.length>20?"<p class='stats-note'>Das Diagramm zeigt die letzten 20 Zeiträume. In der Tabelle stehen alle.</p>":"");
    lastTrendVersion=version;lastTrendClan=context().clanId;
    const nextTable=detail.querySelector(".stats-war-history-scroll");
    if(tableScrollLeft!==null&&nextTable)nextTable.scrollLeft=tableScrollLeft;
    if(tableFocused)nextTable?.focus({preventScroll:true});
    restoreRefreshDisclosure(detail,"details > summary",focusContext);
  }
  function render(){
    setStatsSection(section);
    const ctx=context(),view=$("view-stats");
    if(!view)return;
    const enabled=!!ctx.active&&!!ctx.clanId;
    // Capture the visible war before the timeline/table above it grows or
    // shrinks. Waiting until renderWarHistory() loses that prior position.
    let earlyHistoryAnchor=null;
    const historyHost=$("statsWarHistory");
    if(enabled&&section==="history"&&view.classList.contains("active")&&
       historyHost?.dataset.historyClan===String(ctx.clanId)&&
       historyHost.hasAttribute("data-history-version")&&
       Number(historyHost.dataset.historyVersion)!==version){
      const top=Math.max(0,document.querySelector(".topbar")
        ?.getBoundingClientRect().bottom||0)+4;
      const visible=[...historyHost.querySelectorAll(".war-history-item")].find(el=>{
        const rect=el.getBoundingClientRect();
        return rect.bottom>top&&rect.top<window.innerHeight-24;
      });
      if(visible)earlyHistoryAnchor={
        warKey:visible.dataset.warKey,top:visible.getBoundingClientRect().top
      };
    }
    const freshness=$("statsCollectorHealth");
    if(freshness){
      const presentation=collectorHealthDisplay(collectorHealth,enabled);
      freshness.textContent=presentation.text;
      freshness.dataset.health=presentation.state;
    }
    const canImport=enabled&&(ctx.role==="owner"||ctx.role==="editor");
    const ctl=$("statsImportButton");if(ctl)ctl.hidden=!canImport;
    const entry=$("statsImportEntry");if(entry)entry.hidden=!canImport;
    const copy=$("statsNoCloud");if(copy)copy.hidden=enabled;
    if(!enabled){
      clearWorkspace();
      $("statsSummary").innerHTML="";
      if($("statsMissedCoverage"))$("statsMissedCoverage").textContent="";
       if($("statsSeasonDetails"))$("statsSeasonDetails").textContent="";
       if($("statsSeasonDisclosure")){
         $("statsSeasonDisclosure").open=false;$("statsSeasonDisclosure").hidden=true;
       }
      if($("statsFormIntro"))$("statsFormIntro").textContent="";
      if($("statsFormRows"))$("statsFormRows").replaceChildren();
      lastComparableRowsMarkup=null;
      $("statsRows").innerHTML="";
      $("statsWarHistory").innerHTML="";
      if($("statsMatchupComparison"))$("statsMatchupComparison").replaceChildren();
      if($("statsDuelResults"))$("statsDuelResults").replaceChildren();
      if($("statsTrendChart"))$("statsTrendChart").replaceChildren();
      if($("statsTrendTable"))$("statsTrendTable").replaceChildren();
      $("statsWarHistory").removeAttribute("data-history-signature");
      $("statsWarHistory").removeAttribute("data-history-clan");
      cachedSummary=null;lastMetricSignature="";lastRowsMarkup=null;lastRowsHost=null;
      lastRowsVersion=-1;lastRowsClan=null;
      return;
    }
    if(scope===ctx.clanId)workspace?.render(section,{wars,attacks,missedEvents});
    const metricSignature=[ctx.clanId,version,type,last,cwlSeasons,playerDays,sameHigher,showFormer,(ctx.memberTags||[]).join(",")].join("|");
    const metricsChanged=metricSignature!==lastMetricSignature||!cachedSummary;
    if(metricsChanged){
      cachedSummary=computeWarStats(wars,attacks,{type,last,cwlSeasons,days:playerDays,sameHigher,showFormer,memberTags:ctx.memberTags||[],missedEvents});
      lastMetricSignature=metricSignature;
    }
    // The overview and member badges are never restricted by the free
    // player-statistics query. No hidden filter can change their results.
    const overviewKey=JSON.stringify([ctx.clanId,version,ctx.memberTags]);
    const overviewSummary=overviewMemo?.wars===wars&&overviewMemo.key===overviewKey?overviewMemo.value:computeWarStats(wars,attacks,{
      type:"all",last:"all",cwlSeasons:"all",sameHigher:false,showFormer:true,
      memberTags:ctx.memberTags||[],missedEvents
    });
    overviewMemo={wars,key:overviewKey,value:overviewSummary};
    cachedPlayerStats=new Map(overviewSummary.rows.map(p=>[cleanTag(p.tag),p]));
    const summary=section==="overview"?overviewSummary:cachedSummary;
    const provenanceNote=$("statsReconciliationNote");
    if(provenanceNote){
      const n=sourceReconciliation.deduplicatedWars,conflicts=sourceReconciliation.conflicts.length;
      const legacy=sourceReconciliation.legacyReclassified||0;
      const incomplete=sourceReconciliation.legacyIncomplete||0;
      provenanceNote.hidden=!n&&!conflicts&&!legacy;
      provenanceNote.textContent=[
        n?n+" API-/ClashPerk-Kriege sicher zusammengeführt, "+
          sourceReconciliation.deduplicatedAttacks+" Angriffe nur einmal gezählt.":"",
        legacy?legacy+" ältere importierte Kriege zeitlich abgeschlossen; "+
          (incomplete?incomplete+" davon mit offenen Angriffsnachweisen.":"alle Angriffe belegt."):"",
        conflicts?conflicts+" ähnliche Kriege ohne eindeutige Zuordnung.":""
      ].filter(Boolean).join(" ");
    }
    syncPeriodChoices();
    const scopeInfo=scopeMemo?.wars===wars&&scopeMemo.key===metricSignature?scopeMemo.value:
      describeWarSelection(wars,{type,last,cwlSeasons,days:playerDays});
    scopeMemo={wars,key:metricSignature,value:scopeInfo};
    const selected=scopeInfo.selected;
    if($("statsPlayerScope"))$("statsPlayerScope").textContent=scopeInfo.selectedWars?
      "Diese Tabelle berücksichtigt ausschließlich "+scopeInfo.selectedWars+
      (scopeInfo.selectedWars===1?
        " ausgewählten abgeschlossenen Krieg bzw. CWL-Tag (":
        " ausgewählte abgeschlossene Kriege bzw. CWL-Tage (")+
      formatDate(scopeInfo.first)+" – "+formatDate(scopeInfo.recent)+"). "+
      (playerDays==="all"?"Kein zusätzlicher Tagesfilter.":"Zeitraum: letzte "+playerDays+" Tage."):
      "Für diese Auswahl sind noch keine abgeschlossenen Kriege bzw. CWL-Tage gespeichert. "+
      "Fehlende Angriffe sind keine 0-%-Quote.";
    if($("statsScopeExplainer"))$("statsScopeExplainer").textContent=
      scopeInfo.selectedWars?
        scopeInfo.selectedWars+" abgeschlossene "+
        (scopeInfo.selectedWars===1?"Kriegstag":"Kriegstage")+
        " ausgewählt · "+formatDate(scopeInfo.first)+" – "+
        formatDate(scopeInfo.recent):
        "Für diese Auswahl gibt es keine abgeschlossenen Kriege.";
    if(section==="compare"){renderMatchups();renderDuel();}
    if(section==="history"){renderTimeline();renderWarHistory(earlyHistoryAnchor);}
    if(section==="form")renderComparableForm();
    const displayMissed=(known,complete)=>complete?String(known):(known>0?"mind. "+known:"k. A.");
    const label=displayMissed(summary.missesKnown,summary.complete);
    // Give each war type its own denominator: 30/30 CWs can be exact even
    // when only 1/22 CWL days has a fully evidenced roster.
    const coverageDescriptions=[["normal","CW"],["cwl","CWL"]]
      .filter(([type])=>summary.missedCoverage[type].wars>0)
      .map(([type,name])=>{
        const c=summary.missedCoverage[type];
        return name+": "+displayMissed(c.missedKnown,c.complete)+
          " verpasst · "+c.coveredWars+"/"+c.wars+" "+
          (c.wars===1?"Krieg":"Kriege")+" mit vollständiger Bilanz";
      });
    const missedCoverageHost=$("statsMissedCoverage");
    if(missedCoverageHost)missedCoverageHost.textContent=summary.wars?
      "Verpasste Angriffe aus gespeicherten Kriegen: "+coverageDescriptions.join(" · "):
      "Noch keine abgeschlossenen Kriege gespeichert.";
    $("statsSummary").innerHTML=[
      ["3★-Quote",pct(summary.hitRate)],
      ["Ø Sterne / Angriff",summary.averageStars===null?"–":summary.averageStars.toLocaleString("de-AT",{minimumFractionDigits:2,maximumFractionDigits:2})+" ★"],
      ["Angriffe",String(summary.attacks)],
      ["Verpasste Angriffe",label]
    ].map(([title,value])=>"<div class='stats-kpi'><span>"+esc(title)+"</span><strong>"+esc(value)+"</strong></div>").join("");
    const count=$("statsDataCount");
    const seasonDetails=$("statsSeasonDetails");
     const seasonDisclosure=$("statsSeasonDisclosure");
     if(seasonDisclosure){
       seasonDisclosure.hidden=!summary.wars;
       if(!summary.wars)seasonDisclosure.open=false;
     }
    const displayType=section==="overview"?"all":type;
    if(displayType==="cwl"){
      if(count)count.textContent=summary.wars?
        summary.wars+" von "+summary.totalCwlDays+
        " abgeschlossenen CWL-Kriegstagen · "+summary.cwlSeasonBreakdown.length+
        " von "+summary.totalCwlSeasons+" CWL-Durchgängen · "+attackCount(summary.attacks):
        "Noch keine abgeschlossenen CWL-Kriegstage gespeichert";
      if(seasonDetails)seasonDetails.textContent=summary.cwlSeasonBreakdown.map(({from,to,days,inferred})=>{
        const fmt=value=>new Date(value+"T12:00:00Z").toLocaleDateString("de-AT",
          {day:"2-digit",month:"2-digit",year:"numeric",timeZone:"UTC"});
        return fmt(from)+(from!==to?" – "+fmt(to):"")+
          ": "+days+" erfasste Kriegstage"+(inferred?" (zeitlich zugeordnet)":"");
      }).join(" · ");
    }else{
      const leagueDays=summary.cwlSeasonBreakdown.reduce((n,s)=>n+s.days,0);
      const normalDays=summary.wars-leagueDays;
      if(displayType==="all"){
        const normalText=normalDays===1?"1 normaler CW":normalDays+" normale CWs";
        const leagueText=leagueDays===1?"1 CWL-Kriegstag":leagueDays+" CWL-Kriegstage";
        const seasonCount=summary.cwlSeasonBreakdown.length;
        if(count)count.textContent=summary.wars?
          normalText+" + "+leagueText+" aus "+seasonCount+
          (seasonCount===1?" Durchgang":" Durchgängen")+
          " · "+attackCount(summary.attacks):
          "Noch keine abgeschlossenen Kriege gespeichert";
        if(seasonDetails)seasonDetails.textContent=summary.wars?
          "Ausgewertet werden "+normalText+" und "+seasonCount+
          (seasonCount===1?" CWL-Durchgang":" CWL-Durchgänge")+
          " aus insgesamt "+summary.totalCwlSeasons+" gespeicherten CWL-Durchgängen. "+
          "Historische CWL-Durchgänge ohne Gruppenkennung werden nach Datumsabstand getrennt, bei Lücken nur vorläufig.":"";
      }else{
        if(count)count.textContent=scopeInfo.selectedNormal?
          (last==="all"?
            (scopeInfo.selectedNormal===1?"1 abgeschlossener normaler CW":
              "Alle "+scopeInfo.selectedNormal+" abgeschlossenen normalen CWs"):
            scopeInfo.selectedNormal+" von "+scopeInfo.allNormal+" abgeschlossenen normalen CWs")+
          " · "+attackCount(summary.attacks):
          "Noch keine abgeschlossenen normalen CWs gespeichert";
        if(seasonDetails)seasonDetails.textContent=last==="all"?
          "Alle verfügbaren abgeschlossenen normalen Clankriege werden ausgewertet.":
          last===1?"Der letzte abgeschlossene normale Clankrieg wird ausgewertet.":
          "Bis zu "+last+" zuletzt abgeschlossene normale Clankriege werden ausgewertet.";
      }
    }
    const note=$("statsMissingNote");
    if(note){
      note.textContent=summary.complete?"":(
        "Verpasste Angriffe: „mind.“ heißt mindestens belegt; „k. A.“ heißt unbekannt, auch 0 ist nicht bestätigt. "+
         "Eine Aufstellung allein belegt keine verpassten Angriffe. "+
         "Die Sortierung „Verpasst“ nutzt nur belegte Ausfälle."
      );
      note.hidden=summary.complete;
    }
    const guide=$("statsCoverageGuide");
    if(guide){
      const cwl=summary.missedCoverage.cwl;
      guide.hidden=!(cwl.wars>0&&!cwl.complete);
      if(guide.hidden)guide.open=false;
    }
    // Member forms use only the same authorized clan evidence, independently
    // of filter state. Refresh once per data epoch, not per input change.
    if(scope===ctx.clanId&&lastMemberFormVersion!==version){
      const model=computeMemberFormSummary(wars,attacks,{
        memberTags:ctx.memberTags||[],memberProfiles:ctx.memberProfiles||[],missedEvents
      });
      cachedMemberForms=new Map(model.players.map(p=>[p.tag,{
        ...p,latestCwl:model.latestCwl,cwCount:model.cwCount
      }]));
      const basis=memberFormHistory||{wars,attacks,missedEvents,partial:false};
      const v2=computeMemberFormV2(basis.wars,basis.attacks,{memberTags:ctx.memberTags||[],memberProfiles:ctx.memberProfiles||[],missedEvents:basis.missedEvents,cwlSnapshot:ctx.cwlSnapshot||null,cwlScope:basis.cwlScope??null});
      cachedMemberFormsV2=new Map(v2.players.map(p=>[p.tag,{...p,historyPartial:basis.partial===true}]));
      lastMemberFormVersion=version;
    }
    // Membership performance badges depend on loaded attack data, not search/sort/filter state.
    if(scope===ctx.clanId&&lastMembersNotifiedVersion!==version){
      lastMembersNotifiedVersion=version;
      window.CWLCloudStats?.onUpdate?.();
    }
    if(section!=="players")return;
    const term=search.trim().toLocaleLowerCase("de");
    const visible=withCurrentRosterNames(summary.rows,ctx)
      .filter(p=>!term||p.name.toLocaleLowerCase("de").includes(term)||p.tag.toLowerCase().includes(term))
      .sort((a,b)=>{
        const metric=p=>order==="missed"?p.missedKnown:p[order];
        const rawA=metric(a),rawB=metric(b);
        const av=rawA??-1,bv=rawB??-1;
        const diff=typeof av==="string"?av.localeCompare(bv,"de"):av-bv;
        // Only numeric metrics run highest first; the explicit name option is A–Z.
        return (order==="name"?diff:-diff)||b.attacks-a.attacks||a.name.localeCompare(b.name,"de");
      });
    const nextRowsMarkup=visible.length?visible.map((p,index)=>{
      // Raw hit rates are evidence, not green/red player grades.
      const missedColor=p.missedKnown>0?" warn":"";
      const reportedMiss=p.missedComplete?String(p.missedKnown):
        p.missedKnown?"mind. "+p.missedKnown:"k. A.";
      const detailsOpen=openStatsPlayers.has(p.tag)?" open":"";
      const oneWar=type==="normal"&&last===1?
        selectStatWars(wars,{type:"normal",last:1,days:playerDays})[0]:null;
      const recent=oneWar?attacks.filter(a=>a.war_key===oneWar.war_key&&cleanTag(a.attacker_tag)===cleanTag(p.tag))
        .sort((a,b)=>a.attack_order-b.attack_order):[];
      const memberProfile=(ctx.memberProfiles||[]).find(m=>
        cleanTag(m?.playerTag)===cleanTag(p.tag));
      const active=new Set((ctx.memberTags||[]).map(cleanTag)).has(cleanTag(p.tag));
      const rosterTh=active&&Number.isInteger(memberProfile?.townHall)&&
        memberProfile.townHall>=3&&memberProfile.townHall<=20?
        memberProfile.townHall:null;
      const shownTh=rosterTh??p.th;
      const thSource=rosterTh!==null?
        "RH aus dem gespeicherten aktuellen Clanprofil; nicht live geprüft":
        "Historisches RH aus dem jüngsten Angriff dieser Auswahl";
      const starChips=oneWar?"<small class='stats-attack-chips' aria-label='Einzelangriffe'>"+
        (recent.length?recent.map(a=>"<span title='"+esc((a.defender_name||"Gegner")+" · "+a.destruction+"% Zerstörung")+
          "'>"+("★".repeat(a.stars)+"☆".repeat(3-a.stars))+"<sup>"+a.attack_order+"</sup></span>").join(""):
          "<span>Kein Angriff</span>")+"</small>":"";
      return "<div class='stats-player-row'>"+
        "<div class='stats-player' title='"+esc(p.tag)+"'><span class='stats-row-number' aria-label='Listenposition "+(index+1)+"'>"+(index+1)+".</span><span class='stats-th' title='"+esc(thSource)+"'>"+
          (shownTh&&Number.isInteger(shownTh)&&shownTh>=1&&shownTh<=20?
           "<img class='stats-th-icon' src='https://assets.clashk.ing/buildings/home-village/town_hall/level_"+shownTh+".webp' width='28' height='28' loading='lazy' decoding='async' alt='' onerror='this.remove()'>":"")+
          "<small>"+(shownTh?"RH"+shownTh:"RH?")+"</small></span><div class='stats-name'>"+
          "<button type='button' class='sxLink' data-stat-profile='"+esc(p.tag)+"'><b>"+esc(p.name)+"</b></button>"+(p.former?"<small>Ehemals</small>":"")+"</div></div>"+
        "<div class='stats-hit-cell'><small class='stats-mobile-label'>3★-Quote</small><strong class='stats-rate'>"+pct(p.hitRate)+"</strong>"+
        "<small class='stats-rate-avg' title='Durchschnittliche Sterne pro Angriff'>"+
        (p.averageStars===null?"Ø –":"Ø "+p.averageStars.toLocaleString("de-AT",{minimumFractionDigits:2,maximumFractionDigits:2})+" ★")+
        "</small></div>"+
        "<span class='stats-number'><small class='stats-mobile-label'>Angriffe</small>"+p.attacks+starChips+"</span>"+
        "<span class='stats-number stats-missed-cell"+missedColor+"' title='"+esc(
          "Verpasst · CW: "+displayMissed(p.missedKnownByType.normal,p.missedCompleteByType.normal)+
          " · CWL: "+displayMissed(p.missedKnownByType.cwl,p.missedCompleteByType.cwl)
        )+"' aria-label='"+esc(
          "Verpasste Angriffe. Normale CWs: "+
          (summary.missedCoverage.normal.wars?displayMissed(p.missedKnownByType.normal,p.missedCompleteByType.normal):"nicht ausgewählt")+
          ", CWL: "+
          (summary.missedCoverage.cwl.wars?displayMissed(p.missedKnownByType.cwl,p.missedCompleteByType.cwl):"nicht ausgewählt")
        )+"'><small class='stats-mobile-label'>Verpasst</small><strong>"+displayMissed(p.missedKnown,p.missedComplete)+"</strong>"+
        (type==="all"&&summary.missedCoverage.normal.wars?
          "<small>CW "+displayMissed(p.missedKnownByType.normal,p.missedCompleteByType.normal)+"</small>":"")+
        (type==="all"&&summary.missedCoverage.cwl.wars?
          "<small>CWL "+displayMissed(p.missedKnownByType.cwl,p.missedCompleteByType.cwl)+"</small>":"")+
        "</span>"+
        "<details class='stats-player-details' data-player-tag='"+esc(p.tag)+"'"+detailsOpen+">"+
        "<summary>Details dieser Auswahl · "+attackCount(p.attacks)+"</summary>"+
        "<div>"+p.threes+" von "+attackCount(p.attacks)+" mit 3★ · verpasst: "+reportedMiss+
        "</div><small>Diese Werte beziehen sich auf alle gewählten Kriege. "+
        "Bei CWL ohne bestätigten vollständigen Missed-Log bleiben weitere Ausfälle unbekannt – auch bei vorhandener Tagesaufstellung. "+
        "Die unabhängige aktuelle Form findest du im eigenen Reiter „Spielerform“.</small></details></div>";
    }).join(""):"<div class='stats-empty'>Keine passenden Spieler in dieser Auswahl.</div>";
    // Background data refresh may insert or reorder rows above the player's
    // current viewport. Keep the same visible player and the focused details
    // summary; intentional search/sort changes still reposition naturally.
    const rowsHost=$("statsRows");
    if(lastRowsHost!==rowsHost||lastRowsMarkup!==nextRowsMarkup){
      const active=rowsHost.contains(document.activeElement)?document.activeElement:null;
      const focusedTag=active?.matches?.(".stats-player-details > summary")?
        cleanTag(active.parentElement.dataset.playerTag):null;
      const backgroundUpdate=lastRowsVersion>=0&&lastRowsVersion!==version&&
        lastRowsClan===ctx.clanId&&view.classList.contains("active");
      let anchor=null;
      if(backgroundUpdate){
        const topbar=document.querySelector(".topbar");
        const top=Math.max(0,topbar?.getBoundingClientRect().bottom||0)+4;
        const row=[...rowsHost.querySelectorAll(".stats-player-row")].find(element=>{
          const rect=element.getBoundingClientRect();
          return rect.bottom>top&&rect.top<window.innerHeight-24;
        });
        const key=row?.querySelector(".stats-player-details")?.dataset.playerTag;
        if(key)anchor={tag:cleanTag(key),top:row.getBoundingClientRect().top};
      }
      rowsHost.innerHTML=nextRowsMarkup;
      const byTag=tag=>[...rowsHost.querySelectorAll(".stats-player-details")]
        .find(element=>cleanTag(element.dataset.playerTag)===tag);
      if(focusedTag)byTag(focusedTag)?.querySelector("summary")?.focus({preventScroll:true});
      if(anchor){
        const next=byTag(anchor.tag)?.closest(".stats-player-row");
        if(next)window.scrollBy(0,next.getBoundingClientRect().top-anchor.top);
      }
      lastRowsHost=rowsHost;
      lastRowsMarkup=nextRowsMarkup;
    }
    lastRowsVersion=version;lastRowsClan=ctx.clanId;
  }
  // CWL histories can contain thousands of attacks. Only summaries are mounted
  // initially; expanding a war creates its attack rows on demand.
  function renderHistoryAttacks(disclosure){
    const target=disclosure?.querySelector(".war-history-detail");
    if(!target||target.dataset.rendered==="1")return;
    const rows=(historyAttacksByWar.get(disclosure.dataset.warKey)||[]).slice().sort((a,b)=>
      String(a.attacker_name||"").localeCompare(String(b.attacker_name||""),"de")||a.attack_order-b.attack_order);
    target.innerHTML=rows.length?rows.map(a=>"<div class='war-history-attack'><span>"+
      "<button type='button' class='sxLink' data-stat-profile='"+esc(a.attacker_tag)+"'>"+esc(a.attacker_name)+"</button> <small>RH"+esc(a.attacker_th??"?")+"</small></span><span>"+
      "<strong class='war-history-stars'>"+("★".repeat(a.stars)+"☆".repeat(3-a.stars))+"</strong> "+
      esc(a.destruction)+"% <small>gegen "+esc(a.defender_name||"Gegner")+" · RH"+
      esc(a.defender_th??"?")+"</small></span></div>").join(""):
      "<p class='stats-note'>Für diesen Krieg liegen noch keine Einzelangriffe vor.</p>";
    target.dataset.rendered="1";
  }
  function renderWarHistory(earlyScrollAnchor=null){
    const host=$("statsWarHistory");if(!host)return;
    const ctx=context();
    const historySignature=[ctx.clanId,version,trendType,trendDays].join("|");
    if(host.dataset.historySignature===historySignature)return;
    const sameClan=host.dataset.historyClan===String(ctx.clanId||"");
    const backgroundUpdate=sameClan&&host.hasAttribute("data-history-version")&&
      Number(host.dataset.historyVersion)!==version&&section==="history"&&
      $("view-stats")?.classList.contains("active");
    const headerBottom=Math.max(0,document.querySelector(".topbar")
      ?.getBoundingClientRect().bottom||0)+4;
    const firstVisible=backgroundUpdate?
      [...host.querySelectorAll(".war-history-item")].find(el=>{
        const rect=el.getBoundingClientRect();
        return rect.bottom>headerBottom&&rect.top<window.innerHeight-24;
      }):null;
    const scrollAnchor=earlyScrollAnchor||(firstVisible?
      {warKey:firstVisible.dataset.warKey,top:firstVisible.getBoundingClientRect().top}:null);
    const openWars=new Set(sameClan?[...host.querySelectorAll(".war-history-item[open]")].map(el=>el.dataset.warKey):[]);
    const focusedWar=sameClan&&host.contains(document.activeElement)&&
      document.activeElement?.matches?.(".war-history-item>summary")?
      document.activeElement.parentElement.dataset.warKey:null;
    const chosen=selectWarDateScope(wars,{type:trendType,days:trendDays});
    const relevant=chosen.slice().sort((a,b)=>Date.parse(b.started_at)-Date.parse(a.started_at));
    // One index pass, instead of scanning all attacks separately for every war.
    const index=new Map();
    for(const attack of attacks){
      if(!index.has(attack.war_key))index.set(attack.war_key,[]);
      index.get(attack.war_key).push(attack);
    }
    historyAttacksByWar=index;
    host.dataset.historySignature=historySignature;
    host.dataset.historyClan=String(ctx.clanId||"");
    host.dataset.historyVersion=String(version);
    if(!relevant.length){host.innerHTML="<p class='stats-note'>"+(wars.length?
      "Keine abgeschlossenen Kriege für diese Auswahl. Zeitraum oder Kriegsart ändern.":
      "Noch keine abgeschlossenen Kriege gespeichert.")+"</p>";return;}
    host.innerHTML=relevant.map(w=>{
      const entries=index.get(w.war_key)||[];
      const when=new Date(w.started_at).toLocaleDateString("de-AT",{day:"2-digit",month:"2-digit",year:"numeric"});
      const stars=entries.reduce((n,a)=>n+(Number(a.stars)||0),0);
      const kind=w.war_type==="cwl"?"CWL":"CW";
      const team=Number(w.team_size);
      const size=Number.isInteger(team)&&team>=1&&team<=50?team+" vs. "+team:"Größe unbekannt";
      const uncertainty=w.source==="import"&&!w.finalized?
        " · Import (Vollständigkeit nicht bestätigt)":"";
      return "<details class='war-history-item' data-war-key='"+esc(w.war_key)+"'"+
        (openWars.has(w.war_key)?" open":"")+"><summary><span><strong>"+
        esc(kind+" · "+when+" · "+size)+"</strong><small>gegen "+
        esc(w.opponent_name||"unbekannt")+uncertainty+(w.finalized&&!w.missed_log_complete?" ⓘ":"")+"</small></span><span>"+
        entries.length+(entries.length===1?" erfasster Angriff":" erfasste Angriffe")+" · "+(entries.length?stars+" erfasste Sterne":"Sterne noch nicht bekannt")+"</span></summary>"+
        (w.finalized&&!w.missed_log_complete?"<p>Die Angriffsbilanz ist offen. Erfasste Angriffe zählen, fehlende Einträge gelten nicht automatisch als verpasst.</p>":"")+
        "<div class='war-history-detail'></div></details>";
    }).join("");
    for(const disclosure of host.querySelectorAll(".war-history-item[open]"))renderHistoryAttacks(disclosure);
    if(focusedWar){
      const restored=[...host.querySelectorAll(".war-history-item")].find(el=>el.dataset.warKey===focusedWar);
      restored?.querySelector("summary")?.focus({preventScroll:true});
    }
    if(scrollAnchor){
      const restored=[...host.querySelectorAll(".war-history-item")]
        .find(el=>el.dataset.warKey===scrollAnchor.warKey);
      if(restored)window.scrollBy(0,restored.getBoundingClientRect().top-scrollAnchor.top);
    }
  }
  function reset(){
    clearWorkspace();rankedView?.reset();
    memberFormHistory=null;strategicSnapshot=null;
    scope=null;wars=[];attacks=[];missedEvents=[];collectorHealth=null;
      sourceReconciliation={deduplicatedWars:0,deduplicatedAttacks:0,conflicts:[]};cachedPlayerStats.clear();cachedRecentStats.clear();
    comparableProfiles.clear();comparableSummary=null;lastComparableRowsMarkup=null;
    cachedMemberForms.clear();cachedMemberFormsV2.clear();lastMemberFormVersion=-1;
    lastFormRowsVersion=-1;lastFormRowsClan=null;
    viewComparableProfiles.clear();viewComparableSummary=null;openStatsPlayers.clear();
    duelLeft="";duelRight="";duelSameTH=true;trendMetric="hitRate";trendGranularity="week";
    formWindow=90;formKind="all";formSearch="";formSort="evidence";
    // Clan switch: no stale dropdown label for a reset view-model.
    if($("statsFormSort"))$("statsFormSort").value=formSort;
    if($("statsFormSearch"))$("statsFormSearch").value="";
    compareType="all";compareDays="all";trendType="all";trendDays="all";
    cachedSummary=null;lastMetricSignature="";lastRowsMarkup=null;lastRowsHost=null;
    lastRowsVersion=-1;lastRowsClan=null;historyAttacksByWar.clear();lastMembersNotifiedVersion=-1;
    // The history is now lazy-loaded per view. On clan switch it MUST
    // discard old mounted content immediately, even while the history tab
    // is hidden, to prevent stale private data from another tenant.
    for(const id of ["statsWarHistory","statsRows","statsFormRows",
      "statsMatchupComparison","statsDuelResults","statsTrendChart","statsTrendTable"]){
      $(id)?.replaceChildren();
    }
    const historyHost=$("statsWarHistory");
    historyHost?.removeAttribute("data-history-signature");
    historyHost?.removeAttribute("data-history-clan");
    historyHost?.removeAttribute("data-history-version");
    lastMatchupVersion=-1;lastMatchupClan=null;
    lastDuelVersion=-1;lastDuelClan=null;lastTrendVersion=-1;lastTrendClan=null;
    version++;lastCapture.clear();loading=false;importing=false;
    notice("");render();
  }
  async function load(force=false){
    const ctx=context();if(!ctx.active||!ctx.clanId)return;
    const id=ctx.clanId;
    // A request from the OLD clan must never block a refresh of the newly
    // selected clan. Superseding the old epoch also prevents late responses
    // and render() callbacks from presenting cross-clan statistics.
    if(loading&&loadingClan===id&&!force)return;
    const epoch=++version;
    strategicSnapshot=null;
    loading=true;loadingClan=id;
    if(scope!==id){
      // An initial load has nothing to clear. Rendering an EMPTY initial
      // table too early would prime the row caches and suppress the first
      // real table render (seen in unrelated stats browser regressions).
      const hadOtherClan=scope!==null;clearWorkspace();rankedView?.reset();
      for(const k of ["overview","players","form"]){
        const host=$("sx-"+k);if(host)host.textContent="Statistik wird geladen …";
      }
      memberFormHistory=null;
      scope=null;wars=[];attacks=[];missedEvents=[];collectorHealth=null;
      cachedMemberFormsV2.clear();lastMemberFormVersion=-1;
      cachedRecentStats=new Map();comparableProfiles=new Map();
      comparableSummary=null;cachedSummary=null;lastMetricSignature="";
      if(hadOtherClan){
        // Clear Clan A's visible data before Clan B finishes its fetch.
        render();
      }
      // When the new data comes back, empty-state caches must never be
      // mistaken for the new clan's fully populated rows.
      cachedPlayerStats=new Map();lastRowsMarkup=null;lastRowsVersion=-1;
      lastRowsClan=null;lastRowsHost=null;lastMembersNotifiedVersion=-1;
      lastComparableRowsMarkup=null;lastFormRowsVersion=-1;lastFormRowsClan=null;
      lastMatchupVersion=-1;lastMatchupClan=null;
      lastDuelVersion=-1;lastDuelClan=null;
      lastTrendVersion=-1;lastTrendClan=null;
      historyAttacksByWar=new Map();openStatsPlayers.clear();
    }
    const progress=message=>{if(epoch===version&&context().clanId===id)notice(message,"loading")};
    progress("Kriegshistorie wird geladen …");
    try{
      // Keep all available completed wars. A pair of ClashPerk limit-100
      // exports already fills 200 rows before the scheduled collector adds
      // any new war. Never silently call a partial sample "all history".
      // Three independent RLS-scoped streams, each with serial pagination.
      // Bound concurrency to three data queries (+ one small health lookup).
      // Do not publish partial results when one stream fails or scope changes.
      let cancelled=false;
      async function readWars(){
        const ww=[];
        for(let offset=0;offset<10000;offset+=500){
          const {data:part,error:e1}=await sb.from("cwl_stat_wars").select("clan_id,war_key,war_type,started_at,team_size,opponent_tag,opponent_name,source,roster_tags,finalized,updated_at,missed_log_complete,source_clash_tag")
            .eq("clan_id",id).order("started_at",{ascending:false})
            .range(offset,offset+499);
          if(e1)throw e1;
          if(cancelled||epoch!==version||context().clanId!==id)return null;
          ww.push(...(part||[]));
          progress(ww.length.toLocaleString("de-AT")+" Kriege geladen · Kriegshistorie");
          if(!part||part.length<500)break;
          if(offset+500>=10000)throw Error("Statistik umfasst mehr als 10.000 Kriege; Datenabruf bitte erweitern.");
        }
        return ww;
      }
      async function readAttacks(){
        const collected=[];
        for(let offset=0;offset<60000;offset+=800){
          const {data:aa,error:e2}=await sb.from("cwl_stat_attacks").select("*")
            .eq("clan_id",id).order("war_key").order("attacker_tag").order("attack_order")
            .range(offset,offset+799);
          if(e2)throw e2;
          if(cancelled||epoch!==version||context().clanId!==id)return null;
          collected.push(...(aa||[]));
          progress(collected.length.toLocaleString("de-AT")+" Angriffe geladen · Angriffshistorie");
          if(!aa||aa.length<800)break;
          if(offset+800>=60000)throw Error("Zu viele Angriffsdatensätze; vollständiger Abruf erforderlich.");
        }
        return collected;
      }
      async function readMisses(){
        const missedRows=[];
        for(let offset=0;offset<20000;offset+=800){
          const {data:mm,error:e3}=await sb.from("cwl_stat_missed").select("*")
            .eq("clan_id",id).order("war_key").order("player_tag").range(offset,offset+799);
          if(e3)throw e3;
          if(cancelled||epoch!==version||context().clanId!==id)return null;
          missedRows.push(...(mm||[]));
          progress(missedRows.length.toLocaleString("de-AT")+" Nachweise geladen · verpasste Angriffe");
          if(!mm||mm.length<800)break;
          if(offset+800>=20000)throw Error("Zu viele Missed-Datensätze; vollständiger Abruf erforderlich.");
        }
        return missedRows;
      }
      async function readHealth(){
        let latestHealth=null;
        try{
          const {data:healthRows,error:healthError}=await sb.from("cwl_stat_collector_status")
            .select("last_checked_at,last_success_at,last_error,observed_wars,observed_attacks")
            .eq("clan_id",id).limit(1);
          if(!healthError)latestHealth=healthRows?.[0]||null;
        }catch{/* The stats panel stays usable during an older DB migration. */}
        if(cancelled||epoch!==version||context().clanId!==id)return null;
        return latestHealth;
      }

      let ww,collected,missedRows,latestHealth;
      try{[ww,collected,missedRows,latestHealth]=await Promise.all([readWars(),readAttacks(),readMisses(),readHealth()]);}
      catch(error){cancelled=true;throw error}
      if(epoch!==version||context().clanId!==id||!ww||!collected||!missedRows)return;
      // Collapse only verified duplicate API + ClashPerk wars within this clan.
      // Original source rows remain in the database for traceability.
      const reconciled=reconcileClashPerkApiHistory(ww,collected,missedRows,{preferApiOnMissedConflict:true});
      progress("Kriegshistorie und verknüpfte Clan-Daten abgleichen …");
      let linked={sources:[],partial:false};
      if(ctx.clanTag)try{linked=await loadMemberFormClans(sb,ctx)}catch{linked.partial=true}
      if(epoch!==version||context().clanId!==id)return;
      const local={clanTag:ctx.clanTag,clanName:ctx.clanName||ctx.clanTag,...reconciled};
      const merged=ctx.clanTag?mergeMemberFormClans(local,linked.sources):reconciled;
      // Resolve the reference from the selected clan, then include only
      // linked clans' separately documented wars from exactly that season.
      // Archive-read failure is unknown CWL evidence, not permission to
      // revive an older individual league.
      let cwlScope=null,archivePartial=false;
      if(ctx.clanTag){
        const {selectStrategicCwlScope,mergeStrategicCwlScopes}=await import("./cwl-strategic-history-adapter.mjs");
        const asOf=Date.now(),month=new Date(asOf).toISOString().slice(0,7),live=ctx.cwlSnapshot;
        const activeSeason=live?.season===month&&live?.clanTag===ctx.clanTag?month:null;
        const readGroups=async(clanId,clanTag)=>{
          const {data,error}=await sb.from("cwl_group_archives").select("clan_id,season,clan_tag,group_json,updated_at")
            .eq("clan_id",clanId).eq("clan_tag",clanTag).order("season",{ascending:false}).limit(500);
          if(error||!Array.isArray(data)||data.length>=500||data.some(g=>g.clan_id!==clanId||g.clan_tag!==clanTag))throw Error("form_archive_scope");
          return data;
        };
        let groups=[];
        try{groups=await readGroups(id,ctx.clanTag)}catch{archivePartial=true}
        const running=activeSeason||(groups.some(g=>g.season===month)?month:null);
        const primary=selectStrategicCwlScope({groups,clanId:id,clanTag:ctx.clanTag,asOf,activeSeason:running,liveRounds:activeSeason?live.rounds||[]:[]});
        const supplements=[];
        for(const src of linked.sources){
          try{
            const gs=await readGroups(src.clanId,src.clanTag);
            const base={clanId:src.clanId,clanTag:src.clanTag,asOf};
            if(primary.completedSeason)supplements.push(selectStrategicCwlScope({...base,groups:gs.filter(g=>g.season===primary.completedSeason)}));
            if(primary.activeSeason)supplements.push(selectStrategicCwlScope({...base,groups:gs.filter(g=>g.season===primary.activeSeason),activeSeason:primary.activeSeason}));
          }catch{archivePartial=true}
        }
        cwlScope=mergeStrategicCwlScopes(primary,supplements);
      }
      if(epoch!==version||context().clanId!==id)return;
      memberFormHistory={...merged,cwlScope,partial:!!(merged.partial||linked.partial||archivePartial)};
      strategicSnapshot={clanId:id,clanTag:ctx.clanTag,role:ctx.role,version:epoch,at:Date.now(),sourceIds:[id,...linked.sources.map(s=>s.clanId)]};
      sourceReconciliation=reconciled;
      scope=id;wars=reconciled.wars;attacks=reconciled.attacks;
      missedEvents=reconciled.missedEvents;collectorHealth=latestHealth;
      cachedRecentStats=computeRecentAttackStats(wars,attacks,7);
      const comparable=computeComparableForm(wars,attacks);
      comparableProfiles=comparable.profiles;comparableSummary=comparable.summary;
      notice(statsLoadNotice(wars)+(sourceReconciliation.deduplicatedWars?
        " · "+sourceReconciliation.deduplicatedWars+
        " doppelte API-/ClashPerk-Kriege nur einmal ausgewertet.":"")+
        (sourceReconciliation.conflicts.length?
        " · "+sourceReconciliation.conflicts.length+
        " ähnliche Kriege konnten nicht sicher abgeglichen werden.":""));
    }catch(e){
      if(epoch===version){
        if(!scope)for(const k of ["overview","players","form"]){
          const host=$("sx-"+k);if(host)host.textContent="Keine Statistik verfügbar. Bitte erneut aktualisieren.";
        }
        notice("Fehler beim Laden der Statistik: "+String(e.message||e),"error");
      }
    }finally{if(epoch===version){loading=false;loadingClan=null;render()}}
  }
  async function importFile(file){
    const ctx=context();
    if(!ctx.active||!ctx.clanId||!["owner","editor"].includes(ctx.role))throw Error("Nur Besitzer/Vize können importieren.");
    if(importing)throw Error("Import läuft bereits.");
    if(!file||file.size>4000000)throw Error("Bitte die vorbereitete JSON-Datei auswählen (maximal 4 MB).");
    const parsed=validateHistoryFile(JSON.parse(await file.text()),ctx.clanTag);
    const missedCount=parsed.missed.reduce((sum,row)=>sum+row.missed_count,0);
    const message=parsed.wars.length+" Kriege, "+parsed.attacks.length+" Angriffe und "+
      missedCount+" dokumentierte verpasste Angriffe in "+parsed.missed.length+
      " Einträgen übernehmen? Bereits vorhandene Einträge werden aktualisiert statt doppelt angelegt. Der CWL-Plan bleibt unverändert.";
    if(!await confirmAction(message,{title:"Kampfverlauf importieren",confirmText:"Importieren"}))return;
    const id=ctx.clanId;importing=true;$("statsImportButton").disabled=true;
    try{
      notice("Import: Kriege speichern …");
      for(const batch of chunks(parsed.wars,80)){
        if(context().clanId!==id)throw Error("Clan wurde gewechselt; Import abgebrochen.");
        const {error}=await sb.from("cwl_stat_wars").upsert(
          batch.map(w=>({...w,clan_id:id,missed_log_complete:w.missed_log_complete===true})),
          {onConflict:"clan_id,war_key"});if(error)throw error;
      }
      let done=0;
      for(const batch of chunks(parsed.attacks,80)){
        if(context().clanId!==id)throw Error("Clan wurde gewechselt; Import abgebrochen.");
        const {error}=await sb.from("cwl_stat_attacks").upsert(batch.map(a=>({...a,clan_id:id})),
          {onConflict:"clan_id,war_key,attacker_tag,attack_order"});if(error)throw error;
        done+=batch.length;notice("Import: "+done+" / "+parsed.attacks.length+" Angriffe …");
      }
      for(const batch of chunks(parsed.missed,80)){
        if(context().clanId!==id)throw Error("Clan wurde gewechselt; Import abgebrochen.");
        const {error}=await sb.from("cwl_stat_missed").upsert(batch.map(m=>({...m,clan_id:id})),
          {onConflict:"clan_id,war_key,player_tag"});if(error)throw error;
      }
      await load();
      notice("✓ Historie importiert: "+parsed.wars.length+" Kriege, "+parsed.attacks.length+
        " Angriffe, "+missedCount+" verpasste Angriffe ("+parsed.missed.length+" Einträge).");
      notify("✓ Kriegsstatistik importiert");
    }finally{importing=false;$("statsImportButton").disabled=false}
  }
  async function importClashPerkFiles(files){
    const ctx=context(),clanId=ctx.clanId,initialRole=ctx.role;
    if(!ctx.active||!clanId||!["owner","editor"].includes(initialRole))
      throw Error("Nur Besitzer und Vize können die gemeinsame Statistik ergänzen.");
    if(!ctx.clanTag)throw Error("Bitte einen mit Clash verbundenen Clan auswählen.");
    if(importing)throw Error("Ein Import ist bereits aktiv.");
    if(!files.length||files.length>12||files.some(f=>f.size>7500000)||
       files.reduce((sum,f)=>sum+f.size,0)>25000000)
      throw Error("Bitte höchstens 12 XLSX-Dateien mit insgesamt maximal 25 MB auswählen.");
    importing=true;$("statsImportButton").disabled=true;
    const stillCurrent=()=>{
      const now=context();
      return now.active&&now.clanId===clanId&&
        ["owner","editor"].includes(now.role)&&cleanTag(now.clanTag)===cleanTag(ctx.clanTag);
    };
    try{
      const {sheets,reports}=await inspectClashPerkFiles(files,{onFile:i=>{
        if(!stillCurrent())throw Error("Clan gewechselt. Bitte Import neu starten.");
        notice("ClashPerk-Datei "+(i+1)+" / "+files.length+" prüfen …");
      }});
      if(!stillCurrent())throw Error("Clan gewechselt. Bitte Import neu starten.");
      notice("Vorhandene Kriege abgleichen …");
      const old=await readAllStatWars(sb,clanId);
      const parsed=hasClashPerkAttackSheets(sheets)?
        parseClashPerkSheets(sheets,ctx.clanTag,{existingWars:old}):
        parseClashPerkMissedOnly(sheets,ctx.clanTag,old);
      const importedKeys=new Set(parsed.wars.map(w=>w.war_key));
      const overlaps=old.filter(w=>importedKeys.has(w.war_key)||
        (!parsed.missedOnly&&w.source==="api"&&(!w.source_clash_tag||w.source_clash_tag===ctx.clanTag)&&
         parsed.wars.some(candidate=>isPotentialClashPerkApiOverlap(w,candidate))));
      const comparisonKeys=[...new Set(overlaps.map(w=>w.war_key))];
      const missedKeys=[...new Set([...comparisonKeys,...(parsed.priorMissed||[]).map(m=>m.war_key)])];
      const readEvidence=async(table,fields,orderBy,orderedAttacks)=>{
        const rows=[];
        for(const keys of chunks(orderedAttacks?comparisonKeys:missedKeys,40)){
          for(let offset=0;offset<10000;offset+=500){
            if(!stillCurrent())throw Error("Clan gewechselt. Import neu starten.");
            const query=sb.from(table).select(fields).eq("clan_id",clanId).in("war_key",keys)
              .order("war_key").order(orderBy);
            if(orderedAttacks)query.order("attack_order");
            const {data,error}=await query.range(offset,offset+499);
            if(error)throw error;
            rows.push(...(data||[]));
            if(!data||data.length<500)break;
            if(offset+500>=10000)throw Error("Kriegsabgleich zu groß. Es wurden keine Daten übernommen.");
          }
        }
        return rows;
      };
      const [knownAttacks,knownMisses]=await Promise.all([
        readEvidence("cwl_stat_attacks",
          "war_key,attacker_tag,attack_order,defender_tag,stars,destruction,attacker_th,defender_th","attacker_tag",true),
        readEvidence("cwl_stat_missed","war_key,player_tag,missed_count","player_tag",false)
      ]);
      const verified=parsed.missedOnly?{verified:new Map(),conflicts:[]}:
        classifyClashPerkApiCandidates(parsed,overlaps,knownAttacks,knownMisses);
      const mergeOptions={verifiedApiPairs:verified.verified,unverifiedCandidates:verified.conflicts,
        knownEvidence:{attacks:knownAttacks,missed:knownMisses}};
      let plan=planClashPerkMerge(parsed,old,mergeOptions);
      const conflicts=new Set(plan.conflicts);
      const reportedFiles=reports.map(file=>{
        const kinds=file.kinds.map(kind=>kind==="normal"?"CW":"CWL").join("/");
        const source=file.hasAttacks?"Angriffe":file.hasMissed?"Verpasste Angriffe":"Zusammenfassung";
        const dateRange=file.from?" · "+formatDate(file.from)+" – "+formatDate(file.to):"";
        if(file.duplicateOf!==undefined)return file.name+" · Duplikat von Datei "+(file.duplicateOf+1);
        return file.name+" · "+source+(kinds?" "+kinds:"")+" · "+file.wars+
          " Kriege"+dateRange+(file.clans.length?" · "+file.clans.join(", "):"");
      }).join("\n");
      const normal=parsed.wars.filter(w=>w.war_type==="normal").length;
      const league=parsed.wars.length-normal;
      let summary=(ctx.clanName||ctx.clanTag)+" · "+normal+" normale CWs · "+league+" CWL-Tage\n"+
        "Neue Kriege: "+plan.logicalNew+" · bereits vorhanden: "+
        (plan.extend.length+plan.skip.length+plan.identical.length+plan.insert.length-plan.logicalNew)+
        " · mit abgleichbaren Daten: "+(plan.extend.length+plan.apiMatched.length)+"\n";
      if(plan.identical.length)summary+="Bereits identisch gespeichert: "+plan.identical.length+"\n";
      if(parsed.missedOnly)summary+="Passende gespeicherte Kriege: "+parsed.wars.length+"\n";
      if(!parsed.missedOnly)summary+=
        "Vollständig belegte Kriege: "+parsed.completeWars+" · mit offenen Angaben: "+parsed.missingWars+"\n"+
        "Eigene Angriffe: "+parsed.attacks.length+" · gegnerische Angriffe: "+parsed.enemyAttacks+" (geprüft)\n";
      summary+="Nachgewiesene verpasste Angriffe: "+plan.missed.reduce((n,m)=>n+m.missed_count,0)+"\n"+
        (parsed.duplicates?"Doppelte Angriffe erkannt: "+parsed.duplicates+"\n":"")+
        (plan.apiMatched.length?"Als API-Krieg wiedererkannt: "+plan.apiMatched.length+"\n":"")+
        (plan.partial.length?"Neue Kriege mit offenen Angaben: "+plan.partial.length+" · Übernahme optional\n":"");
      if(parsed.priorMissed?.length){
        const confirmed=parsed.priorMissed.filter(m=>knownMisses.some(row=>row.war_key===m.war_key&&
          row.player_tag===m.player_tag&&row.missed_count===m.missed_count));
        summary+="Ältere Fehlangriffszeilen bereits belegt: "+confirmed.length+" aus "+
          new Set(confirmed.map(m=>m.war_key)).size+" gespeicherten Kriegen.\n";
        if(confirmed.length<parsed.priorMissed.length)summary+=(parsed.priorMissed.length-confirmed.length)+
          " ältere Zeilen weichen ab oder fehlen. Separat mit dem zugehörigen Attack Log prüfen.\n";
      }
      const missingMissedKinds=[["normal","CW"],["cwl","CWL"]].filter(([kind])=>
        parsed.wars.some(w=>w.war_type===kind)&&
        !reports.some(r=>r.hasMissed&&(!r.kinds.length||r.kinds.includes(kind))));
      if(missingMissedKinds.length)summary+="Kein Export verpasster Angriffe für "+
        missingMissedKinds.map(([,label])=>label).join(" und ")+".\n";
      const recovered=plan.insert.filter(w=>overlaps.some(a=>a.war_key===verified.verified.get(w.war_key)&&a.finalized===false));
      if(recovered.length)summary+="Vorläufige API-Kriege mit vollständigem Export: "+recovered.length+" · "+recovered.map(w=>w.opponent_name).join(", ")+"\n";
      summary+="Zu speichern: "+(plan.insert.length+plan.extend.length)+" Quellbelege\n";
      if(conflicts.size)summary+="Konflikte: "+conflicts.size+"\n"+parsed.wars
        .filter(w=>conflicts.has(w.war_key)).slice(0,8)
        .map(w=>formatDate(w.started_at)+" · "+w.opponent_name+" · "+
          (verified.conflicts.some(x=>x.importKey===w.war_key)?"Angriffe, Aufstellung oder Fehlangriffe nicht eindeutig":"Abweichende gespeicherte Daten oder Kriegskennung")).join("\n")+"\n";
      summary+="\nGeprüfte Dateien\n"+reportedFiles;
      const importantWarnings=parsed.warnings.filter(w=>!w.includes("Kriege ohne vollständigen Angriffsnachweis"));
      if(importantWarnings.length)summary+="\n\nHinweis: "+importantWarnings.join(" ");
      if(conflicts.size&&(plan.insert.length||plan.extend.length)&&askAction){
        const decision=await askAction({title:"Konflikte ausschließen?",message:summary,
          buttons:[{value:"safe",text:"Nur eindeutige Kriege prüfen"},{value:"cancel",text:"Abbrechen"}]});
        if(decision?.value!=="safe")return;
        summary+="\n\n"+conflicts.size+" Konflikte werden ausgeschlossen.";
      }else if(conflicts.size){
        if(askAction)await askAction({title:"ClashPerk-Historie prüfen",message:summary,
          buttons:[{value:"cancel",text:"Schließen",primary:true}]});
        throw Error(conflicts.size+" Kriege lassen sich nicht eindeutig zuordnen. Nichts wurde importiert.");
      }
      if(!plan.insert.length&&!plan.extend.length){
        if(askAction)await askAction({title:"ClashPerk-Historie prüfen",message:summary,
          buttons:[{value:"cancel",text:"Schließen",primary:true}]});
        notice("Alle passenden Kriege sind bereits gespeichert.");
        return;
      }
      const title="ClashPerk-Historie prüfen";
      let accepted;
      if(plan.partial.length&&askAction){
        const complete=planClashPerkMerge(parsed,old,{...mergeOptions,includePartial:false});
        const canImportComplete=complete.insert.length+complete.extend.length>0;
        const choice=await askAction({title,message:summary,buttons:[
          ...(canImportComplete?[{value:"complete",text:"Ohne neue Teilkriege",primary:true}]:[]),
          {value:"all",text:"Mit Teilkriegen übernehmen",primary:!canImportComplete},
          {value:"cancel",text:"Abbrechen"}
        ]});
        accepted=choice?.value==="complete"||choice?.value==="all";
        if(choice?.value==="complete")plan=complete;
      }else accepted=await confirmAction(summary,{title,
        confirmText:parsed.missedOnly?"Fehlangriffe ergänzen":"Geprüfte Kriege übernehmen"});
      if(!accepted){
        notice("Import abgebrochen. Es wurden keine Daten verändert.");return;
      }
      if(conflicts.size)plan={...plan,conflicts:[]}; // plan contains only independently accepted rows
      const totalMissed=plan.missed.reduce((n,m)=>n+m.missed_count,0);
      if(!stillCurrent())throw Error("Clan gewechselt. Bitte Import neu starten.");
      notice("ClashPerk-Historie wird gespeichert …");
      const result=await commitClashPerkMerge(sb,plan,{clanId,
        clanTag:ctx.clanTag,assertCurrent:stillCurrent,onProgress:notice});
      // A pending pre-upload load may still return old rows. Force a fresh
      // post-commit query; the monotonic version fences its stale response.
      await load(true);
      notice(parsed.missedOnly?
        "✓ "+result.extended+" vorhandene Kriege abgeglichen, "+totalMissed+
        " nachgewiesene verpasste Angriffe geprüft. Fehlende Angaben bleiben unbekannt.":
        "✓ "+plan.logicalNew+" neue Kriege, "+result.attacks+
        " eigene Angriffe und "+totalMissed+
        " nachgewiesene verpasste Angriffe abgeglichen. "+
        (plan.apiMatched.length?plan.apiMatched.length+
          " bereits bekannte API-Kriege statistisch zusammengeführt. ":"")+
        (result.reconciledLegacyAttacks>0?
          result.reconciledLegacyAttacks+
          " ältere Angriffsnummern sicher angeglichen (Sterne und Ziele unverändert). ":"")+
        (result.enrichedAttacks>0?result.enrichedAttacks+" historische Angriffe um Rathauslevel ergänzt. ":"")+
        (plan.partial.some(key=>plan.insert.some(w=>w.war_key===key))?"Teilweise belegte Kriege wurden gekennzeichnet.":""),
        "success");
      notify("✓ ClashPerk-Statistiken abgeglichen");
    }finally{importing=false;$("statsImportButton").disabled=false}
  }
  async function importSelectedFiles(files){
    const chosen=Array.from(files||[]);
    if(!chosen.length)return;
    if(chosen.length===1&&/\.json$/i.test(chosen[0].name||""))
      return importFile(chosen[0]);
    if(chosen.some(f=>!/\.xlsx$/i.test(f.name||"")))
      throw Error("Bitte nur ClashPerk-XLSX-Dateien oder einzeln eine Statistik-JSON-Datei auswählen.");
    return importClashPerkFiles(chosen);
  }
  async function captureCwl(payload){
    const ctx=context();
    if(!ctx.active||!ctx.clanId||scope!==ctx.clanId)return;
    const normal=payload?.currentWar;
    const snap=sanitizeSnapshot(payload);
    const ended=[];
    if(normal?.state==="warEnded"&&cleanTag(normal.clan?.tag)===cleanTag(ctx.clanTag)&&normal.startTime)
      ended.push("normal:"+normal.startTime);
    if(snap&&cleanTag(snap.clanTag)===cleanTag(ctx.clanTag)){
      for(const round of snap.rounds){
        if(round.available&&round.state==="warEnded"&&round.warTag)ended.push("cwl:"+round.warTag);
      }
    }
    const unseen=ended.filter(key=>!lastCapture.has(ctx.clanId+":"+key));
    if(!unseen.length)return;
    // The autonomous collector verifies API coverage and is the sole writer
    // of live war evidence. A display snapshot can only refresh our read model.
    unseen.forEach(key=>lastCapture.add(ctx.clanId+":"+key));
    await load(true);
  }
  function bind(){
    const e=id=>$(id);
    // The native <details> toggle does not bubble; capture it on the stable host.
    e("statsWarHistory")?.addEventListener("toggle",event=>{
      const disclosure=event.target;
      if(disclosure?.matches?.(".war-history-item")&&disclosure.open)renderHistoryAttacks(disclosure);
    },true);
    e("view-stats")?.addEventListener("click",event=>{
      const link=event.target.closest("[data-stat-profile]");
      if(link&&scope===context().clanId)workspace?.open(link.dataset.statProfile,section==="form"?"form":"players");
    });
    e("statsSectionTabs")?.addEventListener("click",event=>{
      const button=event.target.closest("button[data-stats-section]");
      if(!button)return;
      setStatsSection(button.dataset.statsSection);
      if(section!=="ranked")render();
    });
    document.getElementById("view-stats")?.querySelector(".stats-form-kind")
      ?.addEventListener("click",ev=>{
        const button=ev.target.closest("[data-form-kind]");
        if(!button||!["all","cwl"].includes(button.dataset.formKind))return;
        formKind=button.dataset.formKind;
        lastComparableRowsMarkup=null;
        renderComparableForm();
      });
    document.getElementById("view-stats")?.querySelector(".stats-form-window")
      ?.addEventListener("click",ev=>{
        const button=ev.target.closest("[data-form-window]");
        if(!button)return;
        formWindow=Number(button.dataset.formWindow);
        lastComparableRowsMarkup=null;
        renderComparableForm();
      });
    e("statsFormRows")?.addEventListener("click",async event=>{
      const button=event.target.closest("button[data-current-profile]");
      if(!button||button.disabled)return;
      const host=button.parentElement?.querySelector(".stats-current-profile-result");
      const ctx=context();
      if(!host||!ctx.active||scope!==ctx.clanId)return;
      if(!sb.functions?.invoke){host.textContent="Aktuelle Profile sind hier nicht verfügbar.";return}
      const clan=ctx.clanId,atVersion=version;
      button.disabled=true;host.textContent="Aktuelles Spielerprofil wird geprüft …";
      try{
        const {data,error}=await sb.functions.invoke("coc-player-profile",{
          body:{clanId:clan,playerTag:button.dataset.currentProfile}
        });
        if(scope!==clan||context().clanId!==clan||
          version!==atVersion||!button.isConnected)return;
        const p=data?.profile;
        if(error||!data?.ok||!p||cleanTag(p.tag)!==cleanTag(button.dataset.currentProfile)||
          !Number.isInteger(p.townHallLevel))throw Error("profile_unavailable");
        const checked=Number.isFinite(Date.parse(p.checkedAt))?
          new Date(p.checkedAt).toLocaleString("de-AT"):"gerade";
        host.textContent="Aktueller API-Stand: "+p.name+
          " · RH "+p.townHallLevel+
          (p.clan?" · Clan: "+p.clan.name:" · Ohne Clan")+
          " · geprüft: "+checked+". Historische RH der Angriffe bleiben unverändert.";
      }catch{
        if(scope===clan&&button.isConnected)
          host.textContent="Aktuelles Profil nicht abrufbar. Bitte Anmeldung, Nachweise und API-Verfügbarkeit prüfen.";
      }finally{
        if(button.isConnected)button.disabled=false;
      }
    });
    e("statsFormRows")?.addEventListener("click",async event=>{
      const button=event.target.closest("button[data-linked-player]");
      if(!button||button.disabled)return;
      const host=button.parentElement?.querySelector(".stats-linked-history-result");
      const ctx=context();
      if(!host||!ctx.active||scope!==ctx.clanId)return;
      const clan=ctx.clanId,atVersion=version;
      button.disabled=true;host.textContent="Berechtigte Clans werden geprüft …";
      try{
        const result=await loadAccessiblePlayerHistory(sb,button.dataset.linkedPlayer,clan);
        // Never render stale private data after switching clans or sessions.
        if(scope!==clan||context().clanId!==clan||version!==atVersion||!button.isConnected)return;
        if(!result.clans.length){
          host.textContent="Keine weiteren dokumentierten Angriffe in zugänglichen Clans gefunden.";
          return;
        }
        host.innerHTML="<p>Weitere zugängliche Clan-Profile (getrennt, keine globale Summe):</p>"+
          "<ul>"+result.clans.map(c=>{
            const day=new Date(c.latestAttackDate).toLocaleDateString("de-AT");
            const th=c.latestDocumentedTh?" · Zuletzt belegtes RH "+c.latestDocumentedTh:"";
            const flag=c.possibleDuplicateSources?" · Mehrere Datenquellen, Rohwerte":"";
            return "<li><strong>"+esc(c.clanName)+"</strong> ("+esc(c.clashTag||"")+")"+
              ": "+esc(c.recordedAttacks)+" dokumentierte Angriffe · "+
              esc(c.rawThreeStarRate)+" % 3★ · "+esc(day)+esc(th)+
              esc(flag)+"</li>";
          }).join("")+"</ul>"+
          "<small>Nur Clans mit bestehender Berechtigung. Alte Angriffsdaten sind keine aktuellen API-Profildaten."+
          (result.truncated?" Auswahl unvollständig; keine abschließende Gesamtstatistik.":"")+
          "</small>";
      }catch(error){
        if(scope===clan&&button.isConnected)
          host.textContent="Weitere Clan-Daten derzeit nicht abrufbar. Bitte Anmeldung und Berechtigungen prüfen.";
      }finally{
        if(button.isConnected)button.disabled=false;
      }
    });
    e("statsFormSearch")?.addEventListener("input",ev=>{
      formSearch=ev.target.value;renderComparableForm();
    });
    e("statsFormSort")?.addEventListener("change",ev=>{
      formSort=ev.target.value;renderComparableForm();
    });
    e("statsCompareType")?.addEventListener("change",ev=>{
      compareType=ev.target.value;renderMatchups();renderDuel();
    });
    e("statsCompareDays")?.addEventListener("change",ev=>{
      compareDays=ev.target.value==="all"?"all":Number(ev.target.value);
      renderMatchups();renderDuel();
    });
    e("statsTrendType")?.addEventListener("change",ev=>{
      trendType=ev.target.value;renderTimeline();renderWarHistory();
    });
    e("statsTrendDays")?.addEventListener("change",ev=>{
      trendDays=ev.target.value==="all"?"all":Number(ev.target.value);
      renderTimeline();renderWarHistory();
    });
    e("statsDuelLeft")?.addEventListener("change",ev=>{
      duelLeft=cleanTag(ev.target.value);renderDuel();
    });
    e("statsDuelRight")?.addEventListener("change",ev=>{
      duelRight=cleanTag(ev.target.value);renderDuel();
    });
    e("statsDuelSameTH")?.addEventListener("change",ev=>{
      duelSameTH=ev.target.checked;renderDuel();
    });
    e("statsTrendMetric")?.addEventListener("change",ev=>{
      trendMetric=ev.target.value==="averageStars"?"averageStars":"hitRate";
      renderTimeline();
    });
    e("statsTrendGranularity")?.addEventListener("change",ev=>{
      trendGranularity=["day","week","month"].includes(ev.target.value)?ev.target.value:"week";
      renderTimeline();
    });
    e("statsScopeShortcuts")?.addEventListener("click",ev=>{
      const typeButton=ev.target.closest("button[data-scope-type]");
      if(typeButton&&["all","normal","cwl"].includes(typeButton.dataset.scopeType)){
        type=typeButton.dataset.scopeType;
        syncPeriodChoices();render();return;
      }
      const dayButton=ev.target.closest("button[data-scope-days]");
      if(dayButton&&["all","30","90","180","365"].includes(dayButton.dataset.scopeDays)){
        playerDays=dayButton.dataset.scopeDays;
        // Do not silently apply a calendar window AND a war-count cap.
        last="all";cwlSeasons="all";
        if($("statsPeriodConfig"))$("statsPeriodConfig").open=false;
        syncPeriodChoices();render();
      }
    });
    e("statsScopeClear")?.addEventListener("click",()=>{
      type="all";last="all";cwlSeasons="all";playerDays="all";
      if($("statsPeriodConfig"))$("statsPeriodConfig").open=false;
      syncPeriodChoices();render();
    });
    e("statsType")?.addEventListener("change",ev=>{
      type=ev.target.value;
      syncPeriodChoices();
      render();
    });
    e("statsRange")?.addEventListener("change",ev=>{
      last=ev.target.value==="all"?"all":Math.max(1,Math.min(50,Number(ev.target.value)||50));
      playerDays="all";
      syncPeriodChoices();render();
    });
    e("statsPlayerDays")?.addEventListener("change",ev=>{
      playerDays=["30","90","180","365","all"].includes(ev.target.value)?
        ev.target.value:"all";
      last="all";cwlSeasons="all";
      syncPeriodChoices();render();
    });
    e("statsCwlRange")?.addEventListener("change",ev=>{
      cwlSeasons=ev.target.value==="all"?"all":Math.max(1,Math.min(3,Number(ev.target.value)||3));
      playerDays="all";
      syncPeriodChoices();render();
    });
    e("statsSameTH")?.addEventListener("change",ev=>{sameHigher=ev.target.checked;render()});
    e("statsFormer")?.addEventListener("change",ev=>{showFormer=ev.target.checked;render()});
    e("statsSearch")?.addEventListener("input",ev=>{search=ev.target.value;render()});
    e("statsSort")?.addEventListener("change",ev=>{order=ev.target.value;render()});
    e("statsRows")?.addEventListener("toggle",event=>{
      const details=event.target;
      if(!details?.matches?.(".stats-player-details"))return;
      const playerTag=cleanTag(details.dataset.playerTag);
      if(details.open)openStatsPlayers.add(playerTag);else openStatsPlayers.delete(playerTag);
    },true);
    e("statsRefresh")?.addEventListener("click",()=>{
      if(section!=="ranked"){void load();return}
      rankSnapshot=null;workspace?.refreshRanked();if(rankedView)void rankedView.refresh();
      else showRanked();
    });
    e("statsImportButton")?.addEventListener("click",()=>e("statsImportFile").click());
    e("statsImportFile")?.addEventListener("change",async ev=>{
      try{await importSelectedFiles(ev.target.files)}catch(e){
        notice("Import fehlgeschlagen: "+String(e.message||e),"error");
        notify("Import fehlgeschlagen – Hinweis beim Upload prüfen");
        $("statsFeedback")?.scrollIntoView({block:"nearest",behavior:"smooth"});
      }
      finally{ev.target.value=""}
    });
    document.querySelector('[data-view="stats"]')?.addEventListener("click",()=>{if(scope===context().clanId){
      render();
      if(strategicSnapshot&&Date.now()-strategicSnapshot.at<60000)return;
    }
    load()});
  }
  function syncPeriodChoices(){
    const cw=$("statsRange"),league=$("statsCwlRange");
    if(cw)cw.value=String(last);
    if(league)league.value=String(cwlSeasons);
    if($("statsType"))$("statsType").value=type;
    if($("statsPlayerDays"))$("statsPlayerDays").value=String(playerDays);
    if($("statsCwField"))$("statsCwField").hidden=type==="cwl";
    if($("statsCwlField"))$("statsCwlField").hidden=type==="normal";
    for(const button of document.querySelectorAll("#statsScopeShortcuts [data-scope-type]")){
      const active=button.dataset.scopeType===type;
      button.classList.toggle("active",active);
      button.setAttribute("aria-pressed",String(active));
    }
    const countMode=playerDays==="all"&&(last!=="all"||cwlSeasons!=="all");
    for(const button of document.querySelectorAll("#statsScopeShortcuts [data-scope-days]")){
      const active=!countMode&&button.dataset.scopeDays===String(playerDays);
      button.classList.toggle("active",active);
      button.setAttribute("aria-pressed",String(active));
    }
    if($("statsScopeCountHint"))$("statsScopeCountHint").hidden=!countMode;
    const detail=$("statsPeriodConfig");
    if(detail)detail.classList.toggle("is-custom",countMode);
    const parts=[];
    if(type!=="cwl"&&last!=="all")
      parts.push("Letzte "+last+" CW");
    if(type!=="normal"&&cwlSeasons!=="all")
      parts.push("Letzte "+cwlSeasons+" CWL-Durchgänge");
    if($("statsPeriodSummary"))
      $("statsPeriodSummary").textContent=parts.length?
        "Eigene Kriegsanzahl · "+parts.join(" + "):"Erweiterte Auswahl · letzte X Kriege";
  }
  syncPeriodChoices();
  bind();
  setStatsSection(section);
  async function readStrategicHistory(members,{allowRecent=false}={}){
    const ctx=context();
    if(!ctx.active||!ctx.clanId||!ctx.clanTag||!["owner","editor"].includes(ctx.role))throw Error("strategic_access");
    // Only the read-only preview may reuse a recently completed, same-scope
    // history load. Publication still requests fresh evidence. Source access
    // is revalidated below on both paths.
    const recent=strategicSnapshot,age=Date.now()-(recent?.at??0);
    if(!(allowRecent&&!loading&&memberFormHistory&&recent?.version===version&&scope===ctx.clanId&&
      recent.clanId===ctx.clanId&&recent.clanTag===ctx.clanTag&&recent.role===ctx.role&&age>=0&&age<=30000))
      await load(true);
    const captured=strategicSnapshot,history=memberFormHistory;
    const valid=()=>captured&&strategicSnapshot===captured&&version===captured.version&&scope===ctx.clanId&&
      context().active&&context().clanId===ctx.clanId&&context().role===ctx.role&&context().clanTag===ctx.clanTag;
    if(!valid()||!history)throw Error("strategic_history_unavailable");
    const {data:visible,error}=await sb.from("cwl_clans").select("id").in("id",captured.sourceIds);
    if(error||!Array.isArray(visible)||!valid()||captured.sourceIds.some(id=>!visible.some(c=>c.id===id)))throw Error("strategic_history_scope");
    const {adaptStrategicHistory}=await import("./cwl-strategic-history-adapter.mjs");
    if(!valid()||!history.cwlScope)throw Error("strategic_history_scope");
    const result=adaptStrategicHistory({history,members,selectedClanId:ctx.clanId,authorizedClanIds:captured.sourceIds,snapshotAt:captured.at,asOf:captured.at,cwlScope:history.cwlScope});
    return {...result,sourceClanCount:new Set(captured.sourceIds).size};
  }
  return {load,reset,render,captureCwl,readStrategicHistory};
}
