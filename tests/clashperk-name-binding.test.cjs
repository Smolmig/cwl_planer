"use strict";
// Season exports carry the clan NAME but no tag. They are bound by name AND by overlap of the player tags with known
// (current or former) clan members. Strangers are never stored, unknown is never 0. Synthetic data only.
const {test,before}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const clan="#GYY2LGQ",NOW=Date.UTC(2026,11,18);
let E;
before(async()=>{E=await import("../cwl-clashperk-evidence.mjs")});
const HEAD="Name|Tag|Discord|Username|ID|Current Clan|Town Hall|Total Donated|Total Received|Total Attacks|Versus Attacks|Trophies Gained|Season-End Trophies|Versus-Trophies Gained|War-Stars Gained|CWL-Stars Gained|Gold Looted|Elixir Looted|Dark Elixir Looted|Clan Games|Capital Gold Looted|Capital Gold Contributed|Activity Score".split("|");
const row=(tag,clanName,donated=10)=>["N",tag,"discord","user",999,clanName,15,donated,null,100,2,-7,1200,0,9,7,0,1,2,500,40,20,999];
const season=(rows,name="2 Nov – 30 Nov 2026")=>[{name,rows:[HEAD,...rows]}];
const TAGS=["#8PYL","#9PYL","#QPYL","#2PYL","#LPYL","#GPYL"];
async function run(books,identity,{parsed={wars:[],attacks:[],missed:[],events:[]}}={}){
 const list=books.map((workbook,index)=>({workbook,index}));
 const {extra,skipped}=E.classifyBooks(list,clan,{automatic:true});
 return E.collectAutomaticEvidence(parsed,extra,clan,{now:NOW,skipped,identity});
}
const id=(known,names=["United Fighters"],accepted=[])=>({names,knownTags:new Set(known),accepted:new Set(accepted)});

test("without an identity the old behaviour stays: a tag-less Season export is not taken",async()=>{
 const r=await run([season([row(TAGS[0],"United Fighters")])],null);
 assert.equal(r.facts.length,0);
 assert.match(r.skipped[0].reason,/Clan nicht eindeutig/);
});

test("strong match: name and at least half of the tags known; only known players are stored, strangers stay unknown",async()=>{
 const rows=[row(TAGS[0],"United Fighters",5),row(TAGS[1],"United Fighters",0),row(TAGS[2],"Other Clan",7),row(TAGS[3],"Elsewhere",9)];
 const r=await run([season(rows)],id([TAGS[0],TAGS[1],TAGS[2]]));
 assert.equal(r.skipped.length,0);
 assert.deepEqual(r.facts.map(f=>f.subject).sort(),[TAGS[0],TAGS[1],TAGS[2]].sort());
 assert.ok(!r.facts.some(f=>f.subject===TAGS[3]),"a stranger must not enter the clan's statistics");
 assert.equal(r.facts.find(f=>f.subject===TAGS[1]).data.donated,0,"a real 0 stays 0");
 assert.ok(r.facts.every(f=>f.scope==="2026-11-02/2026-11-30"));
 assert.match(r.notes.join("\n"),/Clan per Name zugeordnet, 3 von 4 Spielern bekannt, übrige bleiben unbekannt/);
 assert.doesNotMatch(JSON.stringify(r),/discord|999/);
});

test("name matching ignores case, spacing and Unicode form",async()=>{
 const rows=[row(TAGS[0],"  united   FIGHTERS ")];
 const r=await run([season(rows)],id([TAGS[0]],["United Fighters"]));
 assert.equal(r.skipped.length,0);assert.equal(r.facts.length,1);
});

test("no overlap with known members is refused and cannot be confirmed; with no known members at all only an all-rows name match is confirmable",async()=>{
 const r=await run([season([row(TAGS[0],"United Fighters"),row(TAGS[1],"United Fighters")])],id([TAGS[5]]));
 assert.equal(r.facts.length,0);
 assert.equal(r.skipped[0].confirm,undefined);
 assert.match(r.skipped[0].reason,/Keine Überschneidung/);
 // even a conscious acceptance cannot override "no overlap"
 const forced=await run([season([row(TAGS[0],"United Fighters")])],id([TAGS[5]],["United Fighters"],[0]));
 assert.equal(forced.facts.length,0);
 // nothing known at all and not every row carries the clan name (past members elsewhere): refused
 const mixed=await run([season([row(TAGS[0],"United Fighters"),row(TAGS[1],"Elsewhere")])],id([]));
 assert.equal(mixed.facts.length,0);assert.match(mixed.skipped[0].reason,/Keine bekannten/);
 // nothing known at all but every row carries the clan name: confirmable, then all rows are stored
 const rows=[row(TAGS[0],"United Fighters"),row(TAGS[1],"United Fighters")];
 const ask=await run([season(rows)],id([]));
 assert.equal(ask.facts.length,0);assert.equal(ask.skipped[0].confirm.nameOnly,true);
 assert.match(ask.skipped[0].reason,/noch keine bekannten Clan-Mitglieder/);
 const ok=await run([season(rows)],id([],["United Fighters"],[0]));
 assert.deepEqual(ok.facts.map(f=>f.subject).sort(),[TAGS[0],TAGS[1]].sort());
 assert.match(ok.notes.join("\n"),/nur per Name zugeordnet/);
});

