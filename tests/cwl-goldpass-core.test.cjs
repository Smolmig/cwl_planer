"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const load=()=>import("../cwl-goldpass-core.mjs");
const own="#2PYL",a="#G9QL",b="#P9QL",enemy="#8PYL";
function round(day,state="warEnded",stars=3,tag=a){
 return {day,available:true,state,warTag:"#2PY"+["0","2","8","9","P","Y","L"][day-1],teamSize:1,
 clan:{tag:own,members:[{tag,name:"Same display name",attacks:stars===null?[]:[{attackerTag:tag,defenderTag:enemy,stars,destructionPercentage:stars===3?100:30}]}]},
 opponent:{tag:"#Q9QL",members:[{tag:enemy}]}};
}
const snapshot=(rounds,warCount=7)=>({season:"2026-11",clanTag:own,warCount,rounds});
test("Identity by tag, rotation, unknown attacks and duplicate rounds never create extra tickets",async()=>{
 const {collectRaffleEvidence,rafflePreview}=await load();
 const e=collectRaffleEvidence(snapshot([round(1,"warEnded",3,a),round(2,"warEnded",null,a),
  round(3,"inWar",null,b),round(4,"inWar",1,b),round(4,"inWar",1,b)]),own);
 assert.equal(e.players.length,2);
 assert.equal(e.players[0].appearances,2);assert.equal(e.players[0].missed,1);
 assert.equal(e.players[1].unknown,1);assert.equal(e.players[1].attacks,1);
 assert.equal(e.complete,false);assert.equal(rafflePreview(e).readyForReview,false);
 assert.equal(collectRaffleEvidence(snapshot([]),enemy),null);
});
test("No minimum: four attacks with three stars remain eligible, seven triples get more weight",async()=>{
 const {rafflePreview}=await load();
 const p=(tag,appearances,attacks,stars,one,two,three)=>({tag,appearances,attacks,stars,one,two,three});
 const e={complete:true,players:[p(a,4,4,3,1,1,0),p(b,7,7,21,0,0,7)]};
 const out=rafflePreview(e);
 assert.deepEqual(out.rows.map(x=>x.tickets),[1,15]);
 assert.equal(out.total,16);assert.equal(out.rows.reduce((s,x)=>s+x.probability,0),1);
 for(const minimum of [3,4]){
  const o=rafflePreview(e,{minimumType:"triples",minimum});
  assert.deepEqual(o.rows.map(x=>x.tickets),[0,15]);
 }
 const weighted=rafflePreview(e,{base:2,one:3,two:5,three:1,perStar:2});
 assert.deepEqual(weighted.rows.map(x=>x.tickets),[16,51]);
 const discord=rafflePreview(e,{requireDiscord:true},{[a]:{discord:true},[b]:{discord:true,organizer:true}});
 assert.deepEqual(discord.rows.map(x=>x.tickets),[1,0]);
 assert.equal(rafflePreview(e,{requireDiscord:true}).readyForReview,false);
 assert.equal(rafflePreview(e,{base:0,three:0}).total,0);
 assert.throws(()=>rafflePreview(e,{base:-1}),/invalid_weights/);
});
test("Five/seven ended rounds require consistent unique rosters and known attacks",async()=>{
 const {collectRaffleEvidence}=await load();
 for(const n of [5,7]){
  const rs=Array.from({length:n},(_,i)=>round(i+1));
  assert.equal(collectRaffleEvidence(snapshot(rs,n),own).complete,true);
  rs[n-1].clan.members[0].attacks[0].defenderTag="#R9QL";
  assert.equal(collectRaffleEvidence(snapshot(rs,n),own).complete,false);
 }
});
test("Test sampling rejects modulo bias and never chooses zero-ticket entries",async()=>{
 const {sampleRaffle}=await load();
 const preview={total:3,rows:[{tag:a,tickets:0},{tag:b,tickets:1},{tag:enemy,tickets:2}]};
 let calls=0;
 const source={getRandomValues(buf){buf[0]=calls++===0?0xffffffff:1;return buf}};
 assert.deepEqual(sampleRaffle(preview,source),{winnerTag:enemy,ticket:1,total:3});
 assert.equal(calls,2);
 assert.throws(()=>sampleRaffle({...preview,total:0},source),/invalid_draw/);
});

