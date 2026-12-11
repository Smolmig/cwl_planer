"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const load=()=>import("../cwl-grind-battle-runner.mjs");
const a="f4170000-0000-4000-8000-000000000002",b="f4170000-0000-4000-8000-000000000003",c="f4170000-0000-4000-8000-000000000004";
const tag="#2PYL",foreign="#8PYL",p="#G9QL",q="#J9QL",r="#P9QL";
const ts=n=>"2026-12-10T"+String(n).padStart(2,"0")+":00:00.000Z";
const now=()=>Date.parse(ts(12)),deadline=now()+120000;
const scope=(id,clan,player,start=1,end=10,modes=["RANKED"])=>({clan_id:id,source_clash_tag:clan,player_tag:player,start:ts(start),end:ts(end),modes});
const item=(n,mode="ranked",stars=3)=>({attack:true,battleTimestamp:ts(n),battleType:mode,stars,destructionPercentage:stars===3?100:45});
const playerFrom=path=>decodeURIComponent(path.split("/")[2]);
function mocks({clan=tag,items=[item(2),item(3,"homeVillage"),item(4),item(4,"homeVillage"),item(11)]}={}){
 const reads=[],writes=[];
 return {reads,writes,read:async path=>{reads.push(path);return {status:200,body:path.endsWith("/battlelog")?{items}:{tag:playerFrom(path),clan:{tag:clan}}}},
 record:async x=>{writes.push(x);return {inserted:x.p_rows.length,duplicates:0}}};
}
const context={enabled:"true",linkedGroups:[[tag,[a,b]],[foreign,[c]]],now,deadline};
test("disabled capture performs no work, validates linked scopes and rejects ambiguous linkage",async()=>{
 const {collectBattleEvidence:run}=await load();
 assert.deepEqual(await run({enabled:"false"}),{enabled:false});
 const m=mocks();
 await assert.rejects(run({...context,...m,scopes:[scope(a,tag,p)],linkedGroups:[[tag,[a]],[foreign,[a]]]}),/ambiguous/);
 assert.equal(m.reads.length,0);
});
test("one pair of reads per player; tenant-specific windows and conflicting variants retained",async()=>{
 const {collectBattleEvidence:run}=await load(),m=mocks();
 const result=await run({...context,...m,scopes:[scope(a,tag,p,1,5),scope(b,tag,p,3,5,["HOME_VILLAGE"]),scope(c,foreign,p),scope(a,foreign,q)]});
 assert.equal(result.requests,2);assert.equal(result.writes,2);
 assert.equal(m.writes[0].p_clan,a);assert.equal(m.writes[1].p_clan,b);
 assert.deepEqual(m.writes[0].p_rows.map(x=>[x.timestamp,x.mode]).sort(),[[ts(2),"RANKED"],[ts(3),"HOME_VILLAGE"],[ts(4),"HOME_VILLAGE"],[ts(4),"RANKED"]].sort());
 assert.deepEqual(m.writes[1].p_rows.map(x=>[x.timestamp,x.mode]).sort(),[[ts(3),"HOME_VILLAGE"],[ts(4),"HOME_VILLAGE"],[ts(4),"RANKED"]].sort());
});
test("cursor rotates across players and never exceeds request ceiling",async()=>{
 const {collectBattleEvidence:run}=await load(),m=mocks();
 const scopes=[scope(a,tag,p),scope(a,tag,q),scope(a,tag,r)];
 const x=await run({...context,...m,scopes,maxRequests:2});
 assert.equal(x.requests,2);assert.equal(x.nextCursor,p);
 const y=await run({...context,...m,scopes,maxRequests:2,cursor:x.nextCursor});
 assert.equal(y.nextCursor,q);
 const z=await run({...context,...m,scopes,maxRequests:2,cursor:r});
 assert.equal(z.nextCursor,p);
});
test("429 halts further requests, wrong identity or current clan prevents battlelog and writes",async()=>{
 const {collectBattleEvidence:run}=await load(),m=mocks(),scopes=[scope(a,tag,p),scope(a,tag,q)];
 let x=await run({...context,...m,scopes,read:async()=>({status:429})});
 assert.equal(x.requests,1);assert.equal(x.rateLimited,true);
 x=await run({...context,...m,scopes,read:async()=>({status:200,body:{tag:r,clan:{tag}}})});
 assert.equal(x.requests,2);assert.equal(x.identityMismatches,2);
 x=await run({...context,...m,scopes,read:async path=>({status:200,body:{tag:playerFrom(path),clan:{tag:foreign}}})});
 assert.equal(x.requests,2);assert.equal(x.writes,0);assert.equal(m.writes.length,0);
});
test("deadline and write ceiling stop work; stale scope, failed write and empty responses are not successes",async()=>{
 const {collectBattleEvidence:run}=await load(),m=mocks(),scopes=[scope(a,tag,p),scope(b,tag,p)];
 let x=await run({...context,...m,scopes,deadline:now()+20000});assert.equal(x.requests,0);
 x=await run({...context,...m,scopes,maxWrites:1});assert.equal(x.writes,1);assert.equal(x.skippedScopes,1);
 x=await run({...context,...m,scopes,record:async()=>({skipped:"no_open_scope"})});assert.equal(x.successfulScopes,0);assert.equal(x.skippedScopes,2);
 x=await run({...context,...m,scopes,record:async()=>null});assert.equal(x.writeFailures,2);
 const empty=mocks({items:[]});x=await run({...context,...empty,scopes});assert.equal(x.emptyScopes,2);assert.equal(x.writes,2);assert.ok(empty.writes.every(w=>w.p_poll_quality==='clean'&&w.p_rows.length===0));
});

