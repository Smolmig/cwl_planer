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
  if(path.startsWith("cwl_stat_wars?"))return [{clan_id:clanId,war_key:warKey,source_clash_tag:clanTag,war_type:"normal"}];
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

const otherOwner="44444444-4444-4444-8444-444444444444",foreignClan="55555555-5555-4555-8555-555555555555";
function explicitEditorScope(){
 const x=candidateScope();x.clans[1].owner_user_id=otherOwner;x.memberships[1].role="editor";return x;
}
test("shadow scope recognizes explicit editor access without trusting similarly named unrelated clans",async()=>{
 const {selectTargetOwnerReadableHistoryScope:select}=await linkedPolicy();
 const x=explicitEditorScope(),r=select(x);
 assert.equal(r.ok,true);assert.equal(r.sources[1].role,"editor");assert.equal(r.sources[1].sourceOwnerId,otherOwner);
 for(const changed of [
   {...x,clans:[...x.clans,{id:foreignClan,clash_tag:"#PQL",owner_user_id:otherOwner}]},
   {...x,memberships:[x.memberships[0],{...x.memberships[1],role:"viewer"}]},
   {...x,memberships:[x.memberships[0],{...x.memberships[1],role:"owner"}]},
   {...x,memberships:[x.memberships[0],{...x.memberships[1],user_id:otherOwner}]},
   {...x,memberships:[x.memberships[0]]},
   {...x,clans:[{...x.clans[0],owner_user_id:otherOwner},x.clans[1]]}
 ]){const denied=select(changed);assert.equal(denied.ok,false);assert.deepEqual(denied.sources,[])}
});
const alphabet="0289PYLQGRJCUV",warTag=i=>"#Q"+alphabet[Math.floor(i/13)%13]+alphabet[i%13];
function groupArchive(id,ct,season,seed,finished=5){
 const opponents=Array.from({length:5},(_,i)=>warTag(seed+i+5));
 return {clan_id:id,clan_tag:ct,season,updated_at:season+"-04T00:00:00Z",
  group_json:{season,clanTag:ct,clans:[ct,...opponents].map(tag=>({tag})),
   rounds:Array.from({length:5},(_,i)=>({day:i+1,matches:[{available:true,warTag:warTag(seed+i),
   state:i<finished?"warEnded":"preparation",teamSize:15,clan:{tag:ct},opponent:{tag:opponents[i]}}]}))}};
}
function shadowFixture({revoke=false,foreignRow=false,foreignWar=false,foreignMembership=false,transfer=false,overlap=false}={}){
 const x=explicitEditorScope(),queries=[],asOf=Date.UTC(2027,0,5),player="#PYL",linkedTag="#PGR";
 const own=groupArchive(clanId,clanTag,"2026-12",10),dec=groupArchive(linked,linkedTag,"2026-12",30),
  nov=groupArchive(linked,linkedTag,"2026-11",50),jan=groupArchive(linked,linkedTag,"2027-01",70,1);
 if(overlap)dec.group_json.rounds[0].matches[0].warTag=own.group_json.rounds[0].matches[0].warTag;
 const archives={[clanId]:[own],[linked]:[jan,dec,nov]};
 const war=(g,day=0)=>({clan_id:g.clan_id,source_clash_tag:g.clan_tag,war_key:"cwl:"+g.group_json.rounds[day].matches[0].warTag,
  war_type:"cwl",source:"api",finalized:true,started_at:g.season+"-02T00:00:00Z",updated_at:g.updated_at,
  missed_log_complete:true,team_size:15,roster_tags:[player],opponent_tag:g.group_json.rounds[day].matches[0].opponent.tag});
 const main=war(own),old=war(nov),fresh=war(dec),running=war(jan);
 const cw={...fresh,war_key:"normal:fixture",war_type:"normal",started_at:"2026-12-20T00:00:00Z",updated_at:"2026-12-21T00:00:00Z"};
 const allWars={[clanId]:[main],[linked]:[old,fresh,running,cw]};
 const hits=w=>({clan_id:w.clan_id,war_key:w.war_key,attacker_tag:player,defender_tag:"#PQQ",attack_order:1,
  attacker_th:18,defender_th:18,stars:3,destruction:100,created_at:w.updated_at});
 let permissionReads=0;
 const rest=async(_settings,path,options)=>{
  assert.equal(options,undefined,"shadow must not issue writes");queries.push(path);
  const [table,query]=path.split("?"),q=new URLSearchParams(query);
  if(table==="cwl_clan_memberships"){
   permissionReads++;
   assert.equal(q.get("user_id"),"eq."+owner);assert.equal(q.get("role"),"in.(owner,editor)");
   if(foreignMembership)return [{...x.memberships[0],user_id:otherOwner}];
   return revoke&&permissionReads>1?x.memberships.slice(0,1):x.memberships;
  }
  if(table==="cwl_clans"){
   const expected=revoke&&permissionReads>1?[clanId]:[clanId,linked];
   assert.equal(q.get("id"),"in.("+expected.join(",")+")");
   return x.clans.filter(c=>expected.includes(c.id)).map(c=>transfer&&permissionReads>1&&c.id===linked?{...c,owner_user_id:foreignClan}:c);
  }
  const id=q.get("clan_id")?.slice(3);
  assert.ok([clanId,linked].includes(id),"history reads must be explicitly tenant-scoped");
  if(table==="cwl_group_archives")return archives[id];
  if(table==="cwl_stat_wars")return allWars[id].concat(foreignWar&&id===linked?[{...fresh,clan_id:foreignClan,source_clash_tag:"#PQL"}]:[]);
  if(table==="cwl_stat_attacks")return allWars[id].map(hits).concat(foreignRow&&id===linked?[{...hits(fresh),clan_id:foreignClan}]:[]);
  if(table==="cwl_stat_missed")return [];
  throw Error("unexpected table "+table);
 };
 return {queries,args:{rest,settings:{},context:{clanId,clanTag,ownerId:owner},asOf,activeSeason:"2027-01",deadline:Date.now()+120000},keys:{main:main.war_key,fresh:fresh.war_key,running:running.war_key,cw:cw.war_key,old:old.war_key}};
}
const shadowLoader=()=>import("../supabase/functions/coc-stats-collector/collector-strategic-linked-shadow.mjs");
test("shadow loader reads only confirmed memberships and merges exact primary season, live finalized days and 30-day CW",async()=>{
 const {loadLinkedShadowHistory}=await shadowLoader(),{args,queries,keys}=shadowFixture();
 const r=await loadLinkedShadowHistory(args);assert.equal(r.ok,true,r.reason);
 assert.deepEqual(r.authorizedClanIds,[clanId,linked]);assert.equal(r.cwlScope.completedSeason,"2026-12");
 assert.deepEqual(new Set(r.history.wars.map(w=>w.war_key)),new Set([clanTag+"|"+keys.main,"#PGR|"+keys.fresh,"#PGR|"+keys.running,"#PGR|"+keys.cw]));
 assert.equal(r.history.attacks.length,4);assert.ok(!r.history.wars.some(w=>w.war_key.endsWith(keys.old)));
 assert.ok(r.cwlScope.activeWarKeys.includes("#PGR|"+keys.running));
 assert.ok(queries.every(q=>!q.includes(foreignClan)));assert.equal(queries.filter(q=>q.startsWith("cwl_clan_memberships?")).length,2);
});
test("shadow loader fails closed on revoked access, transfer, foreign rows and cross-clan duplicate player/war",async()=>{
 const {loadLinkedShadowHistory}=await shadowLoader();
 for(const [options,reason] of [[{revoke:true},"scope_changed"],[{transfer:true},"scope_changed"],[{foreignRow:true},"history_unavailable"],[{foreignWar:true},"history_unavailable"],[{foreignMembership:true},"scope_unverified"],[{overlap:true},"history_conflict"]]){
  const {args,queries}=shadowFixture(options),r=await loadLinkedShadowHistory(args);
  assert.equal(r.ok,false,JSON.stringify(options));assert.equal(r.reason,reason);assert.equal(r.history,undefined);
  if(options.foreignMembership)assert.equal(queries.length,1);
 }
});
