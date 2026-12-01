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

test("Member sort exposes five Cloud modes and a separate personal metric",()=>{
 const select=html.slice(html.indexOf('id="memberSortSelect"'),html.indexOf('id="selectMembersBtn"'));
 for(const mode of ["manual","coc-order","name","th-desc","performance"])assert.ok(select.includes('value="'+mode+'"'));
 for(const metric of ["cw","cwl","combined","stars","triples","reliability"])assert.ok(select.includes('value="'+metric+'"'));
 assert.match(sync,/getMemberSortPreference/);assert.match(sync,/setMemberSortPreference/);
 assert.match(sync,/getMemberMetricPreference/);assert.match(sync,/setMemberMetricPreference/);
 assert.match(html,/setMemberMetricPreference\?\.\(e\.target\.value\);renderMembers\(\)/);
});
test("Member badge follows selected metric, does not rank historical or missing evidence",()=>{
 const helper=html.slice(html.indexOf("function memberViewSort(){"),html.indexOf("function availabilityLabel("));
 const renderer=html.slice(html.indexOf("function memberPerformance(m){"),html.indexOf("window.CWLRefreshMembers"));
 const model={cwl:{formIndex:80,performanceIndex:70,hitRate:95,attacks:12,tier:0,season:"2026-11",currentReliability:100},
  cw:{attacks:3,formIndex:55,tier:1,currentReliability:80,currentMissedKnown:1},combined:{attacks:15,formIndex:70,averageStars:2.7,hitRate:75,tier:0,currentReliability:90}};
 let metric="cwl";
 const window={CWLCloud:{active:true,getMemberMetricPreference:()=>metric},CWLCloudStats:{getMemberFormV2:()=>model}};
 const render=()=>vm.runInNewContext(helper+"\n"+renderer+"\nmemberPerformance({playerTag:'#PYYY'})",{window,esc:String,STRENGTH_SHORT:{},state:{config:{}}});
 assert.match(render(),/aria-label='CWL-Form 80\/100/);assert.match(render(),/2026-11/);
 metric="cw";assert.match(render(),/CW-Form ≈ 55\/100/);assert.match(render(),/Kleine Stichprobe/);
 metric="combined";assert.match(render(),/Kombi-Form 70\/100/);
 metric="stars";assert.match(render(),/Ø Sterne 2[,.]70★/);
 metric="triples";assert.match(render(),/3★-Quote 75%/);
 metric="reliability";assert.match(render(),/Zuverlässigkeit 90%/);
 metric="cw";model.cw={tier:3,historical:true,formIndex:99,attacks:4,newest:"2026-09-10",currentReliability:null};
 assert.match(render(),/data-metric-tone='unknown'/);assert.match(render(),/Nur ältere Daten/);assert.match(render(),/Rückblick: 99\/100/);
 assert.doesNotMatch(render(),/<strong>99/);
 model.cw={tier:4,attacks:0};assert.match(render(),/Keine vergleichbaren Daten/);
 model.cw={tier:2,previousRh:true,attacks:10,formIndex:99};assert.match(render(),/CW-Form ≈ 99\/100/);assert.match(render(),/Vor RH-Upgrade/);
 metric="cw";model.cw={tier:0,attacks:12,formIndex:null,performanceIndex:80,currentReliability:null};assert.match(render(),/CW-Form ≈ 80\/100/);assert.match(render(),/Nur Leistung – Zuverlässigkeit nicht ausreichend belegt/);
 metric="cwl";model.cwl={tier:2,previousRh:true,season:"2026-11",attacks:7,formIndex:91};assert.match(render(),/CWL-Form ≈ 91\/100/);assert.match(render(),/Vor RH-Upgrade/);
 model.cwl={tier:4,season:"2026-12",attacks:0,performed:0};assert.match(render(),/Keine CWL-AG/);
});
test("Member help explains same-RH sample, verified missed attacks and Clash town hall",()=>{
 assert.match(html,/Rathausstufe \$\{m\.townHall\?\?"–"\} · aus Clash übernommen/);
 assert.match(html,/Formwerte in Mitglieder/);assert.match(html,/Zuverlässigkeit berücksichtigt alle belegten/);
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
 const window={CWLCloud:{active:true,getMemberSortPreference:()=>mode},CWLCloudStats:{getMemberFormV2:tag=>samples[tag],compareMemberFormV2}};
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
 assert.match(html,/Neu in v1\.44\.2/);
});