test("a correction-only response is forwarded for server reconciliation, and filtered rows are not credited",async()=>{
 const {collectBattleEvidence:run}=await load(),m=mocks({items:[item(2,"homeVillage")]});
 let x=await run({...context,...m,scopes:[scope(a,tag,p)],record:async v=>{assert.equal(v.p_rows[0].mode,"HOME_VILLAGE");return {inserted:0,duplicates:0,filtered:1}}});
 assert.equal(x.successfulScopes,0);assert.equal(x.emptyScopes,1);
});

test("lease orchestration is disabled or budget-limited before claiming",async()=>{
 const {runCampaignBattleCapture:run}=await load();
 assert.deepEqual(await run({enabled:"false"}),{enabled:false});
 const never=async()=>{throw Error("unexpected I/O")};
 const x=await run({...context,deadline:now()+20000,claim:never,finish:never,loadScopes:never});
 assert.equal(x.status,"budget");
});
test("rotation persists next attempted player but never exposes cursor or lease in diagnostics",async()=>{
 const {runCampaignBattleCapture:run}=await load(),m=mocks();
 const token="f4170000-0000-4000-8000-000000000099",finished=[];
 const x=await run({...context,...m,claim:async()=>({claimed:true,token,cursor:p,expires:ts(13)}),
 loadScopes:async()=>[scope(a,tag,p),scope(a,tag,q)],maxRequests:2,
 finish:async(...args)=>{finished.push(args);return true}});
 assert.equal(x.cursorSaved,true);assert.equal(x.status,"checked");assert.equal(x.attemptedPlayers,1);
 assert.deepEqual(finished,[[token,q]]);
 assert.equal(x.nextCursor,undefined);assert.equal(x.token,undefined);
});
test("lost lease or failed scope never reports durable cursor and no attempt leaves position unchanged",async()=>{
 const {runCampaignBattleCapture:run}=await load(),m=mocks(),token="f4170000-0000-4000-8000-000000000099";
 const claimed={...context,...m,claim:async()=>({claimed:true,token,cursor:p,expires:ts(13)})};
 let x=await run({...claimed,loadScopes:async()=>[scope(a,tag,q)],finish:async()=>false});
 assert.equal(x.cursorSaved,false);
 x=await run({...claimed,loadScopes:async()=>{throw Error("unavailable")},finish:async(t,cursor)=>{assert.equal(t,token);assert.equal(cursor,null);return true}});
 assert.equal(x.status,"scope_unavailable");assert.equal(x.cursorSaved,true);
 x=await run({...claimed,loadScopes:async()=>[],finish:async(t,cursor)=>{assert.equal(cursor,null);return true}});
 assert.equal(x.attemptedPlayers,0);
 x=await run({...claimed,claim:async()=>({claimed:false}),finish:async()=>{throw Error("unexpected")},loadScopes:async()=>{throw Error("unexpected")}});
 assert.equal(x.status,"not_claimed");
});

