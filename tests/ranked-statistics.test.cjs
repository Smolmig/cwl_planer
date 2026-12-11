"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const core=()=>import("../supabase/functions/coc-stats-collector/collector-ranked-snapshot.mjs");
const playerTag="#8PYL",clanTag="#2PYL",groupTag="#Q9QL",seasonId="1796014800";
const attackTrophies=[15,28,26,26,28,40,32,40,30,40,15,40,40,31,40,28,21,24,29,40,21,32,40,23];
const defenseTrophies=[13,9,18,11,11,12,14,0,13,20,12,9,0,12,21,13,17,13,15,0,16,14];
const profile={tag:playerTag,clan:{tag:clanTag},name:"Synthetisches Testprofil",townHallLevel:18,
  currentLeagueGroupTag:"#J9QL",currentLeagueSeasonId:1796619600,
  previousLeagueGroupTag:groupTag,previousLeagueSeasonId:Number(seasonId),
  leagueTier:{id:105000034,name:"Legend League III"}};
const fight=(trophies,stars)=>({trophies,stars,destructionPercentage:stars===3?100:80});
const response={
 members:[{playerTag,clanTag,attackWinCount:24,attackLoseCount:0,defenseWinCount:19,defenseLoseCount:3,leagueTrophies:1014}],
 attackLogs:attackTrophies.map((t,i)=>fight(t,t===40?3:i===0||i===10?1:2)),
 defenseLogs:defenseTrophies.map(t=>fight(t,t===0?3:2))
};
const historyResponse={items:[{leagueSeasonId:Number(seasonId),leagueTierId:105000034,leagueTrophies:1014,
  placement:29,maxBattles:24,attackWins:24,attackLosses:0,defenseWins:19,defenseLosses:3}]};
