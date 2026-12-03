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

const owner="33333333-3333-4333-8333-333333333333",linked="22222222-2222-4222-8222-222222222222";
const candidateScope=()=>({clanId,clanTag,ownerId:owner,complete:true,
 clans:[{id:clanId,clash_tag:clanTag,owner_user_id:owner},{id:linked,clash_tag:"#PGR",owner_user_id:owner}],
 memberships:[{clan_id:clanId,user_id:owner,role:"owner"},{clan_id:linked,user_id:owner,role:"owner"}]});
const linkedPolicy=()=>import("../supabase/functions/coc-stats-collector/collector-strategic-linked-scope.mjs");
test("candidate autonomous scope requires the same verified owner on both clans",async()=>{
 const {selectOwnerLinkedHistoryScope:select}=await linkedPolicy();
 const x=candidateScope();
 assert.deepEqual(select(x),{ok:true,sources:[{clanId,clanTag},{clanId:linked,clanTag:"#PGR"}]});
 assert.deepEqual(select({...x,clans:x.clans.slice().reverse(),memberships:x.memberships.slice().reverse()}),select(x));
 assert.deepEqual(select({...x,clans:x.clans.slice(0,1),memberships:x.memberships.slice(0,1)}),{ok:true,sources:[{clanId,clanTag}]});
});
test("candidate autonomous scope never authorizes other owners, viewer/editor access or a revoked membership",async()=>{
 const {selectOwnerLinkedHistoryScope:select}=await linkedPolicy();
 const x=candidateScope(),foreign="44444444-4444-4444-8444-444444444444";
 for(const changed of [
   {...x,clans:[x.clans[0],{...x.clans[1],owner_user_id:foreign}]},
   {...x,memberships:[x.memberships[0],{...x.memberships[1],user_id:foreign}]},
   ...["viewer","editor"].map(role=>({...x,memberships:[x.memberships[0],{...x.memberships[1],role}]})),
   {...x,memberships:x.memberships.slice(0,1)},
   {...x,clans:x.clans.slice(1),memberships:x.memberships.slice(1)}
 ]){const r=select(changed);assert.equal(r.ok,false);assert.deepEqual(r.sources,[])}
});
test("candidate autonomous scope rejects incomplete, duplicated, mismatched and oversized lookups",async()=>{
 const {selectOwnerLinkedHistoryScope:select}=await linkedPolicy();
 const x=candidateScope();
 for(const changed of [
   {...x,complete:false},
   {...x,clans:[...x.clans,x.clans[0]]},
   {...x,memberships:[...x.memberships,x.memberships[0]]},
   {...x,clans:[x.clans[0],{...x.clans[1],clash_tag:clanTag}]},
   {...x,clanTag:"#PGR"},
   {...x,clans:Array(10).fill(x.clans[0])}
 ]){const r=select(changed);assert.equal(r.ok,false);assert.deepEqual(r.sources,[])}
});
