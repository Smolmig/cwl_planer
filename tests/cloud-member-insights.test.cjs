"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
const vm=require("node:vm");
const root=path.resolve(__dirname,"..");
const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8");
const sync=fs.readFileSync(path.join(root,"cloud-sync.mjs"),"utf8");
const live=fs.readFileSync(path.join(root,"cwl-live.mjs"),"utf8");

// Die Hilfetexte stehen seit v1.76.0 in cloud-help-content.mjs.
const helpContent=require("node:fs").readFileSync(require("node:path").join(__dirname,"..","cloud-help-content.mjs"),"utf8");
test("Member sort exposes five Cloud modes and a separate personal metric",()=>{
 const select=html.slice(html.indexOf('id="memberSortSelect"'),html.indexOf('id="selectMembersBtn"'));
 for(const mode of ["manual","coc-order","name","th-desc","performance"])assert.ok(select.includes('value="'+mode+'"'));
 for(const metric of ["cw","cwl","combined","stars","triples","reliability"])assert.ok(select.includes('value="'+metric+'"'));
 assert.match(sync,/getMemberSortPreference/);assert.match(sync,/setMemberSortPreference/);
 assert.match(sync,/getMemberMetricPreference/);assert.match(sync,/setMemberMetricPreference/);
 assert.match(html,/setMemberMetricPreference\?\.\((e\.target\.)?value\);renderMembers\(\)/);
});
test("Member badge follows selected metric, does not rank historical or missing evidence",()=>{
 const helper=html.slice(html.indexOf("function memberViewSort(){"),html.indexOf("function availabilityLabel("));
 const renderer=html.slice(html.indexOf("function memberPerformance(m){"),html.indexOf("window.CWLRefreshMembers"));
 const model={cwl:{formIndex:80,performanceIndex:70,hitRate:95,attacks:12,tier:0,season:"2026-11",currentReliability:100},
  cw:{attacks:3,formIndex:55,tier:1,currentReliability:80,currentMissedKnown:1},combined:{attacks:15,formIndex:70,averageStars:2.7,hitRate:75,tier:0,currentReliability:90}};
 let metric="cwl";
 const window={CWLPlanRules:require("../cwl-plan-rules.js"),CWLCloud:{active:true,getMemberMetricPreference:()=>metric},CWLCloudStats:{getMemberFormV2:()=>model}};
 const render=()=>vm.runInNewContext(helper+"\n"+renderer+"\nmemberPerformance({playerTag:'#PYYY'})",{window,esc:String,STRENGTH_SHORT:{},state:{config:{}}});
 assert.match(render(),/aria-label='CWL-Form 80\/100/);assert.match(render(),/2026-11/);
 metric="cw";assert.match(render(),/CW-Form ≈ 55\/100/);assert.match(render(),/Kleine Stichprobe/);
 metric="combined";assert.match(render(),/Kombi-Form 70\/100/);
 metric="stars";assert.match(render(),/Ø Sterne 2[,.]70★/);
 metric="triples";assert.match(render(),/Hitrate 75%/);
 metric="reliability";assert.match(render(),/Zuverlässigkeit 90%/);
 metric="cw";model.cw={tier:3,historical:true,formIndex:99,attacks:4,newest:"2026-09-10",currentReliability:null};
 assert.match(render(),/data-metric-tone='unknown'/);assert.match(render(),/Nur ältere Daten/);assert.match(render(),/Rückblick: 99\/100/);
 assert.doesNotMatch(render(),/<strong>99/);
 model.cw={tier:4,attacks:0};assert.match(render(),/Keine vergleichbaren Daten/);
 model.cw={tier:2,previousRh:true,attacks:10,formIndex:99,rhBasis:[{townHall:18,attacks:10}]};assert.match(render(),/CW-Form 99\/100/);assert.match(render(),/member-metric-basis\x27>Basis: RH18</);assert.doesNotMatch(render(),/Vor RH-Upgrade|≈/);
 model.cw={...model.cw,tier:0,rhBasis:[{townHall:18,attacks:4},{townHall:19,attacks:6}]};assert.match(render(),/member-metric-basis\x27>Basis: RH18 \+ 19</);assert.match(render(),/Gleich-RH-Angriffe: RH18 · 4 AG \/ RH19 · 6 AG/);
 model.cw={...model.cw,previousRh:false,rhBasis:[{townHall:19,attacks:10}]};assert.doesNotMatch(render(),/Basis:|member-metric-basis/);assert.match(render(),/Gleich-RH-Angriffe: RH19 · 10 AG/);
 metric="cw";model.cw={tier:0,attacks:12,formIndex:null,performanceIndex:80,currentReliability:null};assert.match(render(),/CW-Form ≈ 80\/100/);assert.match(render(),/Nur Leistung – Zuverlässigkeit nicht ausreichend belegt/);
 metric="cwl";model.cwl={tier:2,previousRh:true,season:"2026-11",attacks:7,formIndex:91,rhBasis:[{townHall:18,attacks:7}]};assert.match(render(),/CWL-Form 91\/100/);assert.match(render(),/Basis: RH18/);
 model.cwl={...model.cwl,formIndex:null,performanceIndex:85};assert.match(render(),/CWL-Form ≈ 85\/100/);assert.match(render(),/Nur Leistung/);assert.match(render(),/Basis: RH18/);
 metric="reliability";model.combined={...model.combined,previousRh:true,rhBasis:[{townHall:18,attacks:15}]};assert.doesNotMatch(render(),/Basis:|Gleich-RH-Angriffe/);metric="cwl";
 model.cwl={tier:4,season:"2026-12",attacks:0,performed:0};assert.match(render(),/Keine CWL-AG/);
});
test("Member help explains same-RH sample, verified missed attacks and Clash town hall",()=>{
 assert.match(html,/Rathausstufe \$\{m\.townHall\?\?"–"\} · aus Clash übernommen/);
 assert.match(helpContent,/Form in der Mitgliederliste/);assert.match(helpContent,/drei Sterne gegen ein gleich hohes Rathaus/);assert.match(helpContent,/eigenen Angriffe wurden genutzt\? Hier zählt jedes Gegner-Rathaus/);
 assert.match(html,/getMemberFormV2\?\.\(m\.playerTag\)/);
});
test("Member sort and displayed evidence use the same selected scope",async()=>{
 const {compareMemberFormV2}=await import("../cwl-stats-core.mjs");
 const start=html.indexOf("function memberViewSort(){"),end=html.indexOf("function availabilityLabel(",start);
 const samples={
 "#A":{cw:{tier:3,formIndex:99,attacks:3},cwl:{tier:0,formIndex:90,attacks:7}},
 "#B":{cw:{tier:0,formIndex:88,attacks:7},cwl:{tier:1,formIndex:60,attacks:2}},
 "#C":{cw:{tier:1,formIndex:72,attacks:3},cwl:{tier:4,attacks:0}}
 };
 const state={config:{memberSort:"strength"},members:["A","B","C","D"].map(x=>({id:x,name:x,playerTag:"#"+x}))};
 let mode="form-cw";
 const window={CWLPlanRules:require("../cwl-plan-rules.js"),CWLCloud:{active:true,getMemberSortPreference:()=>mode},CWLCloudStats:{getMemberFormV2:tag=>samples[tag],compareMemberFormV2}};
 const sort=()=>Array.from(vm.runInNewContext(html.slice(start,end)+"\ngetDisplayMembers()",{state,window,STRENGTH_RANK:{}}),x=>x.name);
 assert.deepEqual(sort(),["B","C","A","D"]);mode="form-cwl";assert.deepEqual(sort(),["A","B","C","D"]);
 samples["#C"].cw.formIndex=95;mode="form-cw";assert.deepEqual(sort(),["C","B","A","D"],"visible current metric wins over sample tier");
 assert.equal(state.config.memberSort,"strength");
});
test("Overview player opens day membership with played/planned status",()=>{
 assert.match(html,/summary-player-toggle/);
 assert.match(html,/summaryOpenMemberId===x\.m\.id/);
 assert.match(html,/lastPlan\.dayPlans\.filter\(dp=>dp\.lineup\.includes\(x\.m\.id\)\)/);
 assert.match(html,/summary-day-chip/);
});
test("Plan rebuild immediately re-attaches live CWL war cards",()=>{
 assert.match(html,/renderMobileDays\(\);window\.CWLCloud\?\.renderLive\?\.\(\)/);
 assert.match(sync,/renderLive\(\)\{if\(this\.active\)live\.render\(\)\}/);
 assert.match(live,/expandedDays\.has\(round\?\.day\)/);
});
test("Desktop theme and version notes are stacked while mobile remains unchanged",()=>{
 assert.match(html,/@media \(min-width:700px\)\{[\s\S]*?#view-settings \.settings-row:has\(#themeSelect\)/);
 assert.match(html,/Neu in v1\.76\.0/);
});

test("Member RH basis counts only equal-RH attacks in the selected actual scope",async()=>{
 const {computeMemberFormV2}=await import("../cwl-stats-core.mjs");
 const player="#PYYY",now=Date.parse("2026-12-01T12:00:00Z");
 const wars=[],attacks=[];
 const add=(key,date,type,a,d,stars=3)=>{
  wars.push({war_key:key,war_type:type,started_at:date,finalized:true,source:"api",missed_log_complete:true});
  attacks.push({war_key:key,attacker_tag:player,attacker_th:a,defender_th:d,stars,destruction:100});
 };
 add("old","2026-11-02T12:00:00Z","normal",18,18);
 add("new","2026-11-30T12:00:00Z","normal",19,19,2);
 add("wrong","2026-11-30T13:00:00Z","normal",18,19);
 add("unknown","2026-11-30T14:00:00Z","normal",null,19);
 add("expired","2026-10-25T12:00:00Z","normal",17,17);
 add("league","2026-11-03T12:00:00Z","cwl",18,18);
 const run=(asOf,townHall=19)=>computeMemberFormV2(wars,attacks,{asOf,memberTags:[player],memberProfiles:[{playerTag:player,townHall}]}).players[0];
 const a=run(now);
 assert.deepEqual(a.cw.rhBasis,[{townHall:18,attacks:1},{townHall:19,attacks:1}]);
 assert.equal(a.cw.attacks,2);assert.equal(a.cw.previousRh,true);
 assert.deepEqual(a.combined.rhBasis,[{townHall:18,attacks:2},{townHall:19,attacks:1}]);
 assert.deepEqual(a.cwl.rhBasis,[{townHall:18,attacks:1}]);assert.equal(a.cwl.previousRh,true);
 const later=run(now+2*86400000);
 assert.deepEqual(later.cw.rhBasis,[{townHall:19,attacks:1}]);assert.equal(later.cw.previousRh,false);
 const late=run(now+40*86400000);
 assert.equal(late.cw.historical,true);assert.equal(late.cw.previousRh,false);
 assert.equal(late.cwl.season,"2026-11");assert.deepEqual(late.cwl.rhBasis,[{townHall:18,attacks:1}]);
 const same=run(now,18);
 assert.equal(a.cw.formIndex,same.cw.formIndex);assert.equal(a.cw.performanceIndex,same.cw.performanceIndex);
 add("next","2026-12-05T12:00:00Z","cwl",19,19);
 const newSeason=run(Date.parse("2027-01-02T12:00:00Z"));
 assert.equal(newSeason.cwl.season,"2026-12");assert.deepEqual(newSeason.cwl.rhBasis,[{townHall:19,attacks:1}]);assert.equal(newSeason.cwl.previousRh,false);
});