test("weak match (name differs, or fewer than half known) needs a conscious confirmation and still stores only known players",async()=>{
 const wrongName=[row(TAGS[0],"Totally Different"),row(TAGS[1],"Totally Different")];
 const few=[row(TAGS[0],"United Fighters"),row(TAGS[1],"x"),row(TAGS[2],"y"),row(TAGS[3],"z")];
 for(const [rows,pattern] of [[wrongName,/Clan-Name im Export passt nicht/],[few,/Nur 1 von 4 Einträgen tragen den Namen dieses Clans \(1 bekannt\)/]]){
  const first=await run([season(rows)],id([TAGS[0]]));
  assert.equal(first.facts.length,0);
  assert.ok(first.skipped[0].confirm,"marked as confirmable");
  assert.match(first.skipped[0].reason,pattern);
  assert.match(first.skipped[0].reason,/ausdrücklicher Bestätigung/);
  const accepted=await run([season(rows)],id([TAGS[0]],["United Fighters"],[0]));
  assert.equal(accepted.skipped.length,0);
  assert.deepEqual(accepted.facts.map(f=>f.subject),[TAGS[0]]);
 }
});

test("the selection itself proves known players: own attacks, missed rows and tag-bound War Stats; sheet and log names are paired with the tag",async()=>{
 const parsed={wars:[],attacks:[{attacker_tag:TAGS[0]}],missed:[{player_tag:TAGS[1]}],events:[{war_key:"cp:1",globalOrder:1,home:true,attacker_tag:TAGS[2]},{war_key:"cp:1",globalOrder:2,home:false,attacker_tag:TAGS[3]}]};
 const r=await run([season([row(TAGS[0],"United Fighters"),row(TAGS[1],"United Fighters"),row(TAGS[2],"United Fighters"),row(TAGS[3],"Enemy")])],
  {names:["United Fighters"],knownTags:new Set(),accepted:new Set()},{parsed});
 assert.deepEqual(r.facts.filter(f=>f.kind==="season").map(f=>f.subject).sort(),[TAGS[0],TAGS[1],TAGS[2]].sort(),"enemy hit attacker is not a clan member");
 const books=[{workbook:[{name:"United Fighters ("+clan+")",rows:[["x"]]}]},
  {workbook:[{name:"Other ("+"#QQQ"+")",rows:[["x"]]}]}];
 assert.deepEqual(E.clanNamesFromBooks(books,clan),["United Fighters"]);
 const log=[["Tag","Name","Position","Town Hall","War ID","Attack Order","Attacker Tag","Defender Tag","Stars","New Stars","Destruction","Defender Tag","Defender Name","Defender Position","Defender TH","Attacker Home Clan","Clan Tag","Clan Name"],
  ["a","b",1,1,1,1,"c","d",1,1,1,"d","e",1,1,1,clan,"Log Name"],["a","b",1,1,1,1,"c","d",1,1,1,"d","e",1,1,1,"#ZZZ","Foreign"]];
 assert.deepEqual(E.clanNamesFromBooks([{workbook:[{name:"Attack Log",rows:log}]}],clan),["Log Name"]);
});

test("Members: clan is matchable by name, but with no export date in the file nothing is stored and the reason says so",async()=>{
 const member=[{name:"All Members",rows:[("NAME|TAG|Discord|Username|ID|CLAN|ROLE|Trophies|League Tier|War Preference|Town-Hall|Rushed %|Lab Upgrades Done|Hero Upgrades Done").split("|"),
   ["A",TAGS[0],"d","u",1,"United Fighters","Mem",1200,"Gold","out",15,0,90,80]]},
  {name:"Units",rows:[["NAME","TAG","Town-Hall","Rushed %"],["A",TAGS[0],15,0]]},
  {name:"Equipment",rows:[["NAME","TAG","Town-Hall"],["A",TAGS[0],15]]}];
 const bound=await run([member],id([TAGS[0]]));
 assert.equal(bound.facts.length,0);
 assert.match(bound.skipped[0].reason,/Exportdatum fehlt/);
 const strangers=await run([member],id([TAGS[5]]));
 assert.match(strangers.skipped[0].reason,/Keine Überschneidung/);
 const none=await run([member],null);
 assert.match(none.skipped[0].reason,/nicht eindeutig belegt/);
});

