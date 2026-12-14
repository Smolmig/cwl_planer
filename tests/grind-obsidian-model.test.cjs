"use strict";const {test}=require("node:test"),assert=require("node:assert/strict");
test("Obsidian uses actual authoritative tickets, AND categories, required/manual gates and unknown values",async()=>{
 const {grindObsidianModel}=await import("../grind-obsidian-model.mjs");
 const rules=[{metric:"donations",minimum:100},{metric:"cwAttacks",minimum:4},{metric:"cwTriples",minimum:2},{metric:"raidCompletedWeekends",minimum:3},{metric:"discord",minimum:true}];
 const checks=rules.map(r=>({...r,value:r.metric==="discord"?null:r.metric==="cwTriples"?1:r.metric==="raidCompletedWeekends"?null:r.minimum,status:r.metric==="cwTriples"?"unmet":["raidCompletedWeekends","discord"].includes(r.metric)?"unknown":"met"}));
 const snapshot={title:"Test",start:"2026-12-10",end:"2027-01-06",refreshedAt:"2026-12-10T12:00:00Z",rules,
 qualificationPolicy:{requiredCategories:["donations"],minimumOptionalCategories:1,bonus:{baseTickets:4,cap:2,extraCategories:true,performance:[]}},
 onePerPerson:true,totalTickets:5,participants:[
 {id:"a",name:"One",status:"unknown",tickets:0,checks},
 {id:"b",name:"Two",status:"qualified",tickets:0,checks:checks.map(c=>({...c,status:"met",value:c.minimum})),qualification:{baseTickets:4,bonusTickets:2}},
 {id:"c",name:"Three",status:"qualified",tickets:5,checks:checks.map(c=>({...c,status:"met",value:c.minimum})),qualification:{baseTickets:4,bonusTickets:1,bonusPending:true}}
 ]};
 assert.equal(grindObsidianModel({...snapshot,raidByEnd:true}).raidByEnd,true);
 const m=grindObsidianModel(snapshot);assert.equal(m.raidByEnd,false);assert.equal(m.categories.length,3);assert.equal(m.threshold,2);assert.equal(m.maximumTickets,6);assert.equal(m.totalTickets,5);assert.equal(m.qualifiedCount,2);
 const [one,two,three]=m.players;assert.equal(one.met,1);assert.equal(one.groups.find(g=>g.category==="wars").status,"unmet");assert.equal(one.goals.find(g=>g.metric==="raidCompletedWeekends").valueText,"–");assert.equal(one.mandatoryOpen,true);
 assert.equal(two.qualified,true);assert.equal(two.poolExcluded,true);assert.equal(two.tickets,0);assert.equal(two.base,0);assert.equal(three.tickets,5);assert.equal(three.bonusPending,true);
});

test("Goal mode counts distinct home goals while legacy groups remain unchanged",async()=>{
 const {grindObsidianModel}=await import("../grind-obsidian-model.mjs");
 const rules=[["donations",100],["homeAttacks",1],["homeStars",1],["homeTriples",1],["rankedAttacks",60],["rankedStars",120]].map(([metric,minimum])=>({metric,minimum}));
 const checks=rules.map((r,i)=>({...r,value:[0,1,3,1,null,null][i],status:i>=1&&i<=3?"met":"unknown"}));
 const x={title:"Example",rules,qualificationPolicy:{unit:"goal",requiredCategories:[],minimumOptionalCategories:4},participants:[{id:"a",name:"Example",status:"unknown",tickets:0,checks}],totalTickets:0};
 const m=grindObsidianModel(x);assert.equal(m.players[0].met,3);assert.equal(m.players[0].categoryCount,6);assert.equal(m.players[0].unitName,"Ziele");assert.equal(m.players[0].remainingOptional,1);
 assert.equal(m.totalTickets,0);assert.equal(m.ruleSummary,"4 von 6 Ziele");
 const legacy=grindObsidianModel({...x,qualificationPolicy:{requiredCategories:[],minimumOptionalCategories:2}});assert.equal(legacy.players[0].met,1);assert.equal(legacy.players[0].categoryCount,3);
});


