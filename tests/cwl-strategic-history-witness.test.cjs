"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const load=()=>import("../supabase/functions/coc-stats-collector/collector-strategic-history.mjs");
const clanId="own",clanTag="#PYYY",opp="#QPYL",warTag="#8PYL",now=Date.parse("2026-12-01T18:00:00Z"),date="2026-11-03T12:00:00Z",updated="2026-11-05T12:00:00Z",season="2026-11";
const fixture=()=>{
 const abc="0289PYLQGRJCUV",roster=Array.from({length:15},(_,i)=>"#P"+abc[Math.floor(i/13)]+abc[i%13]);
 const war={clan_id:clanId,war_key:"cwl:"+warTag,war_type:"cwl",source:"api",source_clash_tag:null,finalized:true,started_at:date,updated_at:updated,opponent_tag:opp,team_size:15,roster_tags:roster,missed_log_complete:false};
 const attacks=roster.map(t=>({clan_id:clanId,war_key:war.war_key,attacker_tag:t,defender_tag:t,attacker_th:18,defender_th:18,stars:3,destruction:100,attack_order:1,created_at:updated}));
 const groups=[{clan_id:clanId,season,clan_tag:clanTag,updated_at:updated,group_json:{season,clanTag,rounds:[{day:1,matches:[{available:true,state:"warEnded",warTag,teamSize:15,clan:{tag:clanTag,attacks:15},opponent:{tag:opp}}]}]}}];
 const lineups=[{clan_id:clanId,season,day:1,war_tag:warTag,state:"warEnded",team_size:15,updated_at:updated,lineup_json:{members:roster.map(tag=>({tag,townHallLevel:18,attacks:[{stars:3,destructionPercentage:100}]}))}}];
 return {clanId,clanTag,wars:[war],attacks,missedEvents:[],groups,lineups,asOf:now};
};
test("archive witness admits exact legacy CWL, never wrong non-null tag or unverifiable data",async()=>{
 const {selectVerifiedStrategicHistory}=await load(),x=fixture(),before=JSON.stringify(x),r=selectVerifiedStrategicHistory(x);
 assert.equal(r.wars.length,1);assert.equal(r.attacks.length,15);assert.equal(r.wars[0].source_clash_tag,clanTag);assert.equal(JSON.stringify(x),before);
 for(const patch of [{groups:[]},{lineups:[]},{attacks:x.attacks.slice(1)},{attacks:x.attacks.map((a,i)=>i? a:{...a,stars:2})},{wars:[{...x.wars[0],source_clash_tag:opp}]},{wars:[{...x.wars[0],war_type:"normal"}]}])assert.equal(selectVerifiedStrategicHistory({...x,...patch}).wars.length,0);
 assert.throws(()=>selectVerifiedStrategicHistory({...x,groups:[{...x.groups[0],clan_id:"foreign"}]}),/history_scope/);
});
test("duplicate complete import augments only exact witnessed API war, never adds attacks",async()=>{
 const {selectVerifiedStrategicHistory}=await load(),x=fixture(),w={...x.wars[0],war_key:"cp:1",source:"import",missed_log_complete:true};
 x.wars.push(w);x.attacks.push(...x.attacks.map(a=>({...a,war_key:w.war_key})));
 let r=selectVerifiedStrategicHistory(x);assert.equal(r.wars.length,1);assert.equal(r.attacks.length,15);assert.equal(r.wars[0].missed_log_complete,true);
 x.groups=[];r=selectVerifiedStrategicHistory(x);assert.equal(r.wars.length,0);
});

test("legacy witness cannot use attack rows from after the calculation cutoff",async()=>{
 const {selectVerifiedStrategicHistory}=await load(),x=fixture();
 const later=x.attacks.map((a,i)=>i===0?{...a,created_at:new Date(now+1).toISOString()}:a);
 const missing=selectVerifiedStrategicHistory({...x,attacks:later});
 assert.equal(missing.wars.length,0);assert.equal(missing.attacks.length,0);
 const visible=selectVerifiedStrategicHistory({...x,attacks:later,asOf:now+1});
 assert.equal(visible.wars.length,1);assert.equal(visible.attacks.length,15);
});

test("roster-only completed archive corroborates all API attacks using exact identity and official totals",async()=>{
 const {selectVerifiedStrategicHistory}=await load(),x=fixture();
 const side=x.groups[0].group_json.rounds[0].matches[0].clan;
 Object.assign(side,{stars:44,destructionPercentage:99.67});
 for(const m of x.lineups[0].lineup_json.members)m.attacks=[];
 x.attacks=x.attacks.map((a,i)=>({...a,attack_order:2*i+1,stars:i===0?2:3,destruction:i===0?95:100}));
 const before=JSON.stringify(x),r=selectVerifiedStrategicHistory(x);
 assert.equal(r.wars.length,1);assert.equal(r.attacks.length,15);assert.equal(JSON.stringify(x),before);
 for(const mutate of [
  y=>{y.groups[0].group_json.rounds[0].matches[0].clan.stars=43},
  y=>{y.groups[0].group_json.rounds[0].matches[0].clan.destructionPercentage=99.68},
  y=>{y.attacks[0].attacker_th=19},
  y=>{y.attacks[0].attack_order=y.attacks[1].attack_order},
  y=>{y.attacks[0].attacker_tag=y.attacks[1].attacker_tag},
  y=>{y.attacks.pop()},
  y=>{y.lineups[0].lineup_json.members[0].attacks=[{stars:2,destructionPercentage:95}]},
  y=>{y.wars[0].source_clash_tag=opp},
  y=>{y.wars[0].source="import"},
  y=>{y.attacks[0].created_at=new Date(now+1).toISOString()},
  y=>{y.lineups[0].lineup_json.members[0].townHallLevel=19},
  y=>{y.groups[0].group_json.rounds[0].matches[0].opponent.tag="#PYLG"},
  y=>{delete y.groups[0].group_json.rounds[0].matches[0].clan.destructionPercentage}
 ]){
  const y=JSON.parse(before);mutate(y);
  assert.equal(selectVerifiedStrategicHistory(y).wars.length,0);
 }
});
