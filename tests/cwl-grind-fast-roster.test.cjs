"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const id="f4290000-0000-4000-8000-000000000001",other="f4290000-0000-4000-8000-000000000002",tag="#2PYL";
const member={tag:"#G9QL",name:"Fixture",role:"member",donations:15};
const context=()=>({scopes:[{clan_id:id,source_clash_tag:tag},{clan_id:id,source_clash_tag:tag},{clan_id:other,source_clash_tag:tag}],linkedGroups:[[tag,[id,other]]],deadline:100000,now:()=>1000});
test("One verified roster GET for duplicate campaign/tenant scopes; per-tenant writes with read start",async()=>{
 const {collectFastGrindRoster}=await import("../supabase/functions/coc-stats-collector/collector-grind-fast-roster.mjs");const calls=[],writes=[];
 const r=await collectFastGrindRoster({...context(),read:async p=>{calls.push(p);return {status:200,body:{items:[member]}}},record:async p=>{writes.push(p);return 1}});
 assert.deepEqual(calls,["/clans/%232PYL/members?limit=50"]);assert.equal(r.observed,2);assert.equal(writes.length,2);assert.equal(writes[0].p_read_started,"1970-01-01T00:00:01.000Z");assert.equal(writes[0].p_members[0].donations,15);
});
test("No writes for empty scope, partial roster, provider failure, or mismatched tenant; stop on 429",async()=>{
 const {collectFastGrindRoster}=await import("../supabase/functions/coc-stats-collector/collector-grind-fast-roster.mjs");
 const record=()=>{throw Error("unexpected write")};
 assert.equal((await collectFastGrindRoster({...context(),scopes:[],read:()=>{throw Error("unexpected read")},record})).requests,0);
 for(const reply of [{status:200,body:{items:[member],paging:{cursors:{after:"next"}}}},{status:503},{status:200,body:{items:[member,member]}}]){
  const r=await collectFastGrindRoster({...context(),read:async()=>reply,record});assert.equal(r.writes,0);assert.equal(r.failures,1);
 }
 const r=await collectFastGrindRoster({...context(),read:async()=>({status:429}),record});assert.equal(r.rateLimited,true);assert.equal(r.writes,0);
 await assert.rejects(collectFastGrindRoster({...context(),linkedGroups:[],read:()=>{throw Error("unexpected read")},record}),/invalid_roster_scope/);
});
test("Stale writes are reported as skipped, not fresh observations",async()=>{
 const {collectFastGrindRoster}=await import("../supabase/functions/coc-stats-collector/collector-grind-fast-roster.mjs");
 const r=await collectFastGrindRoster({...context(),read:async()=>({status:200,body:{items:[member]}}),record:async()=>0});assert.equal(r.observed,0);assert.equal(r.skipped,2);
});
