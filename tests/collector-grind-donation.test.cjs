const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const load=()=>import("../supabase/functions/coc-stats-collector/collector-grind-donation.mjs");
const from=Date.parse("2026-11-29T12:00:00Z");
test("one roster read fans out to bounded tenant captures with true request bounds and no extra fields",async()=>{
 const {queueGrindObservation,GRIND_CAPTURE_MAX_PROFILES}=await load(),q=[];
 const skipped=queueGrindObservation(q,Array.from({length:12},(_,i)=>"id"+i),"#PYP",[{tag:"#P2P",donations:4500,role:"leader",name:"secret"},{tag:"#P2Y",donations:null}],from,from+800);
 assert.equal(q.length,GRIND_CAPTURE_MAX_PROFILES);assert.equal(skipped,2);
 assert.deepEqual(q[0],{p_clan:"id0",p_tag:"#PYP",p_from:new Date(from).toISOString(),p_to:new Date(from+800).toISOString(),p_members:[{tag:"#P2P",donations:4500},{tag:"#P2Y",donations:null}]});
 assert.equal(queueGrindObservation(q,["x"],"#PYP",null,from,from+800),1);
 assert.equal(queueGrindObservation(q,["x"],"#PYP",[{tag:"#P2P"}],from+800,from),1);
 assert.equal(queueGrindObservation(q,["x"],"#PYP",[{tag:"#P2P"}],from,from+60001),1);
});
test("isolated capture failures, disabled gate, busy, stale and deadline are separate aggregate counts",async()=>{
 const {flushGrindObservations}=await load(),q=Array.from({length:8},(_,i)=>({id:i}));let clock=0,calls=0;
 const r=await flushGrindObservations(q,async(row,timeout)=>{
  assert.equal(timeout,2500);calls++;clock+=1000;
  if(row.id===4)throw Error("secret player");
  return ["captured","disabled","stale","busy",null,"secret unexpected"][row.id];
 },{now:()=>clock,deadline:13000});
 assert.equal(calls,6);
 assert.deepEqual(r,{captured:1,disabled:1,stale:1,busy:1,failed:2,budgetSkipped:2});
 assert.doesNotMatch(JSON.stringify(r),/secret/);
});
test("optional capture never starts when budget is insufficient and does not retry",async()=>{
 const {flushGrindObservations}=await load();let calls=0;
 const r=await flushGrindObservations([{},{}],async()=>{calls++;throw Error("unavailable")},{deadline:7500,now:()=>0});
 assert.equal(calls,0);assert.equal(r.budgetSkipped,2);
 const r2=await flushGrindObservations([{}],async()=>{calls++;throw Error("unavailable")},{deadline:10000,now:()=>0});
 assert.equal(calls,1);assert.equal(r2.failed,1);
});
test("regular collector retains original roster validation, time budget and status; capture is opt-in and last",()=>{
 const s=fs.readFileSync(path.resolve(__dirname,"../supabase/functions/coc-stats-collector/index.ts"),"utf8");
 assert.match(s,/CWL_GRIND_DONATION_CAPTURE_ENABLED"\)==="true"/);
 assert.match(s,/const rosterFrom=Date\.now\(\);\s*observedDetails=rosterEvidence\(await game\(/);
 assert.match(s,/const rosterTo=Date\.now\(\);/);
 assert.match(s,/if\(grindEnabled\)grindQueueSkipped\+=queueGrindObservation/);
 assert.ok(s.lastIndexOf("await flushGrindObservations")>s.lastIndexOf("await strategicRunner.publishAutomatic"));
 assert.match(s,/errors\|\|tenureWriteErrors\|\|tenureSkippedProfiles\|\|seasonRolloverErrors\?503:200/);
 assert.match(s,/rpc\/cwl_capture_grind_donations/);
 assert.equal((s.match(/\/members\?limit=50/g)||[]).length,1);
});
