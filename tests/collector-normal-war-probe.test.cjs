const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const load=()=>import("../supabase/functions/coc-stats-collector/collector-normal-war-probe.mjs");
const now=Date.parse("2026-11-29T12:00:00Z");
function raw(){
 const members=prefix=>["P","Y","Q","G","R"].map((suffix,i)=>({tag:"#"+prefix+"2"+suffix,name:"private name",mapPosition:i+1,townhallLevel:19}));
 return {state:"warEnded",teamSize:5,attacksPerMember:2,startTime:"20261126T100000.000Z",endTime:"20261127T100000.000Z",
 clan:{tag:"#PYP",name:"secret clan",stars:0,destructionPercentage:0,attacks:0,members:members("P")},
 opponent:{tag:"#PYQ",name:"secret opponent",stars:0,destructionPercentage:0,attacks:0,members:members("Q")}};
}
test("one complete settled live-shaped report can qualify; no identities, scores or timestamps leave the probe",async()=>{
 const {probeNormalWarApi}=await load();
 const calls=[],r=await probeNormalWarApi(["#PYP","#PYP","../","#PYQ"],async p=>{calls.push(p);return {status:200,body:raw()}},{now});
 assert.equal(r.requests,2);assert.equal(r.verifiedFinalReports,2);assert.equal(r.outcomes.verified,2);
 assert.deepEqual(calls,["/clans/%23PYP/currentwar","/clans/%23PYQ/currentwar"]);
 assert.doesNotMatch(JSON.stringify(r),/#PYP|#PYQ|private name|secret clan|secret opponent|20261126/);
});
test("bounded to five GETs; nonfinal, unsettled, wrong type, invalid report and provider failures never qualify",async()=>{
 const {probeNormalWarApi}=await load();let i=0;
 const replies=[{status:200,body:{...raw(),state:"inWar"}},
 {status:200,body:{...raw(),endTime:"20261129T115950.000Z"}},
 {status:200,body:{...raw(),attacksPerMember:1}},
 {status:200,body:{...raw(),opponent:{...raw().opponent,members:[]}}},
 {status:429,body:{message:"secret provider error"}}];
 const r=await probeNormalWarApi(["#PYP","#PYQ","#PYG","#PYR","#PYY","#PYC"],async()=>replies[i++],{now});
 assert.equal(i,5);assert.equal(r.verifiedFinalReports,0);assert.deepEqual(r.outcomes,{not_final:1,settling:1,not_eligible_two_attack_war:1,invalid_report:1,unavailable:1});
 assert.doesNotMatch(JSON.stringify(r),/secret provider error/);
});
test("unknown state, invalid JSON and rejected transport stay distinct",async()=>{
 const {probeNormalWarApi}=await load();let i=0;const r=await probeNormalWarApi(["#PYP","#PYQ","#PYG"],async()=>{i++;if(i===1)return {status:200,body:{state:"secret"}};if(i===2)return {status:"invalid_json"};throw Error("secret")},{now});
 assert.deepEqual(r.statuses,{"200":1,invalid_json:1,network_error:1});assert.equal(r.states.unknown,1);assert.equal(r.verifiedFinalReports,0);assert.doesNotMatch(JSON.stringify(r),/secret/);
});
test("manual normal probe is guarded by existing signed main identity and exits before regular collection",()=>{
 const root=path.resolve(__dirname,".."),edge=fs.readFileSync(path.join(root,"supabase/functions/coc-stats-collector/index.ts"),"utf8"),workflow=fs.readFileSync(path.join(root,".github/workflows/collect-war-stats.yml"),"utf8");
 assert.match(edge,/requiredEvent:mode!==null\?"workflow_dispatch":null/);
 assert.match(edge,/if\(hasCronHeaders\(request\)\)\{\s*if\(mode!==null\)return response/);
 const route=edge.slice(edge.indexOf('if(mode==="normal-war-probe"){'),edge.indexOf("const count=Math.max"));
 assert.match(route,/probeNormalWarApi\(groups.map/);assert.match(route,/return response\(\{ok:true,\.\.\.result\}\)/);
 assert.doesNotMatch(route,/upsert|saveCollectorHealth|archiveForAppClan|rollSeasonForAppClan/);
 assert.match(workflow,/inputs.mode == 'collect'/);assert.match(workflow,/inputs.mode == 'normal-war-probe'/);assert.match(workflow,/x-cwl-collector-mode: normal-war-probe/);assert.match(workflow,/verifiedFinalReports > 0/);
});
