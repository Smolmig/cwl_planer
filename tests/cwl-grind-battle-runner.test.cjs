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
 const empty=mocks({items:[]});x=await run({...context,...empty,scopes});assert.equal(x.emptyScopes,2);assert.equal(x.writes,0);
});

test("a correction-only response is forwarded for server reconciliation, and filtered rows are not credited",async()=>{
 const {collectBattleEvidence:run}=await load(),m=mocks({items:[item(2,"homeVillage")]});
 let x=await run({...context,...m,scopes:[scope(a,tag,p)],record:async v=>{assert.equal(v.p_rows[0].mode,"HOME_VILLAGE");return {inserted:0,duplicates:0,filtered:1}}});
 assert.equal(x.successfulScopes,0);assert.equal(x.emptyScopes,1);
});
