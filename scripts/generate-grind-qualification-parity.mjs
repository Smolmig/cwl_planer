// Synthetic parity cases; no production data, no network.
import {evaluateGrindQualification} from "../cwl-grind-qualification.mjs";
const rules=[{metric:"discord",minimum:true},{metric:"donations",minimum:2000},{metric:"cwStars",minimum:18},{metric:"raidAttacks",minimum:6},{metric:"capitalGold",minimum:12000},{metric:"homeAttacks",minimum:50}];
const lower=value=>({value,coverage:"lower_bound"}),complete=value=>({value,coverage:"complete"});
const q=x=>"'"+JSON.stringify(x).replaceAll("'","''")+"'::jsonb";
let index=0;
console.log("BEGIN;\nDO $parity$ BEGIN");
for(const donations of [undefined,lower(1000),lower(2000),lower(4000),complete(1000)])
for(const wars of [undefined,lower(18),complete(0)])
for(const raids of [undefined,lower(12000),complete(0)])
for(const discord of [undefined,true,false])
for(const policy of [
 {requiredCategories:[],minimumOptionalCategories:3},
 {requiredCategories:["raids"],minimumOptionalCategories:1},
 {requiredCategories:[],minimumOptionalCategories:2,bonus:{baseTickets:4,cap:2,extraCategories:true,performance:[{metric:"donations",minimum:4000}]}},
 {requiredCategories:["donations"],minimumOptionalCategories:1,bonus:{baseTickets:2,cap:1,extraCategories:false,performance:[{metric:"capitalGold",minimum:24000}]}}
]){
 const evidence={donations,cwStars:wars,raidAttacks:lower(6),capitalGold:raids,homeAttacks:lower(50)};
 const marks={discord,excluded:index%19===0,organizer:index%23===0};
 const expected=evaluateGrindQualification(rules,evidence,marks,policy);
 console.log("IF private.cwl_grind_flexible_qualification("+[rules,evidence,marks,policy].map(q).join(",")+") IS DISTINCT FROM "+q(expected)+" THEN RAISE EXCEPTION 'JS/SQL parity case "+(++index)+"'; END IF;");
}
// Distinct overlapping activity thresholds, mandatory goals, capped and pending bonuses.
const goalRules=[{metric:"homeAttacks",minimum:20},{metric:"homeTriples",minimum:20},{metric:"homeStars",minimum:40},{metric:"donations",minimum:100}];
for(const wins of [undefined,lower(20),complete(19),lower(40)])
for(const triples of [undefined,lower(20),complete(0),lower(30)])
for(const stars of [undefined,lower(60),complete(20)])
for(const policy of [
 {unit:"goal",requiredCategories:[],minimumOptionalCategories:2},
 {unit:"goal",requiredCategories:["homeTriples"],minimumOptionalCategories:1},
 {unit:"goal",requiredCategories:[],minimumOptionalCategories:2,bonus:{baseTickets:4,cap:2,extraCategories:true,performance:[{metric:"homeAttacks",minimum:40},{metric:"homeTriples",minimum:30}]}}
]){
 const evidence={homeAttacks:wins,homeTriples:triples,homeStars:stars,donations:lower(100)};
 const marks={excluded:index%19===0,organizer:index%23===0};
 const expected=evaluateGrindQualification(goalRules,evidence,marks,policy);
 console.log("IF private.cwl_grind_flexible_qualification("+[goalRules,evidence,marks,policy].map(q).join(",")+") IS DISTINCT FROM "+q(expected)+" THEN RAISE EXCEPTION 'JS/SQL parity case "+(++index)+"'; END IF;");
}
console.log("IF has_function_privilege('authenticated','private.cwl_grind_flexible_qualification(jsonb,jsonb,jsonb,jsonb)','execute') OR has_function_privilege('anon','private.cwl_grind_flexible_qualification(jsonb,jsonb,jsonb,jsonb)','execute') THEN RAISE EXCEPTION 'private rule helper exposed'; END IF;");
console.log("RAISE NOTICE 'PASS: "+index+" synthetic JS/SQL parity cases'; END $parity$;\nROLLBACK;");
