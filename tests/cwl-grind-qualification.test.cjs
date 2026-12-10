"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const load=()=>import("../cwl-grind-qualification.mjs");
const rules=[{metric:"discord",minimum:true},{metric:"donations",minimum:2000},{metric:"cwStars",minimum:18},{metric:"raidAttacks",minimum:6},{metric:"capitalGold",minimum:10000},{metric:"homeAttacks",minimum:50}];
const lower=value=>({value,coverage:"lower_bound"}),complete=value=>({value,coverage:"complete"});
const evidence={donations:lower(2000),cwStars:lower(18),raidAttacks:lower(6),capitalGold:lower(10000),homeAttacks:lower(50)};
const policy={requiredCategories:[],minimumOptionalCategories:3};
test("Choice categories count a domain once and manual requirements stay mandatory",async()=>{
 const {evaluateGrindQualification:f}=await load();
 const e={...evidence,homeAttacks:undefined,cwStars:undefined};
 const r=f(rules,e,{discord:true},policy);
 assert.equal(r.status,"unknown");assert.equal(r.optionalMet,2);assert.equal(r.optionalUnknown,2);
 assert.equal(r.categories.length,4);assert.equal(r.remainingCategories,1);
 assert.equal(f(rules,{...e,homeAttacks:lower(50)},{discord:true},policy).status,"qualified");
 assert.equal(f(rules,evidence,{discord:false},policy).status,"unmet");
 assert.equal(f(rules,evidence,{discord:true,organizer:true},policy).tickets,0);
});
test("All goals inside one category must be met; known impossibility differs from missing data",async()=>{
 const {evaluateGrindQualification:f}=await load();
 const e={...evidence,capitalGold:complete(9000),homeAttacks:complete(0)};
 assert.equal(f(rules,e,{discord:true},policy).status,"unmet");
 assert.equal(f(rules,{...e,capitalGold:lower(9000)},{discord:true},policy).status,"unknown");
 const required={requiredCategories:["raids"],minimumOptionalCategories:1};
 assert.equal(f(rules,e,{discord:true},required).status,"unmet");
 assert.equal(f(rules,{...e,capitalGold:lower(10000)},{discord:true},required).status,"qualified");
});
test("Optional bonuses are capped, disjoint by category and never earned without qualification",async()=>{
 const {evaluateGrindQualification:f}=await load();
 const b={...policy,bonus:{baseTickets:4,cap:2,extraCategories:true,performance:[{metric:"donations",minimum:4000}]}};
 const r=f(rules,{...evidence,donations:lower(4000)},{discord:true},b);
 assert.equal(r.tickets,6);assert.equal(r.bonusTickets,2);assert.equal(new Set(r.bonusReasons.map(x=>x.category)).size,2);
 assert.equal(f(rules,evidence,{discord:true},b).tickets,5);
 assert.equal(f(rules,evidence,{discord:true},policy).tickets,1);
 assert.equal(f(rules,evidence,{discord:false},b).tickets,0);
 assert.equal(f(rules,evidence,{discord:true,excluded:true},b).tickets,0);
 const max={...b,minimumOptionalCategories:1};
 assert.equal(f(rules,{...evidence,donations:lower(900000)},{discord:true},max).tickets,6);
});
test("Uncertain bonus can hold final review, but cannot create extra tickets; cap removes irrelevant uncertainty",async()=>{
 const {evaluateGrindQualification:f}=await load();
 const p={...policy,bonus:{baseTickets:4,cap:2,extraCategories:true,performance:[{metric:"donations",minimum:4000}]}};
 const r=f(rules,evidence,{discord:true},p);
 assert.equal(r.status,"qualified");assert.equal(r.tickets,5);assert.equal(r.bonusPending,true);
 const known=f(rules,{...evidence,donations:complete(2000)},{discord:true},p);
 assert.equal(known.bonusPending,false);
 const capped=f(rules,evidence,{discord:true},{...p,bonus:{...p.bonus,cap:1}});
 assert.equal(capped.bonusPending,false);
});
test("Reject impossible configuration, duplicate bonus domains, unselected goals and trivial bonuses",async()=>{
 const {evaluateGrindQualification:f}=await load();
 const run=p=>f(rules,evidence,{discord:true},p);
 assert.throws(()=>run({...policy,minimumOptionalCategories:5}),/invalid_category_minimum/);
 assert.throws(()=>run({...policy,minimumOptionalCategories:0}),/invalid_category_minimum/);
 assert.throws(()=>run({...policy,requiredCategories:["raids","raids"]}),/invalid_required_categories/);
 const bonus={baseTickets:4,cap:2,extraCategories:false,performance:[{metric:"raidAttacks",minimum:12},{metric:"capitalGold",minimum:20000}]};
 assert.throws(()=>run({...policy,bonus}),/invalid_performance_bonus/);
 assert.throws(()=>run({...policy,bonus:{...bonus,performance:[{metric:"homeStars",minimum:100}]}}),/invalid_performance_bonus/);
 assert.throws(()=>run({...policy,bonus:{...bonus,performance:[{metric:"donations",minimum:2000}]}}),/invalid_performance_bonus/);
 assert.throws(()=>run({...policy,bonus:{...bonus,cap:5}}),/invalid_grind_bonus/);
});
test("Omitted policy returns exact original legacy result",async()=>{
 const {evaluateGrindQualification:f}=await load();
 const {evaluateActivityEligibility:g}=await import("../cwl-activity-raffle-core.mjs");
 assert.deepEqual(f(rules,evidence,{discord:true}),g(rules,evidence,{discord:true}));
 assert.deepEqual(f(rules,{},{}),g(rules,{},{}));
});
test("Flexible sandbox preview exposes ticket totals and blocks unresolved bonus at final review",async()=>{
 const {campaignPreview}=await import("../cwl-activity-campaign.mjs");
 const c={start:"2026-12-11",end:"2026-12-24",rules,qualificationPolicy:{...policy,bonus:{baseTickets:4,cap:2,extraCategories:true,performance:[{metric:"donations",minimum:4000}]}}};
 const players=[{tag:"#2PYL",evidence,marks:{discord:true}}];
 const r=campaignPreview(c,players,"2026-12-25");
 assert.equal(r.qualified,1);assert.equal(r.totalTickets,5);assert.equal(r.pendingBonus,1);assert.equal(r.ready,false);
 const final=campaignPreview(c,[{...players[0],evidence:{...evidence,donations:complete(4000)}}],"2026-12-25");
 assert.equal(final.totalTickets,6);assert.equal(final.pendingBonus,0);assert.equal(final.ready,true);
 const legacy=campaignPreview({...c,qualificationPolicy:undefined},players,"2026-12-25");
 assert.equal(legacy.ready,true);assert.equal(Object.hasOwn(legacy,"totalTickets"),false);
});

