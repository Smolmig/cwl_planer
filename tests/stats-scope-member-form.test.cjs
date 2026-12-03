"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
const core=()=>import(pathToFileURL(path.join(__dirname,"..","cwl-stats-core.mjs")).href);
const asOf="2026-11-15T12:00:00Z";
const mkWar=(key,kind,date,extra={})=>({
 war_key:key,war_type:kind,started_at:date,source:"import",
 team_size:2,finalized:true,missed_log_complete:true,roster_tags:[],...extra
});
const attack=(war_key,tag,stars,order=1)=>({
 war_key,attacker_tag:tag,attacker_name:tag,
 defender_tag:"#8QPY",attacker_th:18,defender_th:18,
 stars,destruction:stars===3?100:65,attack_order:order
});
const player=(rows,tag)=>rows.players.find(p=>p.tag===tag);

test("CWL-Form never inherits CW attacks or raw player-statistic filters",async()=>{
 const {computePlayerFormWindows}=await core();
 const wars=[mkWar("cw1","normal","2026-11-11T12:00:00Z"),
   mkWar("l1","cwl","2026-11-12T12:00:00Z")];
 const events=[attack("cw1","#PYYY",3),attack("l1","#PYYY",0)];
 const all=computePlayerFormWindows(wars,events,{asOf,windows:[30],warType:"all"});
 const cwl=computePlayerFormWindows(wars,events,{asOf,windows:[30],warType:"cwl"});
 assert.equal(player(all,"#PYYY").windows[30].attacks,2);
 assert.equal(player(cwl,"#PYYY").windows[30].attacks,1);
 assert.equal(player(cwl,"#PYYY").windows[30].hitRate,0);
 assert.equal(player(cwl,"#PYYY").windows[30].normal,0);
 assert.equal(player(cwl,"#PYYY").windows[30].cwl,1);
});

test("Member display uses latest CWL, and CW fallback if that player did not participate",async()=>{
 const {computeMemberFormSummary}=await core();
 const wars=[
  ...[5,6,7,8,9,10].map((day,i)=>
    mkWar("cw"+i,"normal",`2026-11-${String(day).padStart(2,"0")}T12:00:00Z`)),
  mkWar("old-cwl","cwl","2026-10-05T12:00:00Z",{league_run_id:"old"}),
  mkWar("latest1","cwl","2026-11-01T12:00:00Z",{league_run_id:"new"}),
  mkWar("latest2","cwl","2026-11-02T12:00:00Z",{league_run_id:"new"})
 ];
 const events=[
  ...[0,1,2,3,4,5].map(i=>attack("cw"+i,"#PYYY",3)),
  ...[0,1,2,3,4,5].map(i=>attack("cw"+i,"#PQLV",3)),
  attack("old-cwl","#PQLV",3),
  attack("latest1","#PYYY",3),attack("latest2","#PYYY",2)
 ];
 const result=computeMemberFormSummary(wars,events,{
  asOf,memberTags:["#PYYY","#PQLV","#8PYL"],recentCwCount:5
 });
 assert.equal(result.latestCwl.days,2);
 assert.equal(result.cwCount,5);
 const active=player(result,"#PYYY"),absent=player(result,"#PQLV");
 assert.equal(active.source,"cwl");
 assert.equal(active.cwl.attacks,2);
 assert.equal(active.cw.attacks,5);
 assert.equal(active.combined.attacks,7);
 assert.equal(absent.source,"cw-fallback");
 assert.equal(absent.cwl.attacks,0);
 assert.equal(absent.cw.attacks,5);
 assert.equal(absent.preferred.hitRate,100);
 const unknown=player(result,"#8PYL");
 assert.equal(unknown.source,"none");
 assert.equal(unknown.preferred,null);
 assert.equal(unknown.cwl.hitRate,null);
 assert.equal(unknown.cw.reliability,null);
});

test("Incomplete missed evidence makes composite unknown without creating false bad performance",async()=>{
 const {computeMemberFormSummary}=await core();
 const wars=[
  mkWar("cw","normal","2026-11-08T12:00:00Z",{missed_log_complete:false}),
  mkWar("last-cwl","cwl","2026-11-10T12:00:00Z",{missed_log_complete:false})
 ];
 const result=computeMemberFormSummary(wars,[attack("last-cwl","#PYYY",3),
   attack("cw","#PQLV",3)],{
  asOf,memberTags:["#PYYY","#PQLV"]
 });
 const league=player(result,"#PYYY");
 assert.equal(league.source,"cwl");
 assert.equal(league.preferred.hitRate,100);
 assert.equal(league.preferred.reliability,null);
 assert.equal(league.preferred.formIndex,null);
 assert.ok(league.preferred.performanceIndex>0);
 const fallback=player(result,"#PQLV");
 assert.equal(fallback.source,"cw-fallback");
 assert.equal(fallback.cwl.attacks,0);
 assert.equal(fallback.preferred.reliability,null);
});

