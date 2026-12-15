const {test}=require("node:test"),assert=require("node:assert/strict");
const now=Date.parse("2026-12-15T12:00Z");
const member=i=>"#PYL"+"0289PYLQGRJCUV"[Math.floor(i/14)]+"0289PYLQGRJCUV"[i%14];
const data={members:new Set(Array.from({length:54},(_,i)=>member(i))),current:new Map()};
const entry=(i,patch={})=>({player_tag:member(i),active:true,observed_at:"2026-12-15T09:00Z",state:"ok",
 summary:{seasonId:"2026-12-14",groupTag:"#PYL",tierId:105000034,mode:"legend_modified",phase:"active",
 totalTrophies:i,attack:{count:i,limit:24},defense:{count:0,limit:24},...patch}});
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