test("Performance bonus advances only after the authoritative base goal is met; tickets remain authoritative",async()=>{
 const {grindObsidianModel}=await import("../grind-obsidian-model.mjs");
 const rules=[{metric:"donations",minimum:2000}];
 const snapshot={title:"Test",rules,totalTickets:1,qualificationPolicy:{requiredCategories:[],minimumOptionalCategories:1,bonus:{baseTickets:1,cap:1,extraCategories:false,performance:[{metric:"donations",minimum:3000}]}},participants:[
 ...[[1800,"unmet",0],[2000,"met",0],[2500,"met",1],[3500,"met",0],[3500,"unknown",0],[null,"unknown",0]].map(([value,status,tickets],i)=>({id:String(i),name:String(i),status:status==="met"?"qualified":status,tickets,checks:[{...rules[0],value,status}]}))]};
 const p=grindObsidianModel(snapshot).players;const g=p.map(x=>x.goals[0]);
 assert.deepEqual(g.map(x=>x.target),[2000,3000,3000,3000,2000,2000]);
 assert.deepEqual(g.map(x=>x.bonusStage),[false,true,true,true,false,false]);
 assert.deepEqual(g.map(x=>x.milestoneReached),[false,false,false,true,false,false]);
 assert.equal(g[2].met,true);assert.equal(g[2].ratio,2500/3000);assert.equal(g[3].value,3500);assert.equal(g[3].ratio,1);assert.equal(p[3].tickets,0);assert.equal(p[2].tickets,1);
 assert.equal(p[2].groups[0].status,"met");assert.equal(p[2].met,1);
 const noBonus=grindObsidianModel({...snapshot,qualificationPolicy:null}).players[3].goals[0];assert.equal(noBonus.target,2000);assert.equal(noBonus.bonusStage,false);
});

test('Required goal remains distinct from optional threshold; organizer marker does not award tickets',async()=>{const {grindObsidianModel}=await import('../grind-obsidian-model.mjs');const rules=[{metric:'homeAttacks',minimum:205},{metric:'donations',minimum:2225},{metric:'cwStars',minimum:19}];const checks=rules.map((r,i)=>({...r,value:i? r.minimum:0,status:i?'met':'unknown'}));const m=grindObsidianModel({rules,qualificationPolicy:{unit:'goal',requiredCategories:['homeAttacks'],minimumOptionalCategories:1},participants:[{id:'p',name:'P',status:'excluded',organizer:true,tickets:0,checks}],totalTickets:0});const p=m.players[0];assert.equal(p.requiredMet,0);assert.equal(p.optionalMet,2);assert.equal(p.mandatoryOpen,true);assert.equal(p.organizer,true);assert.equal(p.tickets,0);assert.equal(p.goals[0].required,true);assert.equal(p.goals[1].required,false);assert.equal(m.rules[0].required,true);});