test("Member CWL form uses confirmed missed slots for an explicitly provisional score",async()=>{
 const {computeMemberFormSummary}=await core();
 const w=mkWar("uncertain","cwl","2026-11-10T12:00:00Z",{missed_log_complete:false});
 const data=computeMemberFormSummary([w],[attack("uncertain","#PYYY",3)],{
   asOf,memberTags:["#PYYY"],
   missedEvents:[{war_key:"uncertain",player_tag:"#PYYY",missed_count:1}]
 });
 const v=player(data,"#PYYY");
 assert.equal(v.source,"cwl");
 assert.equal(v.preferred.reliability,50);
 assert.equal(v.preferred.reliabilityComplete,false);
 assert.equal(v.preferred.reliabilityProvisional,true);
 assert.equal(v.preferred.formProvisional,true);
 assert.ok(v.preferred.formIndex>0);
 assert.equal(v.preferred.hitRate,100);
});
test("Member form does not blend unfinished API CWL or a foreign player's identity",async()=>{
 const {computeMemberFormSummary}=await core();
 const wars=[mkWar("ended","cwl","2026-10-01T12:00:00Z"),
   mkWar("running","cwl","2026-11-13T12:00:00Z",{source:"api",finalized:false})];
 const result=computeMemberFormSummary(wars,[attack("running","#PYYY",3),
   attack("ended","#PQLV",3)],{asOf,memberTags:["#PYYY","#PQLV"]});
 assert.equal(result.latestCwl.days,1);
 assert.equal(result.players.find(x=>x.tag==="#PYYY").source,"none");
 assert.equal(result.players.find(x=>x.tag==="#PQLV").source,"cwl");
});

test("Form 2.0 separates 30-day CW, documented CWL and combined windows; all equal-RH attacks in the selected window survive upgrades",async()=>{
 const {computeMemberFormV2,compareMemberFormV2,computePlayerFormWindows}=await core();
 const now="2026-11-26T12:00:00Z";
 const wars=[
  ...[1,2,3,4,5].map(i=>mkWar("l"+i,"cwl","2026-11-0"+i+"T12:00:00Z")),
  ...[18,20,22].map((d,i)=>mkWar("cw"+i,"normal","2026-11-"+d+"T12:00:00Z")),
  mkWar("old","normal","2026-09-01T12:00:00Z"),mkWar("unfinished","normal","2026-11-25T12:00:00Z",{finalized:false,source:"api"})
 ];
 const hit=(key,tag,stars,order=1,th=19)=>({...attack(key,tag,stars,order),attacker_th:th,defender_th:th});
 const tags=["#PYYY","#PQLV","#8PYL","#QPYL","#2PYL"];
 const profiles=tags.map(playerTag=>({playerTag,townHall:19}));
 const attacks=[
  ...[0,1,2].flatMap(i=>[hit("cw"+i,"#PYYY",2),hit("cw"+i,"#PYYY",3,2)]),
  hit("cw0","#PQLV",3),hit("cw1","#PQLV",3,1,18),
  ...[1,2,3,4,5].map(i=>hit("l"+i,"#PYYY",3,1,18)),
  hit("old","#8PYL",3),hit("cw1","#QPYL",3,1,18),
  hit("unfinished","#2PYL",3)
 ];
 const r=computeMemberFormV2(wars,attacks,{asOf:now,memberTags:tags,memberProfiles:profiles,cwlSnapshot:{season:"2026-11",warCount:5,rounds:Array.from({length:5},(_,i)=>({day:i+1,available:true,state:"warEnded"}))},missedEvents:[{war_key:"cw0",player_tag:"#PQLV",missed_count:1}]});
 assert.equal(r.latestCwl,"2026-11");
 const a=player(r,"#PYYY"),b=player(r,"#PQLV"),old=player(r,"#8PYL"),prev=player(r,"#QPYL"),none=player(r,"#2PYL");
 assert.equal(a.cw.attacks,6);assert.equal(a.cw.tier,0);
 assert.equal(a.cwl.attacks,5);assert.equal(a.cwl.previousRh,true);
 assert.equal(a.combined.attacks,11);
 assert.equal(b.cw.attacks,2);assert.equal(b.cw.tier,1);assert.equal(b.cw.currentMissedKnown,1);
 assert.equal(b.cw.currentReliability,67);
 assert.equal(old.cw.historical,true);assert.equal(prev.cw.previousRh,true);assert.equal(none.cw.tier,4);
 assert.ok(compareMemberFormV2(a.cw,b.cw)<0);assert.ok(compareMemberFormV2(b.cw,old.cw)<0);
 assert.ok(compareMemberFormV2(prev.cw,old.cw)<0);assert.ok(compareMemberFormV2(old.cw,none.cw)<0);
 const stats=computePlayerFormWindows(wars.filter(w=>w.finalized),attacks,{asOf:now,windows:[30],warType:"normal",memberTags:tags,memberProfiles:profiles,currentThOnly:false});
 assert.equal(a.cw.formIndex,player(stats,"#PYYY").windows[30].formIndex);
 assert.equal(b.cw.previousRh,true);assert.equal(prev.cw.attacks,1);assert.ok(prev.cw.formIndex!==null);
});
test("Unfinished current-month CWL cannot replace the last documented season",async()=>{
 const {computeMemberFormV2}=await core();
 const wars=[mkWar("oct","cwl","2026-10-05T12:00:00Z"),mkWar("nov","cwl","2026-11-05T12:00:00Z",{source:"api",finalized:false})];
 const v=computeMemberFormV2(wars,[attack("oct","#PYYY",3),attack("nov","#PYYY",3)],{asOf:"2026-11-06T12:00:00Z",memberTags:["#PYYY"]});
 assert.equal(v.latestCwl,"2026-10");assert.equal(player(v,"#PYYY").cwl.attacks,1);
});