test("Explicit goal mode independently counts wins, triples and stars, leaving old policies unchanged",async()=>{
 const {evaluateGrindQualification:f}=await load();
 const goals=[{metric:"homeAttacks",minimum:20},{metric:"homeTriples",minimum:20},{metric:"homeStars",minimum:40},{metric:"donations",minimum:100}];
 const e={homeAttacks:lower(20),homeTriples:complete(0),homeStars:lower(40),donations:lower(0)};
 const p={unit:"goal",requiredCategories:[],minimumOptionalCategories:2};
 const result=f(goals,e,{},p);
 assert.equal(result.status,"qualified");assert.equal(result.optionalMet,2);assert.equal(result.categories.length,4);
 assert.equal(f(goals,e,{}, {...p,requiredCategories:["homeTriples"],minimumOptionalCategories:1}).status,"unmet");
 const old=f(goals,e,{}, {requiredCategories:[],minimumOptionalCategories:2});
 assert.equal(old.status,"unmet");assert.equal(old.optionalMet,0);assert.equal(old.categories.length,2);
 assert.throws(()=>f(goals,e,{}, {...p,unit:"invalid"}),/invalid_grind_policy/);
 assert.throws(()=>f(goals,e,{}, {...p,requiredCategories:["home"]}),/invalid_required_categories/);
});
test("Goal mode bonuses may reward distinct goals in one domain, never the same goal twice",async()=>{
 const {evaluateGrindQualification:f}=await load();
 const goals=[{metric:"homeAttacks",minimum:20},{metric:"homeTriples",minimum:20},{metric:"homeStars",minimum:40}];
 const e={homeAttacks:lower(40),homeTriples:lower(30),homeStars:lower(40)};
 const p={unit:"goal",requiredCategories:[],minimumOptionalCategories:1,bonus:{baseTickets:4,cap:3,extraCategories:true,performance:[{metric:"homeAttacks",minimum:40},{metric:"homeTriples",minimum:30}]}};
 const result=f(goals,e,{},p);assert.equal(result.tickets,7);assert.equal(new Set(result.bonusReasons.map(x=>x.category)).size,3);
 assert.throws(()=>f(goals,e,{}, {...p,bonus:{...p.bonus,performance:[{metric:"homeAttacks",minimum:40},{metric:"homeAttacks",minimum:50}]}}),/invalid_performance_bonus/);
});
