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
 const m=grindObsidianModel(snapshot);assert.equal(m.categories.length,3);assert.equal(m.threshold,2);assert.equal(m.maximumTickets,6);assert.equal(m.totalTickets,5);assert.equal(m.qualifiedCount,2);
 const [one,two,three]=m.players;assert.equal(one.met,1);assert.equal(one.groups.find(g=>g.category==="wars").status,"unmet");assert.equal(one.goals.find(g=>g.metric==="raidCompletedWeekends").valueText,"–");assert.equal(one.mandatoryOpen,true);
 assert.equal(two.qualified,true);assert.equal(two.poolExcluded,true);assert.equal(two.tickets,0);assert.equal(two.base,0);assert.equal(three.tickets,5);assert.equal(three.bonusPending,true);
});