test("last completed CWL survives upgrades, then expires for absent players only when next league finishes",async()=>{
 const {computeMemberFormV2}=await core(),tags=["#PYYY","#PQLV","#8PYL"];
 const profiles=tags.map(playerTag=>({playerTag,townHall:19}));
 const november=Array.from({length:7},(_,i)=>mkWar("n"+i,"cwl","2026-11-0"+(i+3>9?"9":i+3)+"T12:00:00Z"));
 const december=Array.from({length:7},(_,i)=>mkWar("d"+i,"cwl","2026-12-0"+(i+2)+"T12:00:00Z"));
 const events=[...november.map(w=>attack(w.war_key,tags[0],3)),...november.map(w=>attack(w.war_key,tags[1],2)),...december.map(w=>({...attack(w.war_key,tags[1],3),attacker_th:19,defender_th:19}))];
 const snapshot=(ended,count=7)=>({season:"2026-12",warCount:count,rounds:Array.from({length:count},(_,i)=>({day:i+1,available:true,state:i<ended?"warEnded":"inWar"}))});
 const compute=(wars,cwlSnapshot,asOf="2026-12-10T12:00:00Z")=>computeMemberFormV2(wars,events,{asOf,memberTags:tags,memberProfiles:profiles,cwlSnapshot});
 const initial=compute(november,null,"2026-12-01T12:00:00Z");
 assert.equal(initial.latestCwl,"2026-11");assert.equal(player(initial,tags[0]).cwl.attacks,7);assert.equal(player(initial,tags[0]).cwl.previousRh,true);
 const partial=compute([...november,...december.slice(0,5)],snapshot(5));
 assert.equal(partial.latestCwl,"2026-11");assert.equal(player(partial,tags[0]).cwl.attacks,7);
 const complete=compute([...november,...december],snapshot(7));
 assert.equal(complete.latestCwl,"2026-12");assert.equal(player(complete,tags[0]).cwl.attacks,0);assert.equal(player(complete,tags[0]).cwl.historical,false);assert.equal(player(complete,tags[1]).cwl.attacks,7);
 const short=compute([...november,...december.slice(0,5)],snapshot(5,5));
 assert.equal(short.latestCwl,"2026-12");assert.equal(player(short,tags[1]).cwl.attacks,5);
 assert.equal(compute([...november,...december.slice(0,5)],null).latestCwl,"2026-11");
});

test("combined form preserves completed league through 30-day cutoff but never revives older individual CWL attendance",async()=>{
 const {computeMemberFormV2}=await core(),tags=["#PYYY","#PQLV","#8PYL","#QPYL"];
 const november=Array.from({length:7},(_,i)=>mkWar("prev"+i,"cwl","2026-11-0"+(i+2)+"T12:00:00Z"));
 const december=Array.from({length:7},(_,i)=>mkWar("next"+i,"cwl","2026-12-0"+(i+2)+"T12:00:00Z"));
 const normal=mkWar("normal","normal","2026-12-06T12:00:00Z");
 const events=[...november.map(w=>attack(w.war_key,tags[0],3)),...december.map(w=>attack(w.war_key,tags[1],3)),attack(normal.war_key,tags[2],2)];
 const snapshot=n=>({season:"2026-12",warCount:7,rounds:Array.from({length:7},(_,i)=>({day:i+1,available:true,state:i<n?"warEnded":"inWar"}))});
 const run=(wars,asOf,cwlSnapshot)=>computeMemberFormV2(wars,events,{asOf,memberTags:tags,cwlSnapshot});
 const running=run([...november,...december.slice(0,5),normal],"2026-12-10T12:00:00Z",snapshot(5));
 assert.equal(running.latestCwl,"2026-11");
 assert.equal(player(running,tags[0]).combined.attacks,7);
 assert.equal(player(running,tags[1]).combined.attacks,5);
 assert.equal(player(running,tags[1]).cwl.attacks,0);
 const done=run([...november,...december,normal],"2027-01-03T12:00:00Z",snapshot(7));
 assert.equal(done.latestCwl,"2026-12");
 assert.equal(player(done,tags[0]).combined.attacks,0);
 assert.equal(player(done,tags[0]).combined.historical,false);
 assert.equal(player(done,tags[1]).combined.attacks,7);
 assert.equal(player(done,tags[2]).combined.attacks,1);
 assert.equal(player(done,tags[3]).combined.formIndex,null);
});
