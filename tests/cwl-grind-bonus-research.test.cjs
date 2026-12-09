"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const load=()=>import("../cwl-grind-bonus-research.mjs");
const rules=[{metric:"donations",minimum:3000},{metric:"cwStars",minimum:20}];
const bonuses=[{metric:"donations",minimum:4500},{metric:"cwStars",minimum:30},{metric:"raidParticipationPct",minimum:100}];
const evidence=(d=3000,w=20,raid=0)=>({donations:{value:d,coverage:"lower_bound"},cwStars:{value:w,coverage:"lower_bound"},raidParticipationPct:{value:raid,coverage:"complete"}});
test("minimum qualification, one extra domain, multiple extra domains and extreme grind stay capped",async()=>{
 const {proposedGrindTickets:f}=await load();
 for(const [e,t] of [[evidence(),4],[evidence(4500),5],[evidence(4500,30),6],[evidence(9000000,500,100),6],[evidence(2000,500,100),0]]){
  assert.equal(f({rules,bonuses,evidence:e}).tickets,t);
 }
});
test("unknown evidence never earns a speculative bonus or overrides qualification",async()=>{
 const {proposedGrindTickets:f}=await load();
 const e=evidence(4500,20,100);e.raidParticipationPct.coverage="lower_bound";
 assert.equal(f({rules,bonuses,evidence:e}).tickets,5);
 delete e.cwStars;
 assert.equal(f({rules,bonuses,evidence:e}).tickets,0);
 assert.equal(f({rules,bonuses,evidence:evidence(9000,60,100),marks:{organizer:true}}).tickets,0);
});
test("one bonus per independent domain; no trivial bonus, Discord or invalid percentage",async()=>{
 const {proposedGrindTickets:f}=await load();
 const run=bonuses=>f({rules,bonuses,evidence:evidence()});
 assert.throws(()=>run([{metric:"cwStars",minimum:30},{metric:"cwTriples",minimum:10}]),/invalid_bonus_rule/);
 assert.throws(()=>run([{metric:"donations",minimum:3000}]),/bonus_not_above_minimum/);
 assert.throws(()=>run([{metric:"discord",minimum:1}]),/invalid_bonus_rule/);
 assert.throws(()=>run([{metric:"raidParticipationPct",minimum:101}]),/invalid_requirement/);
});
