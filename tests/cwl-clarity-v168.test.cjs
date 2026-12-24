"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const read=name=>fs.readFileSync(path.join(root,name),"utf8");
test("CWL Hitrate explicitly counts three-star attacks, not simply all attacks",()=>{
 const html=read("cloud-app.html");
 const start=html.indexOf("function currentCwlTripleRate(");
 const end=html.indexOf("function memberCompactPerformance(",start);
 assert.ok(start>=0&&end>start);
 const context={window:{CWLPlanRules:require("../cwl-plan-rules.js"),CWLCloud:{getPlayedAttackResults:()=>({
  1:{"#PYL":{stars:3}},2:{"#PYL":{stars:2}},
  3:{"#QPYL":{stars:3}}
 })}},normalizePlayerTag:value=>String(value||"").toUpperCase()};
 const run=vm.runInNewContext(html.slice(start,end)+";currentCwlTripleRate",context);
 const partial=run("#PYL");
 assert.equal(partial.attacks,2);assert.equal(partial.triples,1);
 assert.match(partial.label,/3★-Quote: 50 % \(1\/2 Dreier\)/);
 const absent=run("#2PYL");
 assert.equal(absent.attacks,0);
 assert.match(absent.label,/noch keine belegten Angriffe/);
 assert.doesNotMatch(html,/const cwlHitRate=currentCwlTripleRate/);
 const card=html.slice(html.indexOf("function memberCompactPerformance("),html.indexOf("function refreshPlanMetric("));
 assert.match(card,/p\.executed\+" AG"/);
 assert.match(card,/CWL aktuell: /);
 assert.match(card,/Anteil der ausgeführten Angriffe dieser Liga mit 3★/);
 assert.match(card,/hitLine\("cwl-performance-current"\)/);
 assert.doesNotMatch(card,/cwlBySeason/);
});
test("seven recorded attacks disclose how many of this season are included",async()=>{
 const core=await import("file://"+path.join(root,"cwl-stats-core.mjs"));
 const tag="#PYL";
 const wars=[
  {war_key:"recent",started_at:"2026-11-05T16:00:00Z",war_type:"cwl",source:"api",finalized:true},
  {war_key:"old",started_at:"2026-10-30T16:00:00Z",war_type:"normal",source:"import",finalized:false}
 ];
 const attacks=[
  {war_key:"recent",attacker_tag:tag,attack_order:1,stars:3},
  {war_key:"old",attacker_tag:tag,attack_order:1,stars:2}
 ];
 const stats=core.computeRecentAttackStats(wars,attacks).get(tag);
 assert.equal(stats.attacks,2);
 assert.equal(stats.threes,1);
 assert.equal(stats.hitRate,50);
 assert.equal(stats.cwlBySeason["2026-11"],1);
 const html=read("cloud-app.html");
 const card=html.slice(html.indexOf("function memberCompactPerformance("),html.indexOf("function refreshPlanMetric("));
 // #496, Oliver 24.12.2026: the hit rate of the latest attacks can be chosen as its own display. It is never the default,
 // never stands in for a form value, and appears only under its own name.
 assert.doesNotMatch(card,/cwlBySeason/);
 assert.match(html,/return \["cw","cwl","hitrate","current-cwl"\]\.includes\(raw\)\?raw:"combined";/,"Kombi-Form stays the default");
 assert.equal(card.match(/getRecentPlayerStats\?/g).length,1);
 assert.match(card,/metric==="hitrate"\?memberHitrateLine\(m\):memberFormLine\(m,metric\)/);
 const formLine=card.slice(card.indexOf("function memberFormLine("),card.indexOf("function memberRecentHitrate("));
 assert.match(formLine,/form=memberSelectedForm\(m,metric\),value=memberMetricValue\(form,metric\)/,"the form value comes from the member form only");
 assert.equal(formLine.match(/memberRecentHitrate/g).length,1);assert.match(formLine,/if\(value===null\)return\{label:name\+": –".*hitrate:memberRecentHitrate\(m\)/,"only as a hint where no form value exists");
 assert.match(card,/currentCwlDisplayProgress\(\)/);
});
test("war history displays war size, recorded count and unknown import completeness",()=>{
 const stats=read("cwl-stats-archive.mjs");
 for(const word of ["team_size","Ergebnis nicht erfasst","Abschluss offen","Laufend","Teilimport","Im Log","Sternverteilung","Datenlage"])assert.ok(stats.includes(word));
});
test("member tab opens actual approval controls on same page, not by switching tabs",()=>{
 const html=read("cloud-app.html"),sync=read("cloud-sync.mjs");
 assert.match(html,/id="membersReviewManageHost"/);
 assert.match(html,/class="plan-review-chevron"[^>]*><svg viewBox/);
 assert.match(sync,/function openPlanReviewInMembers\(\)/);
 const {JSDOM}=require("jsdom");
 const doc=new JSDOM(html).window.document;
 assert.ok(doc.querySelector("#view-members #membersReviewManageHost #planReviewPanel"));
 assert.equal(doc.querySelector("#view-plan #planReviewPanel"),null);
 assert.doesNotMatch(sync,/host\.append\(panel\)/);
 assert.match(sync,/bind\("membersReviewOpenPlan","click",openPlanReviewInMembers\)/);
 assert.match(sync,/function restorePlanReviewToPlan\(\)/);
 assert.doesNotMatch(sync.slice(sync.indexOf("function openPlanReviewInMembers()"),sync.indexOf('bind("planRefreshSuggestions"')),/\.navbtn\[data-view="plan"\]/);
});
test("arena day tabs have no separate gradient sheet or rectangular backdrop",()=>{
 const html=read("cloud-app.html");
 assert.match(html,/html\[data-theme="arena"\] #view-plan #mobileDaySwitcher/);
 assert.match(html,/html\[data-theme="arena"\] #view-plan #mobileDaySwitcher\s*\{\s*background:transparent!important/);
 assert.doesNotMatch(html,/linear-gradient\(to bottom,rgba\(12,16,21/);
 assert.match(html,/#membersReviewManageHost #planReviewDisclosure>\.plan-review-summary\{display:none!important\}/);
 assert.match(html,/#view-plan #mobileDaySwitcher,\s*html\[data-theme="arena"\] #view-plan #mobileDaySwitcher\{\s*position:static!important/);
 assert.doesNotMatch(html,/id="membersReviewClose"/);
 assert.match(html,/aria-controls="membersReviewManageHost"/);
 assert.match(html,/prefers-reduced-motion:reduce/);
});