test("Balanced presets reward completed hits, respect rotation and scale to five rounds",async()=>{
 const {rafflePreview,RAFFLE_PRESETS}=await load();
 const p=(tag,appearances,attacks,stars,one,two,three)=>({tag,appearances,attacks,stars,one,two,three});
 const players=[p(a,7,7,21,0,0,7),p(b,7,7,20,0,1,6),p(enemy,5,5,15,0,0,5),p("#J9QL",7,4,12,0,0,4),p("#R9QL",7,0,0,0,0,0)];
 const e={complete:true,warCount:7,players};
 assert.deepEqual(rafflePreview(e,RAFFLE_PRESETS.balanced).rows.map(x=>x.tickets),[16,14,10,8,0]);
 assert.deepEqual(rafflePreview(e,RAFFLE_PRESETS.performance).rows.map(x=>x.tickets),[23,20,15,12,0]);
 assert.deepEqual(rafflePreview(e,RAFFLE_PRESETS.participation).rows.map(x=>x.tickets),[21,20,15,12,0]);
 assert.deepEqual(rafflePreview({...e,warCount:5,players:[players[2]]},RAFFLE_PRESETS.balanced).rows.map(x=>x.tickets),[12]);
 assert.throws(()=>rafflePreview(e,{perAttack:-1}),/invalid_weights/);
});

test("October template requires four triples and Discord, no starter tickets; legacy detection checks all fields",async()=>{
 const {RAFFLE_PRESETS,rafflePresetKey,rafflePreview,DEFAULT_RAFFLE_RULES}=await load();
 const p=(tag,n)=>({tag,appearances:7,attacks:n,stars:3*n,one:0,two:0,three:n});
 const e={complete:true,warCount:7,players:[p(a,3),p(b,6),p(enemy,7)]};
 const o=rafflePreview(e,RAFFLE_PRESETS.october,{[a]:{discord:true},[b]:{discord:true},[enemy]:{discord:true,organizer:true}});
 assert.deepEqual(o.rows.map(x=>x.tickets),[0,6,0]);assert.equal(o.total,6);
 assert.equal(rafflePresetKey(DEFAULT_RAFFLE_RULES),"custom");
 for(const [k,r] of Object.entries(RAFFLE_PRESETS))assert.equal(rafflePresetKey(r),k);
 assert.equal(rafflePresetKey({...RAFFLE_PRESETS.balanced,minimumType:"triples",minimum:3}),"custom");
 assert.equal(rafflePresetKey({...RAFFLE_PRESETS.balanced,requireDiscord:true}),"custom");
 assert.equal(rafflePreview(e,DEFAULT_RAFFLE_RULES).rows[1].tickets,13);
});

test("Fair recommendation rewards triples, modestly rewards additional attacks and gives every actual attacker a chance",async()=>{
 const {rafflePreview,RAFFLE_PRESETS,rafflePresetKey}=await load();
 const make=(tag,attacks,three)=>({tag,appearances:Math.max(attacks,1),attacks,three,two:attacks-three,one:0,stars:3*three+2*(attacks-three)});
 const players=[make(a,4,4),make(b,7,4),make(enemy,7,0),make("#J9QL",7,7),make("#R9QL",0,0)];
 const p=rafflePreview({warCount:7,complete:true,players},RAFFLE_PRESETS.fair);
 assert.deepEqual(p.rows.map(r=>r.tickets),[16,19,0,28,0]);
 assert.equal(rafflePresetKey(RAFFLE_PRESETS.fair),"fair");
 assert.equal(p.rows[2].eligible,false);assert.equal(p.rows[4].eligible,false);
 assert.equal(rafflePreview({warCount:5,complete:true,players:[make(a,4,4)]},RAFFLE_PRESETS.fair).total,16);
});

test("confirmed missed attack excludes by default, exception does not waive minimum or Discord",async()=>{
 const {rafflePreview,RAFFLE_PRESETS}=await load();
 const players=[{tag:a,appearances:5,attacks:4,stars:12,one:0,two:0,three:4,missed:1},
 {tag:b,appearances:5,attacks:4,stars:10,one:0,two:2,three:2,missed:0,unknown:1}];
 const e={complete:false,warCount:7,players},rules=RAFFLE_PRESETS.fair;
 assert.deepEqual(rafflePreview(e,rules).rows.map(p=>p.tickets),[0,0]);
 assert.deepEqual(rafflePreview(e,rules,{[a]:{missedException:true},[b]:{missedException:true}}).rows.map(p=>p.tickets),[16,0]);
 assert.equal(rafflePreview(e,{...rules,minimum:0}).rows[1].tickets,10);
 assert.equal(rafflePreview(e,{...rules,requireDiscord:true},{[a]:{missedException:true}}).rows[0].tickets,0);
 assert.equal(rafflePreview(e,{...rules,excludeMissed:false}).rows[0].tickets,16);
 assert.throws(()=>rafflePreview(e,{...rules,excludeMissed:"true"}),/invalid_weights/);
});