const context={playerTag,clanTag,groupTag,seasonId,profile,response,observedAt:"2026-12-11T12:00:00.000Z"};
test("Ranked signed trophy totals reconcile the Clash example without counting credits as fights",async()=>{
 const {normalizeRankedHistory,buildRankedTournament}=await core();
 const [history]=normalizeRankedHistory(profile,historyResponse);
 const previous=buildRankedTournament(context,{previous:true,history});
 assert.equal(previous.placement,29);
 assert.equal(previous.attack.count,24);
 assert.equal(previous.defense.count,22);
 assert.equal(previous.attack.trophies,729);
 assert.equal(previous.defense.trophies,263);
 assert.equal(previous.defense.totalTrophies,285);
 assert.equal(previous.defense.unloggedCredit,22);
 assert.equal(previous.defense.unloggedCreditSlots,2);
 assert.equal(previous.totalTrophies,1014);
 assert.equal(previous.defense.trophySamples,22);
 assert.equal(previous.defense.averageTrophies,263/22);
 assert.equal(previous.defense.tripleRate,3/22);
 assert.equal(previous.attack.tripleRate,8/24);
 assert.equal(previous.defenseRows.length,22);
 assert.equal(previous.attackRows.length,24);
});
test("Missing defenses use explicit counters, weekly limits and partial logs never fabricate credits",async()=>{
 const {normalizeRankedHistory,buildRankedTournament}=await core();
 const [history]=normalizeRankedHistory(profile,historyResponse);
 const partial=buildRankedTournament({...context,response:{...response,defenseLogs:[fight(12,2),{trophies:4}]}},
   {previous:true,history});
 assert.equal(partial.defense.count,22);
 assert.equal(partial.defense.complete,false);
 assert.equal(partial.defense.totalTrophies,null);
 assert.equal(partial.defense.unloggedCredit,null);
 assert.equal(partial.defenseRows[1].kind,"unknown");
 assert.equal(partial.defenseRows[1].stars,null);
 assert.equal(partial.defenseRows[1].trophies,4);
 assert.equal(partial.defense.tripleSamples,1);
 assert.equal(history.defense.tripleRate,null);
 assert.equal(buildRankedTournament({...context,clanTag:"#G9QL"},{previous:true,history}),null);
});
test("Legend I retains actual negative defense trophies and does not apply the weekly credit rule",async()=>{
 const {buildRankedTournament}=await core();
 const tournament=buildRankedTournament({...context,groupTag:"#J9QL",seasonId:"1796619600",
   profile:{...profile,leagueTier:{id:105000036,name:"Legend League I"}},
   response:{members:[{playerTag,clanTag,attackWinCount:0,attackLoseCount:0,defenseWinCount:0,defenseLoseCount:1,
     leagueTrophies:4960}],attackLogs:[],defenseLogs:[fight(-40,3)]}});
 assert.equal(tournament.mode,"legend1");
 assert.equal(tournament.attack.count,0);
 assert.equal(tournament.attack.limit,null);
 assert.equal(tournament.attack.averageStars,null);
 assert.equal(tournament.defense.totalTrophies,-40);
 assert.equal(tournament.trophyDifference,null);
});
test("Independent collector honors the lease, verifies scopes, stores history and backs off on 429",async()=>{
 const {collectRanked}=await import("../supabase/functions/coc-ranked-collector/collect.mjs");
 const target={clanId:"x",clanTag,playerTag,visit:2,historyDue:true};
 const calls=[], reads=[];
 const rpc=async(name,args)=>{
   calls.push([name,args]);
   if(name==="cwl_ranked_claim")return {lease:"leased",targets:[target]};
   return true;
 };
 const read=async path=>{
   reads.push(path);
   if(path.endsWith("battlelog"))return {status:200,body:{items:[]}};
   if(path.endsWith("leaguehistory"))return {status:200,body:historyResponse};
   if(path.startsWith("/players"))return {status:200,body:profile};
   if(path.includes(groupTag.slice(1)))return {status:200,body:response};
   if(path.includes("J9QL"))return {status:429};
   throw Error("unrecognized path");
 };
 const report=await collectRanked({rpc,read,now:()=>Date.parse("2026-12-11T12:00:00Z")});
 assert.equal(report.rateLimited,true);
 assert.equal(report.snapshots,2);
 assert.equal(calls.find(([name])=>name==="cwl_ranked_record")[1].p_state,"rate_limited");
 assert.deepEqual(calls.at(-1),["cwl_ranked_release",{p_lease:"leased",p_rate_limited:true}]);
 assert.ok(reads.length<=5);
 const idle=await collectRanked({rpc:async()=>null,read:async()=>assert.fail("no active claim")});
 assert.deepEqual(idle,{status:"idle"});
});
test("Battlelog enriches only an unambiguous ranked fight and never creates another fight",async()=>{
 const {normalizeRankedHistory,buildRankedTournament}=await core();
 const [history]=normalizeRankedHistory(profile,historyResponse);
 const recorded={...response.attackLogs[0],opponentPlayerTag:"#P9QL",creationTime:"2026-12-01T10:15:00Z"};
 const match={attack:true,battleType:"ranked",battleTimestamp:"20261201T101500.000Z",
  opponentPlayerTag:"#P9QL",stars:recorded.stars,destructionPercentage:recorded.destructionPercentage,
  battleTime:161,opponentTownHallLevel:19};
 const box={...context,response:{...response,attackLogs:[recorded,...response.attackLogs.slice(1)]}};
 const enriched=buildRankedTournament(box,{previous:true,history,battleLog:[match]});
 assert.equal(enriched.attackRows[0].duration,161);
 assert.equal(enriched.attackRows[0].opponentTownHall,19);
 assert.equal(enriched.attack.averageDuration,161);
 assert.equal(enriched.attack.durationSamples,1);
 for(const battleLog of [[match,match],[{...match,attack:false}],[{...match,battleType:"homevillage"}],[{...match,opponentPlayerTag:"#J9QL"}]]) {
  const unknown=buildRankedTournament(box,{previous:true,history,battleLog});
  assert.equal(unknown.attackRows[0].duration,null);
  assert.equal(unknown.attackRows.length,24);
 }
});
