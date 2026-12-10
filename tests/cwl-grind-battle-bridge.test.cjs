"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const prefix="supabase/functions/coc-stats-collector/",read=p=>fs.readFileSync(path.resolve(__dirname,"..",p),"utf8");
test("edge-local battle modules match reference exactly",()=>{
 const core=read("cwl-activity-raffle-core.mjs");
 assert.equal(read(prefix+"collector-grind-battle-normalizer.mjs"),core.slice(0,core.indexOf("const metrics="))+core.slice(core.indexOf("const finite="),core.indexOf("// Grind Multiplayer")));
 assert.equal(read(prefix+"collector-grind-battle-evidence.mjs"),read("cwl-grind-battle-evidence.mjs").replace("./cwl-activity-raffle-core.mjs","./collector-grind-battle-normalizer.mjs"));
 assert.equal(read(prefix+"collector-grind-battle-runner.mjs"),read("cwl-grind-battle-runner.mjs").replace("./cwl-grind-battle-evidence.mjs","./collector-grind-battle-evidence.mjs"));
});
test("scheduled bridge requires opt-in, authentic lease and empty poll, and returns aggregate diagnostics",async()=>{
 const {collectScheduledGrindBattles:run}=await import("../"+prefix+"collector-grind-battle-bridge.mjs");
 const tag="#G9QL",clan="#2PYL",id="f4170000-0000-4000-8000-000000000042",token="f4170000-0000-4000-8000-000000000099";
 const now=()=>Date.parse("2026-12-10T12:00:00Z"),calls=[],reads=[];
 const rest=async(_s,name,{rows})=>{calls.push([name,rows]);switch(name){
 case "rpc/cwl_grind_battle_claim":return {claimed:true,token,cursor:null,expires:"2026-12-10T12:03:00Z"};
 case "rpc/cwl_grind_battle_scopes":assert.equal(rows.p_token,token);return [{clan_id:id,source_clash_tag:clan,player_tag:tag,start:"2026-12-09T00:00:00.000Z",end:"2026-12-11T00:00:00.000Z",modes:["RANKED"]}];
 case "rpc/cwl_grind_activity_record_with_coverage":assert.equal(rows.p_poll_meta.rawCount,0);assert.equal(rows.p_poll_meta.readStarted,"2026-12-10T12:00:00.000Z");assert.equal(rows.p_token,token);assert.equal(rows.p_poll_quality,"clean");assert.deepEqual(rows.p_rows,[]);return {inserted:0,duplicates:0,filtered:0};
 case "rpc/cwl_grind_battle_finish":assert.equal(rows.p_token,token);assert.equal(rows.p_cursor,tag);return true;
 default:throw Error("unexpected rpc");
 }};
 const ctx={enabled:"true",rest,settings:{},linkedGroups:[[clan,[id]]],now,deadline:now()+105000,read:async p=>{reads.push(p);return {status:200,body:p.endsWith("/battlelog")?{items:[]}:{tag,clan:{tag:clan}}}}};
 assert.deepEqual(await run({...ctx,enabled:"false"}),{enabled:false});assert.equal(calls.length,0);
 assert.equal((await run({...ctx,deadline:now()+49000})).status,"budget");assert.equal(calls.length,0);
 const result=await run(ctx);assert.equal(result.cursorSaved,true);assert.equal(result.emptyScopes,1);assert.equal(reads.length,2);assert.equal(calls.length,4);assert.ok(!JSON.stringify(result).includes(tag)&&!JSON.stringify(result).includes(token));
 const edge=read(prefix+"index.ts");assert.ok(edge.indexOf("let grindBattle")>edge.indexOf("let grindRaid"));assert.match(edge,/CWL_GRIND_BATTLE_CAPTURE_ENABLED"\)==="true"/);
});

test("dedicated lane is separate from CWL and requires both environment switches after verified cron",()=>{
 const edge=read(prefix+"index.ts");
 const fn=edge.slice(edge.indexOf("async function runGrindBattleFastLane"),edge.indexOf("export default"));
 assert.match(fn,/CWL_GRIND_BATTLE_CAPTURE_ENABLED/);assert.match(fn,/CWL_GRIND_BATTLE_FAST_LANE_ENABLED/);
 assert.match(fn,/fastLane:true/);assert.doesNotMatch(fn,/retrieveGames|archiveForAppClan|runPendingStrategic/);
 assert.ok(edge.indexOf("if(body?.grindBattlePending===true)")>edge.indexOf("if(!await verifyIndependentCron"));
 assert.match(edge,/CWL_GRIND_BATTLE_FAST_LANE_ENABLED"\)!=="true"/);
});

test("Games Champion reuses the verified profile and a single scoped write even when battlelog fails",async()=>{
 const {collectScheduledGrindBattles:run}=await import("../"+prefix+"collector-grind-battle-bridge.mjs");
 const tag="#G9QL",clan="#2PYL",id="f4170000-0000-4000-8000-000000000042",token="f4170000-0000-4000-8000-000000000099";
 const now=()=>Date.parse("2026-12-10T12:00:00Z");
 let status=503,reads=0,writes=0,correctClan=true;
 const rest=async(_s,name,{rows})=>{
  if(name==="rpc/cwl_grind_battle_claim")return {claimed:true,token,cursor:null,expires:"2026-12-10T12:03:00Z"};
  if(name==="rpc/cwl_grind_battle_scopes")return [{clan_id:id,source_clash_tag:clan,player_tag:tag,start:"2026-12-09T00:00:00.000Z",end:"2026-12-11T00:00:00.000Z",modes:["RANKED"]}];
  if(name==="rpc/cwl_grind_battle_finish")return true;
  assert.equal(name,status===200?"rpc/cwl_grind_activity_record_with_coverage":"rpc/cwl_grind_activity_record");writes++;assert.equal(rows.p_token,token);assert.equal(rows.p_games_value,51000);assert.equal(rows.p_games_at,"2026-12-10T12:00:00.000Z");
  assert.deepEqual(rows.p_rows,status===200?[]:null);
  assert.equal(rows.p_poll_quality,status===200?"clean":null);
  return {...(status===200?{inserted:0,duplicates:0,filtered:0}:{}),games:{status:"increase",delta:1000}};
 };
 const ctx={enabled:"true",rest,settings:{},linkedGroups:[[clan,[id]]],now,deadline:now()+105000,read:async path=>{reads++;return path.endsWith("/battlelog")?{status,body:{items:[]}}:{status:200,body:{tag,clan:{tag:correctClan?clan:"#8PYL"},achievements:[{name:"Games Champion",village:"home",value:51000}]}}}};
 let x=await run(ctx);assert.equal(x.gamesPolls,1);assert.equal(x.readFailures,1);assert.equal(x.emptyScopes,0);assert.equal(reads,2);assert.equal(writes,1);
 status=200;x=await run(ctx);assert.equal(x.gamesPolls,1);assert.equal(x.emptyScopes,1);assert.equal(reads,4);assert.equal(writes,2);
 correctClan=false;x=await run(ctx);assert.equal(x.gamesPolls,0);assert.equal(writes,2);
});
