"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../cloud-sync.mjs"),"utf8");
const visible=vm.runInNewContext(source.slice(source.indexOf("function visibleUrgentRepair("),source.indexOf("function strategicContext(display=false)"))+"\nvisibleUrgentRepair");
function fixture(){
 const lineup=Array.from({length:15},(_,i)=>"p"+i),members=[...lineup,"p15"].map(id=>({id,name:id})),now=100000;
 const round={day:1,available:true,state:"preparation",warTag:"#PQQ"};
 const lastChange={observedAt:now-1000,added:["p0"],removed:["p15"],explanation:{minimumSwaps:1,requiredRemovals:[{id:"p15",reason:"out"}],requiredAdditions:[],otherNecessarySwaps:0}};
 const published={source:"collector",clanId:"c",clanTag:"#P02",season:"2026-12",ruleKey:"rules",observedAt:now-500,observedRounds:[round],plan:[{day:1,lineup}],urgentRepair:{version:1,cycleId:"cy",day:1,warTag:"#PQQ",startAt:now+60000,ruleKey:"rules",referenceRevision:5,referenceObservedAt:now-500,lineup,lastChange}};
 return {published,profile:{config:{slots:15,days:5},members,cwlLive:{rounds:[round]}},plan:[{day:1,lineup,locked:false}],cycleId:"cy",revision:5,clanId:"c",tag:"#P02",season:"2026-12",now,ruleKey:"rules"};
}
test("emergency explanation is bound to the current authorized published preparation and lineup",()=>{
 const x=fixture();assert.equal(visible(x).lastChange,x.published.urgentRepair.lastChange);
 for(const mutate of [s=>s.clanId="foreign",s=>s.cycleId="other",s=>s.revision++,s=>s.ruleKey="new",s=>s.now=s.published.urgentRepair.startAt,s=>s.plan[0].locked=true,s=>s.profile.cwlLive.rounds=[{available:true,state:"inWar",warTag:"#PQQ"}],s=>s.plan[0].lineup=[...s.plan[0].lineup.slice(1),"p15"]]){
  const y=fixture();mutate(y);assert.equal(visible(y),null);
 }
 const malformed=fixture();malformed.published.urgentRepair.lastChange.explanation.minimumSwaps=3;
 assert.equal(visible(malformed).lastChange,null);
});