test("Christmas qualification needs the mandatory home goal even with four optional successes; extra-choice bonus requires spare choices",async()=>{
 const {grindObsidianModel}=await import("../grind-obsidian-model.mjs");
 const {qualificationText}=await import("../grind-obsidian-components.mjs");
 const rules=[["homeAttacks",205],["donations",2225],["cwStars",19],["raidCompletedWeekends",3],["rankedAttacks",25],["clanGamesPoints",4000]].map(([metric,minimum])=>({metric,minimum}));
 const checks=rules.map((r,i)=>({...r,value:i>=1&&i<=4?r.minimum:0,status:i>=1&&i<=4?"met":"unknown"}));
 const policy={unit:"goal",requiredCategories:["homeAttacks"],minimumOptionalCategories:3,bonus:{baseTickets:4,cap:2,extraCategories:true,performance:[]}};
 const input={title:"Fixture",rules,qualificationPolicy:policy,participants:[{id:"p",name:"P",status:"unknown",tickets:0,checks}],totalTickets:0};
 const m=grindObsidianModel(input);const p=m.players[0];assert.equal(m.extraChoiceBonus,true);assert.equal(p.mandatoryOpen,true);assert.equal(p.qualified,false);assert.equal(p.tickets,0);assert.equal(qualificationText(p),"0/1 Pflicht · 3/3 benötigte Wahlziele · 1 zusätzlich");
 assert.equal(grindObsidianModel({...input,qualificationPolicy:{...policy,minimumOptionalCategories:5}}).extraChoiceBonus,false);
 const only=grindObsidianModel({...input,qualificationPolicy:{...policy,requiredCategories:rules.map(r=>r.metric),minimumOptionalCategories:0}}).players[0];assert.doesNotMatch(qualificationText(only),/0\/0/);
});

test("Live goals update progress without manufacturing tickets",async()=>{
 const {grindObsidianModel}=await import("../grind-obsidian-model.mjs");
 const rules=[{metric:"cwStars",minimum:3},{metric:"raidCompletedWeekends",minimum:1}];
 const snapshot={rules,totalTickets:0,participants:[{id:"a",name:"Test",status:"unknown",tickets:0,checks:rules.map(r=>({...r,status:"unknown",value:0}))}],
 live:{players:{a:{cwStars:3,raidCompletedWeekends:{attacks:6,limit:6,inside:false}}}}};
 const [p]=grindObsidianModel(snapshot).players;
 assert.match(p.goals[0].live,/Live/);assert.equal(p.goals[0].ratio,1);assert.match(p.goals[1].live,/6 \/ 6.*außerhalb/);
 assert.equal(p.met,1);assert.equal(p.tickets,0);assert.equal(p.qualified,false);
});

test("Live raid limit corrections, CW totals, bonus and confirmed handoff use a single projection",async()=>{
 const {grindObsidianModel}=await import("../grind-obsidian-model.mjs");
 const rules=[["raidCompletedWeekends",3],["cwStars",19],["cwTriples",3],["cwAttacks",5],["clanGamesPoints",4000]].map(([metric,minimum])=>({metric,minimum}));
 const policy={unit:"goal",requiredCategories:["cwStars"],minimumOptionalCategories:2,bonus:{cap:2,baseTickets:4,performance:[{metric:"cwStars",minimum:24},{metric:"clanGamesPoints",minimum:10000}]}};
 const values=[null,16,2,4,4000];
 const view=(attacks,limit,points=values,closed=false)=>{
  const checks=rules.map((r,i)=>({...r,value:points[i],status:points[i]>=r.minimum?"met":"unknown"}));
  const live=attacks===null?null:{players:{a:{raidCompletedWeekends:{attacks,limit,inside:true},cwStars:3,cwTriples:1,cwAttacks:1,clanGamesPoints:99999}}};
  return grindObsidianModel({rules,qualificationPolicy:policy,closedAt:closed?"closed":null,live,totalTickets:0,participants:[{id:"a",checks,tickets:0,status:"unknown"}]}).players[0];
 };
 const p=view(5,5);
 assert.deepEqual(p.goals.map(g=>g.value),[1,19,3,5,4000]);
 assert.deepEqual(p.goals.map(g=>g.confirmed),values);
 assert.deepEqual(p.goals.map(g=>g.ratio),[1/3,19/24,1,1,.4]);
 assert.equal(p.requiredMet,1);assert.equal(p.optionalMet,3);
 assert.equal(p.qualified,false);assert.equal(p.tickets,0);assert.equal(p.liveMet,true);
 assert.equal(view(5,6).goals[0].ratio,0);
 assert.equal(view(6,6).goals[0].value,1);
 assert.equal(view(6,5).goals[0].value,null);
 assert.equal(view(6,6,[2,21,2,4,10000]).goals.every(g=>g.milestoneReached),true);
 assert.deepEqual(view(6,6,values,true).goals.map(g=>g.value),values);
 const final=view(null,null,[1,19,3,5,4000]);
 assert.deepEqual(final.goals.map(g=>g.value),p.goals.map(g=>g.value));
 assert.equal(final.liveMet,false);
 assert.equal(view(6,6,[null,16,2,4,null]).goals[4].value,null);
});

