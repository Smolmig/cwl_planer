const test=require("node:test");
const assert=require("node:assert/strict");
const modulePromise=import("../supabase/functions/coc-stats-collector/collector-normal-war-report.mjs");
const now=Date.parse("2026-11-21T11:00:00Z");
const opts={now};
function fixture(){
 const make=(prefix)=>["P","Y","Q","G","R"].map((suffix,i)=>({tag:"#"+prefix+"2"+suffix,name:prefix+" "+(i+1),mapPosition:i+1,townhallLevel:18,attacks:[]}));
 const own=make("P"),enemy=make("Q");
 const attack=(a,b,order,stars,destructionPercentage)=>({attackerTag:a.tag,defenderTag:b.tag,order,stars,destructionPercentage,duration:120});
 own[0].attacks=[attack(own[0],enemy[0],1,2,80),attack(own[0],enemy[0],3,3,100)];
 enemy[0].attacks=[attack(enemy[0],own[0],2,3,100)];
 return {state:"warEnded",teamSize:5,attacksPerMember:2,startTime:"20261120T100000.000Z",endTime:"20261121T100000.000Z",clan:{tag:"#PYP",name:"Own",stars:3,destructionPercentage:20,attacks:2,members:own},opponent:{tag:"#PYQ",name:"Enemy",stars:3,destructionPercentage:19.5,attacks:1,members:enemy}};
}
test("complete normal report preserves both rosters, attacks and missed slots",async()=>{
 const {buildFinalNormalWarReport:build}=await modulePromise,raw=fixture(),before=structuredClone(raw),report=build(raw,"#PYP",opts);
 assert.equal(report.result,"win");assert.equal(report.complete,true);assert.equal(report.war_key,"normal:"+raw.startTime+":#PYQ");
 assert.equal(report.clan.members.length,5);assert.equal(report.opponent.members.length,5);
 assert.deepEqual(report.clan.members[0].attacks.map(a=>a.order),[1,3]);
 assert.equal(report.clan.members[0].missed,0);assert.equal(report.opponent.members[0].missed,1);
 assert.equal(report.opponent.members[1].missed,2);assert.equal(report.opponent.destructionPercentage,19.5);
 assert.deepEqual(raw,before);
 const reversed={...raw,clan:raw.opponent,opponent:raw.clan};
 assert.deepEqual(build(reversed,"#PYP",opts),report);
 assert.equal(build(raw,"#PYQ",opts).result,"loss");
 raw.opponent.destructionPercentage=20;assert.equal(build(raw,"#PYP",opts).result,"draw");
});
test("only settled final two-attack wars qualify",async()=>{
 const {buildFinalNormalWarReport:build}=await modulePromise;
 for(const patch of [{state:"inWar"},{state:"preparation"},{attacksPerMember:undefined},{attacksPerMember:1},{type:"cwl"},{type:"league"},{type:"friendly"}]){
  assert.equal(build({...fixture(),...patch},"#PYP",opts),null);
 }
 assert.equal(build(fixture(),"#PYP",{now:Date.parse("2026-11-21T10:00:30Z")}),null);
});
test("complete zero-attack war is not confused with an incomplete log",async()=>{
 const {buildFinalNormalWarReport:build}=await modulePromise,raw=fixture();
 for(const side of [raw.clan,raw.opponent]){side.stars=0;side.attacks=0;side.destructionPercentage=0;for(const m of side.members)delete m.attacks;}
 const result=build(raw,"#PYP",opts);assert.equal(result.result,"draw");
 assert.equal(result.clan.members.reduce((n,m)=>n+m.missed,0),10);
});
test("missing or contradictory evidence rejects full archive",async()=>{
 const {buildFinalNormalWarReport:build}=await modulePromise;
 for(const [label,mutate] of [
 ["missing roster",r=>r.opponent.members.pop()],
 ["missing counter",r=>delete r.opponent.attacks],
 ["counter mismatch",r=>r.opponent.attacks=2],
 ["missing attack",r=>r.opponent.members[0].attacks=[]],
 ["duplicate order",r=>r.opponent.members[0].attacks[0].order=1],
 ["order gap",r=>r.clan.members[0].attacks[1].order=4],
 ["unknown target",r=>r.opponent.members[0].attacks[0].defenderTag="#YYY"],
 ["wrong attacker",r=>r.opponent.members[0].attacks[0].attackerTag="#YYY"],
 ["missing RH",r=>delete r.opponent.members[0].townhallLevel],
 ["duplicate position",r=>r.opponent.members[1].mapPosition=1],
 ["wrong stars",r=>r.opponent.stars=4],
 ["missing destruction",r=>delete r.opponent.destructionPercentage]
 ]){const raw=fixture();mutate(raw);assert.throws(()=>build(raw,"#PYP",opts),undefined,label);}
});