test("valid empty responses update freshness, malformed responses do not, and partial observations are labeled",async()=>{
 const {collectBattleEvidence:run}=await load(),m=mocks({items:[item(2),{attack:true,battleType:"unknown"}]}),scopes=[scope(a,tag,p)];
 const x=await run({...context,...m,scopes});assert.equal(x.writes,1);assert.equal(m.writes[0].p_poll_quality,"partial");
 const y=await run({...context,...m,scopes,read:async path=>({status:200,body:path.endsWith("/battlelog")?{}:{tag:p,clan:{tag}}})});
 assert.equal(y.writes,0);assert.equal(y.readFailures,1);
});

test("fast lane covers 50-player roster in three ideal rounds, retains fairness and caps concurrent I/O",async()=>{
 const {collectBattleEvidenceFast:run}=await load();
 const alphabet="0289PYLQGRJCUV",players=Array.from({length:50},(_,i)=>"#P"+alphabet[Math.floor(i/alphabet.length)]+alphabet[i%alphabet.length]+"Q");
 const scopes=players.map(t=>scope(a,tag,t));let cursor=null,active=0,peak=0;const seen=new Set(),sizes=[];
 for(let round=0;round<3;round++){
  const result=await run({...context,scopes,cursor,maxRequests:48,maxWrites:48,parallelism:4,
   read:async path=>{active++;peak=Math.max(peak,active);await Promise.resolve();active--;return {status:200,body:path.endsWith("/battlelog")?{items:[item(2)]}:{tag:playerFrom(path),clan:{tag}}}},
   record:async rows=>{active++;peak=Math.max(peak,active);await Promise.resolve();active--;seen.add(rows.p_player);return {inserted:rows.p_rows.length,duplicates:0}}});
  assert.ok(result.requests<=48&&result.writes<=48);sizes.push(result.attemptedPlayers);cursor=result.nextCursor;
 }
 assert.deepEqual(sizes,[24,24,24]);assert.equal(seen.size,50);assert.equal(peak,4);
});
test("fast lane halts after a rate-limited wave, respects full tenant reservations and budget",async()=>{
 const {collectBattleEvidenceFast:run}=await load(),m=mocks(),scopes=[scope(a,tag,p),scope(b,tag,p),scope(a,tag,q),scope(a,tag,r)];
 let x=await run({...context,...m,scopes,maxWrites:2,parallelism:4});assert.equal(x.writes,2);assert.equal(x.attemptedPlayers,1);
 let calls=0;
 x=await run({...context,...m,scopes,maxRequests:48,parallelism:2,read:async()=>{calls++;return {status:429}}});
 assert.equal(x.rateLimited,true);assert.ok(calls<=2);assert.ok(x.attemptedPlayers<=2);
 x=await run({...context,...m,scopes,deadline:now()+29000});assert.equal(x.requests,0);
});

test("Window diagnostics distinguish defenses, valid attacks, rejected attacks and older rows without changing writes",async()=>{
 const {collectBattleEvidence:run,collectBattleEvidenceFast:fast}=await load();
 const records=[item(0),item(2),{...item(3),attack:false},{...item(4),battleType:"unrecognized"},{...item(5),attack:null},item(11)];
 const scopes=[scope(a,tag,p,1,6),scope(b,tag,p,2,6)];
 for(const capture of [run,fast]){
  const m=mocks({items:records}),result=await capture({...context,...m,scopes});
  assert.equal(result.windowRawEntries,4);assert.equal(result.windowAttackEntries,2);assert.equal(result.windowDefenseEntries,1);assert.equal(result.windowOtherEntries,1);assert.equal(result.windowRejectedAttacks,1);assert.equal(result.windowNormalizedVariants,1);
  assert.equal(m.writes.length,2);assert.ok(m.writes.every(x=>x.p_rows.length===1&&x.p_rows[0].timestamp===ts(2)&&x.p_poll_quality==="partial"));
  assert.ok(m.writes.every(x=>!Object.hasOwn(x.p_poll_meta,"windowCounts")));
 }
});
