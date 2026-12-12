"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const load=()=>import("../cwl-activity-campaign.mjs");
test("Inclusive calendar dates and leap days; invalid and reversed dates rejected",async()=>{
 const {activityPeriod,campaignPhase}=await load();
 assert.equal(activityPeriod("2026-12-01","2026-12-31").days,31);
 assert.equal(activityPeriod("2028-02-28","2028-03-01").days,3);
 assert.throws(()=>activityPeriod("2026-02-30","2026-03-01"));
 assert.throws(()=>activityPeriod("2026-12-31","2026-12-01"));
 const c={start:"2026-12-01",end:"2026-12-31"};
 assert.equal(campaignPhase(c,"2026-11-30"),"scheduled");
 assert.equal(campaignPhase(c,"2026-12-31"),"running");
 assert.equal(campaignPhase(c,"2027-01-01"),"review");
 assert.equal(campaignPhase({...c,official:{}},"2027-01-01"),"drawn");
});
test("Preset goals scale to period and planned CWs; ranked and raid opt in",async()=>{
 const {presetTargets}=await load();
 const b=presetTargets("balanced","2026-12-01","2026-12-31");
 const a=presetTargets("active","2026-12-01","2026-12-31");
 const c=presetTargets("challenge","2026-12-01","2026-12-31");
 assert.equal(b.assumptions.normalWars,6);assert.equal(b.assumptions.maximumStars,36);
 assert.deepEqual([b,a,c].map(x=>x.rules.find(r=>r.metric==="cwStars").minimum),[14,21,26]);
 assert.deepEqual([b,a,c].map(x=>x.rules[0].minimum),[3100,3975,5750]);
 assert.ok([b,a,c].every(x=>x.rules.find(r=>r.metric==="cwStars").minimum<x.assumptions.maximumStars));
 const custom=presetTargets("active","2026-12-01","2026-12-31",{normalWars:12,ranked:true,raids:true});
 assert.equal(custom.assumptions.maximumStars,72);
 assert.equal(custom.rules.find(r=>r.metric==="cwStars").minimum,45);
 assert.equal(custom.rules.find(r=>r.metric==="rankedParticipationPct").minimum,80);
 assert.equal(custom.rules.find(r=>r.metric==="raidParticipationPct").minimum,75);
 assert.equal(presetTargets("active","2026-12-01","2026-12-07",{normalWars:0}).rules.some(r=>r.metric==="cwStars"),false);
});
test("Pace is an orientation only and final-day draw is blocked",async()=>{
 const {campaignPreview,activityGoalPace}=await load();
 const c={start:"2026-12-01",end:"2026-12-14",rules:[{metric:"donations",minimum:1400}]};
 const players=[{tag:"#2PYL",evidence:{donations:{value:1400,coverage:"lower_bound"}}}];
 assert.equal(activityGoalPace(c.rules[0],c,"2026-12-07").expected,700);
 assert.equal(campaignPreview(c,players,"2026-12-14").ready,false);
 assert.equal(campaignPreview(c,players,"2026-12-15").ready,true);
 assert.equal(campaignPreview(c,[...players,{tag:"#8PYL",evidence:{donations:{value:500,coverage:"lower_bound"}}}],"2026-12-15").ready,false);
});

test("Christmas Grind calendar counts only whole Raid and Ranked windows; partial events are visible but not eligible",async()=>{
 const {activityCalendar,presetTargets}=await load();
 const c=activityCalendar("2026-12-11","2026-12-24");
 assert.equal(c.raid.full,2);assert.equal(c.ranked.full,1);
 assert.deepEqual(c.raid.windows.filter(x=>x.full).map(x=>[x.start,x.end]),[["2026-12-11","2026-12-14"],["2026-12-18","2026-12-21"]]);
 assert.deepEqual(c.ranked.windows.filter(x=>x.full).map(x=>[x.start,x.end]),[["2026-12-14","2026-12-21"]]);
 assert.equal(c.ranked.partial,2);assert.equal(c.legendI.full,null);assert.equal(c.clanGames.full,0);assert.equal(c.clanGames.partial,1);
 assert.equal(c.confidence,"estimated");
 assert.equal(activityCalendar("2026-12-12","2026-12-13").raid.full,0);
 assert.equal(activityCalendar("2026-12-18","2026-12-20").raid.full,0);
 assert.equal(activityCalendar("2026-12-18","2026-12-21").raid.full,1);
 assert.equal(activityCalendar("2026-12-14","2026-12-20").ranked.full,0);
 assert.equal(activityCalendar("2026-12-14","2026-12-21").ranked.full,1);
 assert.equal(activityCalendar("2026-12-15","2026-12-21").ranked.full,0);
 assert.equal(activityCalendar("2026-12-28","2027-01-04").ranked.full,1);
 assert.equal(activityCalendar("2026-03-27","2026-03-30").raid.full,1);
 assert.equal(presetTargets("active","2026-12-11","2026-12-24").calendar.raid.full,2);
 assert.throws(()=>activityCalendar("2026-12-24","2026-12-11"));
});

test("Raid presets opt in to complete weekends, never estimated participation percentages",async()=>{
 const {presetTargets}=await load();
 const p=presetTargets("active","2026-12-11","2026-12-24",{raidWeekends:true});
 assert.deepEqual(p.rules.filter(r=>r.metric.startsWith("raid")),[{metric:"raidCompletedWeekends",minimum:2}]);
 assert.equal(presetTargets("challenge","2026-12-11","2026-12-24",{raidWeekends:true}).rules.find(r=>r.metric==="raidCompletedWeekends").minimum,2);
 assert.equal(presetTargets("active","2026-12-12","2026-12-13",{raidWeekends:true}).rules.some(r=>r.metric.startsWith("raid")),false);
 assert.equal(presetTargets("active","2026-12-11","2026-12-24").rules.some(r=>r.metric.startsWith("raid")),false);
});