test("Finalization uses exact Vienna bounds and frozen server receipts, not an automatic draw",async()=>{
 const {grindEventPhase,grindObsidianModel}=await import("../grind-obsidian-model.mjs");
 const start="2026-12-11T11:00:00Z",end="2026-12-28T19:00:00Z",at=Date.parse;
 const rules=[{metric:"homeAttacks",minimum:150},{metric:"cwStars",minimum:19}];
 const x={startAt:start,endAt:end,rules,totalTickets:0,participants:[{id:"a",name:"A",status:"unknown",tickets:0,checks:[{...rules[0],value:87,status:"unknown"},{...rules[1],value:16,status:"unknown"}]}],live:{players:{a:{cwStars:3}}}};
 assert.equal(grindEventPhase(x,at(start)-1),"planned");
 assert.equal(grindEventPhase(x,at(start)),"active");
 assert.equal(grindObsidianModel(x,at(end)-1).players[0].goals[1].value,19);
 const ended=grindObsidianModel(x,at(end));assert.equal(ended.phase,"review");assert.equal(ended.finalSnapshot,false);
 assert.equal(ended.players[0].goals[1].value,16);assert.equal(ended.totalTickets,0);assert.equal(ended.homeWins,87);
 assert.equal(grindEventPhase({start:"2026-12-11",end:"2026-12-28"},at("2026-12-28T22:59:59Z")),"active");
 assert.equal(grindEventPhase({start:"2026-12-11",end:"2026-12-28"},at("2026-12-28T23:00:00Z")),"review");
 const drawn={...x,official:{},prizeStatus:"confirmed"};
 assert.equal(grindObsidianModel(drawn,at(end)).finalSnapshot,true);assert.equal(grindEventPhase(drawn,at(end)),"drawn");
 assert.equal(grindEventPhase({...drawn,prizeHandedAt:"2026-12-29T12:00:00Z"},at(end)),"closed");
 assert.equal(grindEventPhase({...drawn,prizeStatus:"unawarded"},at(end)),"closed");
 assert.equal(grindEventPhase({...x,closedAt:"2026-12-29T12:00:00Z"},at(end)),"closed");
});

test("Duplicate names are normalized and searching by game tag preserves the event-scoped identity",async()=>{
 const {grindObsidianModel,matchesGrindPlayer}=await import("../grind-obsidian-model.mjs");
 const p=(id,name,playerTag)=>({id,name,playerTag,checks:[],status:"unknown",tickets:0});
 const model=grindObsidianModel({rules:[],totalTickets:0,participants:[p("a","David","#2Y00JYRVC"),p("b","david ","#G2L8U0202"),p("c","Davidroehl21","#CQ0C9JQL"),p("d","Legacy",null)]});
 assert.deepEqual(model.players.map(p=>p.duplicateName),[true,true,false,false]);
 assert.deepEqual(model.players.filter(p=>matchesGrindPlayer(p,"david")).map(p=>p.id),["a","b","c"]);
 assert.deepEqual(model.players.filter(p=>matchesGrindPlayer(p," #g2l8u0202 ")).map(p=>p.id),["b"]);
 assert.deepEqual(model.players.filter(p=>matchesGrindPlayer(p,"2y00jyrvc")).map(p=>p.id),["a"]);
 assert.equal(matchesGrindPlayer(model.players[3],"#"),false);
 assert.equal(model.players[3].playerTag,null);
});
