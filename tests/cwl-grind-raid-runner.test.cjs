"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const load=()=>import("../supabase/functions/coc-stats-collector/collector-grind-raid-runner.mjs");
const a="f3510000-0000-4000-8000-000000000001",b="f3510000-0000-4000-8000-000000000002",c="f3510000-0000-4000-8000-000000000003",d="f3510000-0000-4000-8000-000000000004";
const season={state:"ended",startTime:"20261204T070000.000Z",endTime:"20261207T070000.000Z",totalAttacks:6,members:[{tag:"#G9QL",attacks:6,attackLimit:5,bonusAttackLimit:1,capitalResourcesLooted:12000}]};
const payload={status:200,body:{items:[season,season]}};
test("Raid capture reads shared linked tag once but writes only explicitly eligible app scopes",async()=>{
 const {collectRaidEvidence}=await load(),reads=[],writes=[];
 const r=await collectRaidEvidence({linkedGroups:[["#2PYL",[a,b]],["#2PYL",[a]],["#8PYL",[c]]],eligibleClanIds:[a,b,d],
  read:async p=>{reads.push(p);return payload},record:async p=>writes.push(p),deadline:100000,now:()=>0});
 assert.deepEqual(reads,["/clans/%232PYL/capitalraidseasons?limit=5"]);
 assert.deepEqual(writes.map(x=>x.p_clan),[a,b]);assert.ok(writes.every(x=>x.p_tag==="#2PYL"&&x.p_seasons.length===1));
 assert.equal(r.successfulScopes,2);assert.equal(r.skippedScopes,1);assert.equal(r.validVariants,1);
 assert.doesNotMatch(JSON.stringify(r),/#2PYL|#G9QL|f351|12000/);
});
test("No authorization, invalid scope, budget exhaustion and ambiguous mappings never fetch",async()=>{
 const {collectRaidEvidence}=await load();let calls=0;
 const opts={linkedGroups:[["#2PYL",[a]]],eligibleClanIds:[],read:async()=>{calls++;return payload},record:async()=>{calls++},deadline:100000,now:()=>0};
 await collectRaidEvidence(opts);
 await collectRaidEvidence({...opts,eligibleClanIds:[a],deadline:21000});
 await collectRaidEvidence({...opts,eligibleClanIds:[a],maxWrites:0});
 await assert.rejects(collectRaidEvidence({...opts,linkedGroups:[["#2PYL",[a]],["#8PYL",[a]]],eligibleClanIds:[a]}),/ambiguous_raid_scope/);
 await assert.rejects(collectRaidEvidence({...opts,eligibleClanIds:["bad"]}),/invalid_raid_capture_context/);
 assert.equal(calls,0);
});
test("Provider failure and empty or malformed response are not zero-activity writes; later scopes remain isolated",async()=>{
 const {collectRaidEvidence}=await load(),writes=[];let calls=0;
 const r=await collectRaidEvidence({linkedGroups:[["#2PYL",[a]],["#8PYL",[b]],["#Q9QL",[c,d]]],eligibleClanIds:[a,b,c,d],
 read:async()=>{calls++;return calls===1?{status:429}:calls===2?{status:200,body:{items:[{...season,totalAttacks:7}]}}:payload},
 record:async p=>{writes.push(p.p_clan);if(p.p_clan===c)throw Error("secret upstream")},
 deadline:100000,now:()=>0});
 assert.deepEqual(writes,[c,d]);assert.equal(r.requests,3);assert.equal(r.readFailures,1);assert.equal(r.emptyScopes,1);
 assert.equal(r.writeFailures,1);assert.equal(r.successfulScopes,1);assert.doesNotMatch(JSON.stringify(r),/secret upstream/);
});
test("Deadline is checked again after provider read and before each tenant write",async()=>{
 const {collectRaidEvidence}=await load();let t=0;const writes=[];
 const r=await collectRaidEvidence({linkedGroups:[["#2PYL",[a,b]],["#8PYL",[c]]],eligibleClanIds:[a,b,c],
 read:async()=>{t=3000;return payload},record:async p=>{writes.push(p.p_clan);t=17000},deadline:28000,now:()=>t});
 assert.deepEqual(writes,[a]);assert.equal(r.requests,1);assert.equal(r.skippedScopes,2);
});

test("Optional Raid collection is off by default, after a deadline, and for stale linked tags",async()=>{
 const {runCampaignRaidCapture}=await load();let scopeReads=0;const writes=[],reads=[];
 const opts={linkedGroups:[["#2PYL",[a,b]],["#8PYL",[c]]],loadScopes:async()=>{scopeReads++;return [{clan_id:a,source_clash_tag:"#2PYL"},{clan_id:b,source_clash_tag:"#8PYL"},{clan_id:d,source_clash_tag:"#2PYL"}]},
 read:async p=>{reads.push(p);return payload},record:async p=>{writes.push(p);return {inserted:1,duplicates:0}},deadline:100000,now:()=>0};
 for(const enabled of [undefined,false,"false","TRUE","1"])assert.deepEqual(await runCampaignRaidCapture({...opts,enabled}),{enabled:false});
 assert.equal(scopeReads,0);
 assert.deepEqual(await runCampaignRaidCapture({...opts,enabled:"true",deadline:34000}),{enabled:true,status:"budget"});
 assert.equal(scopeReads,0);
 const r=await runCampaignRaidCapture({...opts,enabled:"true"});
 assert.equal(scopeReads,1);assert.equal(r.successfulScopes,1);assert.deepEqual(writes.map(x=>x.p_clan),[a]);assert.equal(reads.length,1);
});
test("Rechecked campaign closure is a skip rather than successful collection; scope failure is isolated",async()=>{
 const {runCampaignRaidCapture}=await load();
 const opts={enabled:"true",linkedGroups:[["#2PYL",[a]]],loadScopes:async()=>[{clan_id:a,source_clash_tag:"#2PYL"}],read:async()=>payload,record:async()=>({inserted:0,duplicates:0,skipped:"no_open_raid_scope"}),deadline:100000,now:()=>0};
 const r=await runCampaignRaidCapture(opts);assert.equal(r.successfulScopes,0);assert.equal(r.skippedScopes,1);
 assert.deepEqual(await runCampaignRaidCapture({...opts,loadScopes:async()=>{throw Error("sensitive source")}}),{enabled:true,status:"scope_unavailable"});
});