test("recommendations cover alternate CW goals and whole raids without requiring all goals",async()=>{
 const {presetTargets}=await load();
 const p=presetTargets("active","2026-12-11","2026-12-24",{normalWars:4,raidWeekends:true,selectedMetrics:["cwAttacks","raidCompletedWeekends"]});
 assert.deepEqual(p.rules,[{metric:"cwAttacks",minimum:6},{metric:"raidCompletedWeekends",minimum:2}]);
 assert.equal(p.suggestions.cwTriples,3);assert.equal(p.suggestions.cwStars,14);assert.equal(p.suggestions.donations,1800);
 assert.equal(p.suggestions.capitalGold,undefined);assert.equal(p.suggestions.raidAttacks,undefined);
 const zero=presetTargets("active","2026-12-12","2026-12-13",{normalWars:0,raidWeekends:true});
 assert.equal(zero.suggestions.cwAttacks,undefined);assert.equal(zero.suggestions.raidCompletedWeekends,undefined);
});

test("active-cohort calibrated donations and weekend targets scale by period",async()=>{
 const {presetTargets}=await load();
 const ps=["balanced","active","challenge"].map(id=>presetTargets(id,"2026-12-01","2026-12-28",{normalWars:5,raidWeekends:true}));
 assert.deepEqual(ps.map(p=>p.suggestions.donations),[2800,3600,5200]);
 assert.deepEqual(ps.map(p=>p.suggestions.raidCompletedWeekends),[2,3,4]);
 assert.deepEqual(ps.map(p=>p.suggestions.cwAttacks),[6,8,9]);
});

test("All three stages scale daily multiplayer and weekly ranked; Clan Games count whole rounds, not days",async()=>{
 const {presetTargets,activityCalendar}=await load();
 const ids=["balanced","active","challenge"];
 const opts={startTime:"08:00",endTime:"20:00",raidWeekends:true,selectedMetrics:["donations","homeAttacks","homeStars","homeTriples","rankedAttacks","rankedStars","rankedTriples","clanGamesPoints"]};
 const ps=ids.map(id=>presetTargets(id,"2026-12-11","2026-12-28",opts));
 assert.deepEqual(ps.map(p=>p.suggestions.clanGamesPoints),[2000,3000,4000]);
 assert.deepEqual(ps.map(p=>p.bonusSuggestions.clanGamesPoints),[6000,8000,10000]);
 assert.equal(ps[0].assumptions.duration,17.5);
 assert.equal(ps[0].calendar.clanGames.confirmed,true);
 assert.equal(ps[0].calendar.clanGames.full,1);
 for(const key of ["homeAttacks","homeStars","homeTriples","rankedAttacks","rankedStars","rankedTriples"]){
  assert.ok(ps[0].suggestions[key]<ps[1].suggestions[key]);
  assert.ok(ps[1].suggestions[key]<ps[2].suggestions[key]);
  assert.equal(ps[1].rules.filter(x=>x.metric===key).length,1);
 }
 const short=presetTargets("active","2026-12-11","2026-12-14",opts);
 assert.ok(short.suggestions.homeAttacks<ps[1].suggestions.homeAttacks);
 assert.ok(short.suggestions.rankedAttacks<ps[1].suggestions.rankedAttacks);
 assert.equal(short.suggestions.clanGamesPoints,undefined);
 assert.equal(presetTargets("active","2026-12-22","2027-01-28").suggestions.clanGamesPoints,6000);
 assert.equal(activityCalendar("2027-01-22","2027-01-28").clanGames.confirmed,false);
 assert.equal(presetTargets("active","2026-12-11","2026-12-11",{startTime:"08:00",endTime:"20:00"}).assumptions.duration,0.5);
 assert.throws(()=>presetTargets("active","2026-12-11","2026-12-11",{startTime:"20:00",endTime:"08:00"}));
});
test("December multiplier only affects overlapping home days, not unrelated weeks",async()=>{
 const {presetTargets}=await load();
 const event=presetTargets("active","2026-12-11","2026-12-17");
 const other=presetTargets("active","2027-01-11","2027-01-17");
 assert.equal(event.suggestions.homeAttacks,88);
 assert.equal(other.suggestions.homeAttacks,70);
 assert.equal(event.suggestions.rankedAttacks,other.suggestions.rankedAttacks);
});

test("Clan Games and completed raid weekends have no linear pre-event pace",async()=>{
 const {activityGoalPace}=await load();
 for(const metric of ["clanGamesPoints","raidCompletedWeekends"]){const p=activityGoalPace({metric,minimum:4000},{start:"2026-12-11",end:"2026-12-28"},"2026-12-15");assert.equal(p.expected,null);assert.equal(p.perWeek,null);}
});
test("Vienna raid limits, strict boundaries, DST, late confirmation and all presets",async()=>{
 const {raidForecast:f,presetTargets:p}=await load();
 for(const [d,end,t] of [["2026-03-29","2026-03-30","09"],["2026-10-25","2026-10-26","08"]]){
  assert.equal(f(d,end,{endTime:t+":00"}).full,0);
  assert.equal(f(d,end,{endTime:t+":01"}).late,true);
  assert.equal(f(end,end,{startTime:t+":00"}).full,0);
  assert.equal(f(d,end,{byEnd:false}).full,0);
 }
 for(const id of ["balanced","active","challenge"]){
  const r=p(id,"2026-12-12","2026-12-28",{raidWeekends:true});
  assert.equal(r.calendar.raid.full,3);
  assert.ok(r.suggestions.raidCompletedWeekends<=3);
  assert.ok((r.bonusSuggestions.raidCompletedWeekends??0)<=3);
 }
});
