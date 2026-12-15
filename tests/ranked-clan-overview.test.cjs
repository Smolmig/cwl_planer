const {test}=require("node:test"),assert=require("node:assert/strict");
const now=Date.parse("2026-12-15T12:00Z");
const member=i=>"#PYL"+"0289PYLQGRJCUV"[Math.floor(i/14)]+"0289PYLQGRJCUV"[i%14];
const data={members:new Set(Array.from({length:54},(_,i)=>member(i))),current:new Map()};
const entry=(i,patch={})=>({player_tag:member(i),active:true,observed_at:"2026-12-15T09:00Z",state:"ok",
 summary:{seasonId:"2026-12-14",groupTag:"#PYL",tierId:105000034,mode:"legend_modified",phase:"active",
 totalTrophies:i,attack:{count:Math.min(i,24),limit:24},defense:{count:0,limit:24},...patch}});
const lib=()=>import("../cwl-stats-analysis.mjs");
test("Current cohort requires active API evidence, unique current members and an unexpired season",async()=>{
 const {currentRanked}=await lib();
 const rows=Array.from({length:52},(_,i)=>entry(i));
 const m=currentRanked([...rows,entry(1),entry(52,{phase:"finished"}),entry(55),entry(53,{seasonId:"2026-12-07"})],data,now);
 const coverage=currentRanked([entry(0),entry(1,{attack:{count:null}}),{...entry(2),active:false}],data,now);
 assert.equal(coverage.total,2);
 assert.equal(coverage.attackUnknown,1);
 assert.equal(coverage.attacking,0);
 assert.equal(coverage.distribution[0].name,"Legenden-Liga III");
 assert.equal(m.total,52);assert.equal(m.attacking,51);assert.equal(m.distribution.length,1);
 assert.equal(currentRanked(rows,data,now+7*86400000),null);
 assert.equal(currentRanked([entry(0),entry(0,{groupTag:"#Q2"})],data,now),null);
 assert.equal(currentRanked([entry(1,{attack:{count:1}})],data,now).groups.length,0);
 assert.equal(currentRanked([entry(1),entry(2,{defense:{count:1}})],data,now).leader,null);
});
test("No cross-mode ranking, invented tier order, tied winner or credit as a defense",async()=>{
 const {currentRanked,rankedSamples}=await lib();
 const pick=(...r)=>currentRanked(r,data,now).leader;
 const top={tierId:105000036,mode:"legend1"};
 assert.equal(pick(entry(3),entry(1,top),entry(2,top)).player_tag,member(2));
 assert.equal(pick(entry(1),entry(2,{totalTrophies:1})),null);
 assert.equal(pick(entry(1),entry(2),entry(3,{tierId:99})),null);
 assert.equal(pick(entry(1),entry(2,{mode:"legend1"})),null);
 const players=[1,9].map(n=>({row:entry(n,{attack:{count:n,tripleRate:n===1?1:3/9,tripleSamples:n,starSamples:1,averageStars:2},
  defense:{creditEntries:3,count:0,destructionSamples:0}})}));
 assert.deepEqual(rankedSamples(players,"attack").rate,{n:10,value:0.4});
 assert.equal(rankedSamples(players,"attack").stars.n,2);
 assert.equal(rankedSamples(players,"defense").destruction.value,null);
});
test("One advertised completed week, separate roster and evidence, no guessed limits",async()=>{
 const {currentRanked,completedRanked,priorSeason,rankedSamples}=await lib();
 const current=currentRanked([entry(0,{attack:{count:0,limit:null}}),entry(1,{tierId:105000030,mode:"ranked"})],data,now);
 const key="2026-12-07";
 assert.equal(current.highest,"Legenden-Liga III");
 assert.equal(current.groups.length,0);
 assert.equal(priorSeason(current,["2026-12-14","2026-12-15","2026-11-30",key,"bad"]),key);
 assert.equal(priorSeason(currentRanked([entry(1),entry(2)],data,now),[key]),key);
 const side=count=>({count,limit:24,averageStars:2,starSamples:count});
 const end=i=>({...entry(i,{phase:"finished",seasonId:key,attack:side(i?23:24),defense:side(i<3?21:22)}),active:false});
 const rows=Array.from({length:10},(_,i)=>end(i));
 const previous=completedRanked([...rows,end(1),end(55),{...end(10),active:true},
   {...end(11),observed_at:"2026-12-12T00:00Z"}],data,key,now);
 assert.equal(previous.total,10);
 assert.equal(previous.leader.player_tag,member(9));
 const players=previous.groups[0].players;
 assert.equal(rankedSamples(players,"attack").stars.n,231);
 assert.equal(rankedSamples(players,"defense").stars.n,217);
 assert.equal(completedRanked([],data,key,now),null);
 assert.equal(completedRanked(rows,data,"2026-11-30",now),null);
 assert.equal(completedRanked(rows,data,key,now-7*86400000),null);
 rows[0].summary.attack.limit=23;
 assert.equal(completedRanked(rows,data,key,now).leader,null);
});
test("Regular tiers have no implicit ordering. Ties remain candidates within one cohort",async()=>{
 const {currentRanked,bestResults}=await lib();
 const regular={mode:"ranked",tierId:105000030};
 const model=currentRanked([entry(1,regular),entry(2,{...regular,totalTrophies:1}),
  entry(3,{...regular,tierId:105000033})],data,now);
 assert.equal(model.highest,undefined);
 assert.equal(model.leader,null);
 assert.equal(bestResults(model.groups[0]).length,2);
});
test("Overview describes observed battles at unknown limits without granting comparison eligibility",async()=>{
 const {currentRanked,overviewPerformance,rankedSamples}=await lib();
 const side=(count,triples,limit)=>({count,limit,tripleRate:triples/count,tripleSamples:count});
 const model=currentRanked([
  entry(1,{attack:side(2,1,null)}),entry(2,{attack:side(1,1,null)}),
  entry(3,{attack:side(2,0,12)}),entry(4,{mode:"legend1",attack:side(2,0,null)}),
  entry(5,{tierId:105000036,mode:"legend1",attack:side(1,1,null)}),
  entry(6,{tierId:105000036,mode:"legend1",attack:side(1,1,null),seasonId:"2026-12-07"}),
 ],data,now);
 assert.equal(model.groups.length,0);
 const groups=overviewPerformance(model);
 assert.equal(groups.length,4);
 assert.deepEqual(rankedSamples(groups[0].players,"attack").rate,{n:3,value:2/3});
 assert.equal(rankedSamples(groups[0].players,"defense").rate.value,null);
 assert.deepEqual(overviewPerformance(currentRanked([entry(1)],data,now)),[]);
 assert.equal(overviewPerformance(currentRanked([entry(1,{attack:side(2,1,null)})],data,now)).length,1);
});
test("Honor requires a completed comparable result without unresolved competition",async()=>{
 const {completedHonor,priorSeason}=await lib();
 const key="2026-12-07";
 const end=(i,summary={})=>({...entry(i,{phase:"finished",seasonId:key,placement:i+1,...summary}),active:false});
 assert.equal(completedHonor([end(1),end(2)],data,key,now).row.player_tag,member(2));
 assert.equal(completedHonor([end(1),end(2,{totalTrophies:1})],data,key,now).row,undefined);
 assert.equal(completedHonor([end(1),end(2,{phase:"previous"})],data,key,now).pending,true);
 assert.equal(completedHonor([end(1,{tierId:105000036,mode:"legend1"}),end(2)],data,key,now).row.player_tag,member(1));
 assert.equal(completedHonor([end(1,{placement:null})],data,key,now).row,undefined);
 assert.equal(completedHonor([end(1,{tierId:105000030,mode:"ranked"}),end(2,{tierId:105000031,mode:"ranked"})],data,key,now).row,undefined);
 assert.equal(priorSeason(null,["2026-12-14",key],now),key);
});

test("Completed overview distinguishes verified zero battles from missing historical data",async()=>{
 const {rankedSamples,rankedSampleGap}=await lib();
 const gap=(...sides)=>{
   const players=sides.map((defense,i)=>({row:entry(i,{defense})}));
   return rankedSampleGap(rankedSamples(players,"defense"),players.length);
 };
 const zero={count:0,tripleSamples:0,starSamples:0,destructionSamples:0,creditEntries:3};
 const full={count:2,tripleSamples:2,tripleRate:0.5,starSamples:2,averageStars:2,destructionSamples:2,averageDestruction:90};
 assert.equal(gap(zero,zero),false);
 assert.equal(gap(zero,full),false);
 assert.equal(gap(zero,{count:null}),true);
 assert.equal(gap({...full,destructionSamples:1}),true);
 assert.equal(gap({...full,tripleRate:null}),true);
});
