const test=require("node:test");
const assert=require("node:assert/strict");
const clanId="11111111-1111-4111-8111-111111111111",clanTag="#PYQ";
async function exercise(warKey){
 const {calculateAutomatic}=await import("../supabase/functions/coc-stats-collector/collector-strategic-runner.mjs");
 const queries=[],stop=new Error("fixture: reached attack lookup");
 const now=Date.now();
 const rest=async(_settings,path)=>{
  queries.push(path);
  if(path.startsWith("cwl_group_archives?"))return [];
  if(path.startsWith("cwl_stat_wars?"))return [{war_key:warKey,source_clash_tag:clanTag,war_type:"normal"}];
  throw stop;
 };
 const args={rest,settings:{},context:{clanId,clanTag},scan:{strategicGroup:{},strategicResults:new Map(),strategicObservedAt:now},deadline:now+120000};
 return {queries,stop,args,calculateAutomatic};
}
test("automatic planner accepts normal CW key containing fractional seconds",async()=>{
 const key="normal:20261119T212831.000Z:#UR22UP2";
 const {queries,stop,args,calculateAutomatic}=await exercise(key);
 await assert.rejects(calculateAutomatic(args),e=>e===stop);
 const filter="war_key=in.("+encodeURIComponent('"'+key+'"')+")";
 assert.ok(queries.some(q=>q.startsWith("cwl_stat_attacks?")&&q.includes(filter)));
 assert.ok(queries.some(q=>q.startsWith("cwl_stat_missed?")&&q.includes(filter)));
});
test("automatic planner still rejects unsafe history filter delimiters",async()=>{
 for(const key of ['normal:x,y','normal:x"y','normal:x)y','normal:x%22y','normal:x\\y','x'.repeat(101)]){
  const {queries,args,calculateAutomatic}=await exercise(key);
  assert.deepEqual(await calculateAutomatic(args),{ok:false,reason:"history_key"});
  assert.equal(queries.length,2);
  assert.ok(!queries.some(q=>q.startsWith("cwl_stat_attacks?")));
 }
});