test("browser flow builds the identity from the real selection and asks before anything is previewed",()=>{
 const src=fs.readFileSync(path.join(__dirname,"../cwl-stats.mjs"),"utf8");
 const ident=src.indexOf("const identity={"),collect=src.indexOf("collectAutomaticEvidence(parsed,extra,cleanTag(ctx.clanTag),{skipped,stored,identity})"),
  ask=src.indexOf("Clan-Zuordnung unsicher"),preview=src.indexOf("await prepare(plan)");
 assert.ok(ident>0&&ident<collect&&collect<ask&&ask<preview);
 assert.match(src,/clanNamesFromBooks\(books,cleanTag\(ctx\.clanTag\)\)/);
 assert.match(src,/ctx\.memberTags/);
});

test("a single name hit is no identity: feeder export with 1 of 3 names but 2 known players is weak; name majority AND half known is strong",async()=>{
 const feeder=[row(TAGS[0],"United Fighters"),row(TAGS[1],"Sister Clan"),row(TAGS[2],"Sister Clan")];
 const weak=await run([season(feeder)],id([TAGS[0],TAGS[1]]));
 assert.equal(weak.facts.length,0);
 assert.deepEqual({known:weak.skipped[0].confirm.known,total:weak.skipped[0].confirm.total,nameRows:weak.skipped[0].confirm.nameRows},{known:2,total:3,nameRows:1});
 assert.match(weak.skipped[0].reason,/Nur 1 von 3 Einträgen tragen den Namen dieses Clans \(2 bekannt\)/);
 const accepted=await run([season(feeder)],id([TAGS[0],TAGS[1]],["United Fighters"],[0]));
 assert.deepEqual(accepted.facts.map(f=>f.subject).sort(),[TAGS[0],TAGS[1]].sort(),"after a conscious yes only the known players");
 // majority of names but fewer than half of the players known: weak for the other reason
 const fewKnown=[row(TAGS[0],"United Fighters"),row(TAGS[1],"United Fighters"),row(TAGS[2],"United Fighters")];
 const w2=await run([season(fewKnown)],id([TAGS[0]]));
 assert.match(w2.skipped[0].reason,/Nur 1 von 3 Spielern sind aktuelle oder frühere Clan-Mitglieder/);
 // both majorities: strong, no dialog
 const strong=await run([season([row(TAGS[0],"United Fighters"),row(TAGS[1],"United Fighters"),row(TAGS[2],"Elsewhere")])],id([TAGS[0],TAGS[1]]));
 assert.equal(strong.skipped.length,0);assert.equal(strong.facts.length,2);
});

test("no clan name at all in the export is said so instead of 'does not match'",async()=>{
 const r=await run([season([row(TAGS[0],""),row(TAGS[1],"")])],id([TAGS[0],TAGS[1]]));
 assert.match(r.skipped[0].reason,/Der Export nennt keinen Clan-Namen \(2 von 2 Spielern sind bekannt\)/);
 assert.ok(r.skipped[0].confirm);
});

test("known players are read tenant-bound from the stored statistics, paged, and a failing read only means fewer players",async()=>{
 const {readKnownPlayerTags}=await import("../cwl-clashperk-import-db.mjs");
 const store={cwl_stat_attacks:[],cwl_stat_missed:[]};
 for(let i=0;i<1500;i++)store.cwl_stat_attacks.push({clan_id:"mine",war_key:"w"+i,attacker_tag:"#A"+i});
 store.cwl_stat_attacks.push({clan_id:"other",war_key:"w0",attacker_tag:"#FOREIGN"});
 store.cwl_stat_missed.push({clan_id:"mine",war_key:"w1",player_tag:"#FORMER"},{clan_id:"other",war_key:"w1",player_tag:"#FOREIGN2"});
 const calls=[],orders=[];
 const sb=(fail=null)=>({from(table){
  let rows=store[table],lo=0,hi=0;
  const q={select:()=>q,order:c=>{orders.push([table,c]);return q},eq:(c,v)=>{calls.push([table,c,v]);rows=rows.filter(r=>r[c]===v);return q},
   range:(a,b)=>Promise.resolve(fail===table?{data:null,error:{message:"x"}}:{data:rows.slice(a,b+1),error:null})};
  return q;}});
 const tags=await readKnownPlayerTags(sb(),"mine");
 assert.equal(tags.size,1501);assert.ok(tags.has("#FORMER")&&tags.has("#A1499"));
 assert.ok(!tags.has("#FOREIGN")&&!tags.has("#FOREIGN2"),"foreign clan rows never count");
 assert.ok(calls.length>=3&&calls.every(c=>c[1]==="clan_id"&&c[2]==="mine"));
 assert.deepEqual(orders.filter(o=>o[0]==="cwl_stat_attacks").slice(0,3).map(o=>o[1]),["war_key","attacker_tag","attack_order"],"deterministic paging");
 assert.deepEqual(orders.filter(o=>o[0]==="cwl_stat_missed").slice(0,2).map(o=>o[1]),["war_key","player_tag"]);
 assert.equal((await readKnownPlayerTags(sb("cwl_stat_attacks"),"mine")).size,1,"failed attack read: only the missed player");
 const broken={from(){throw Error("offline")}};
 assert.equal((await readKnownPlayerTags(broken,"mine")).size,0);
});
