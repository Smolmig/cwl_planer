"use strict";
// Clan Members must work in any order: as the very first import (no wars yet), together with war files in one
// selection, and before a later war import. Synthetic data only.
const {test,before}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {JSDOM}=require("jsdom");
const root=path.resolve(__dirname,"..");
const load=f=>import(require("node:url").pathToFileURL(path.join(root,f)).href);
global.DOMParser=new JSDOM("").window.DOMParser;
const clan="#99JP2RL2",NOW=Date.UTC(2026,11,18);
let X,E;
before(async()=>{X=await load("cwl-clashperk-xlsx.mjs");E=await load("cwl-clashperk-evidence.mjs")});

const header=["Tag","Name","Position","Town Hall","War ID","Attack Order","Attacker Tag","Defender Tag","Stars","New Stars","Destruction",
 "Defender Tag","Defender Name","Defender Position","Defender TH","Attacker Home Clan","Clan Tag","Clan Name","Clan League/Level",
 "Enemy Clan Tag","Enemy Clan Name","Enemy Clan League/Level","War Start Time","Team Size","War Type"];
const hit=(warId,attacker)=>[attacker,"E",1,18,warId,1,attacker,"#2PYL",3,3,100,"#2PYL","Enemy",1,18,1,clan,"United Fighters","Master I","#2QPYL","Opponent","Master I",46000+warId,2,"normal"];
const attackLog=()=>[{name:"United Fighters (#99JP2RL2)",rows:[header,hit(1,"#8PYL"),hit(2,"#9PYL")]}];
const HEAD="NAME|TAG|Discord|Username|ID|CLAN|ROLE|Trophies|League Tier|War Preference|Town-Hall|Rushed %|Lab Upgrades Done|Hero Upgrades Done|Gold Grab".split("|");
const row=(tag,name)=>["A",tag,"d","u",1,name,"Mem",1200,"Gold","out",15,0,90,80,1234];
const members=rows=>[{name:"All Members",rows:[HEAD,...rows]},
 {name:"Units",rows:[["NAME","TAG","Town-Hall","Rushed %"],...rows.map(r=>["A",r[1],15,0])]},
 {name:"Equipment",rows:[["NAME","TAG","Town-Hall"],...rows.map(r=>["A",r[1],15])]}];
const MEMBERS=()=>members([row("#8PYL","United Fighters"),row("#9PYL","United Fighters"),row("#QPYL","United Fighters")]);

// Exactly the order of cwl-stats.mjs: classify, parse, bounds from stored + selected wars, evidence with identity.
async function run(books,{roster=[],old=[],dates=[],accepted=[]}={}){
 const list=books.map((workbook,index)=>({workbook,index}));
 const {history,extra,skipped}=E.classifyBooks(list,clan,{automatic:true});
 const sheets=history.filter(s=>s.rows.length>1);
 const parsed=sheets.length?X.parseClashPerkSheets(sheets,clan,{now:NOW,existingWars:old}):{wars:[],attacks:[],missed:[],events:[],warnings:[]};
 const identity={names:E.clanNamesFromBooks(list,clan),knownTags:new Set(roster),accepted:new Set(accepted),
  dates:new Map(dates),fileDates:new Map(),bounds:E.exportDateBounds({now:NOW,wars:[...old,...parsed.wars]})};
 const evidence=await E.collectAutomaticEvidence(parsed,extra,clan,{now:NOW,skipped,identity});
 return {parsed,identity,evidence,members:evidence.facts.filter(f=>f.kind==="member")};
}

test("1) Members alone as the very first import: the roster is the comparison, bounds fall back to 2020-01-01, date is chosen once",async()=>{
 const first=await run([MEMBERS()],{roster:["#8PYL","#9PYL","#QPYL"]});
 assert.equal(first.members.length,0,"no date, no storing");
 assert.equal(first.identity.bounds.min,"2020-01-01");assert.equal(first.identity.bounds.oldestProven,false);
 assert.equal(first.evidence.skipped[0].needsDate.known,3);
 assert.match(E.validateExportDate("2019-12-31",first.identity.bounds),/ältesten belegten Datum/);
 assert.equal(E.validateExportDate("2026-12-15",first.identity.bounds),null);
 const done=await run([MEMBERS()],{roster:["#8PYL","#9PYL","#QPYL"],dates:[[0,"2026-12-15"]]});
 assert.deepEqual(done.members.map(f=>f.subject).sort(),["#8PYL","#9PYL","#QPYL"]);
 assert.ok(done.members.every(f=>f.scope==="2026-12-15"));
});

test("1b) Members alone in a brand-new clan (no roster, no history): bound by name only if EVERY row carries the clan name, after confirmation",async()=>{
 const need=await run([MEMBERS()],{roster:[],old:[]});
 // the name pairing needs a source: no attack log in the selection, so no name is known and nothing can be bound
 assert.match(need.evidence.skipped[0].reason,/Keine bekannten/);
 const list=[{workbook:MEMBERS(),index:0}];
 const {extra,skipped}=E.classifyBooks(list,clan,{automatic:true});
 const empty={wars:[],attacks:[],missed:[],events:[]};
 const identity=(names,rows)=>({names,knownTags:new Set(),accepted:new Set(),dates:new Map(),fileDates:new Map(),bounds:E.exportDateBounds({now:NOW})});
 const withName=await E.collectAutomaticEvidence(empty,extra,clan,{now:NOW,skipped,identity:identity(["United Fighters"])});
 const req=withName.skipped[0].needsDate;
 assert.equal(req.nameOnly,true);assert.match(req.warn,/noch keine bekannten Clan-Mitglieder/);
 const ok=identity(["United Fighters"]);ok.dates.set(0,"2026-12-15");
 const stored=await E.collectAutomaticEvidence(empty,extra,clan,{now:NOW,skipped,identity:ok});
 assert.equal(stored.facts.length,3);
 assert.match(stored.notes.join("\n"),/Clan nur per Name zugeordnet/);
 // one foreign row, or another clan name: refused, never stored
 const mixed=E.classifyBooks([{workbook:members([row("#8PYL","United Fighters"),row("#9PYL","Someone Else")]),index:0}],clan,{automatic:true});
 const refused=await E.collectAutomaticEvidence(empty,mixed.extra,clan,{now:NOW,skipped:mixed.skipped,identity:ok});
 assert.equal(refused.facts.length,0);assert.match(refused.skipped[0].reason,/Keine bekannten/);
 const other=await E.collectAutomaticEvidence(empty,extra,clan,{now:NOW,skipped,identity:{...ok,names:["Other Clan"]}});
 assert.equal(other.facts.length,0);
});

test("2) Members together with war files: the selected wars set the lower bound and prove the players",async()=>{
 const books=[attackLog(),MEMBERS()];
 const need=await run(books);
 const wars=need.parsed.wars.map(w=>w.started_at.slice(0,10)).sort();
 assert.ok(wars.length===2);
 assert.equal(need.identity.bounds.min,wars[0]);assert.equal(need.identity.bounds.oldestProven,true);
 assert.equal(need.evidence.skipped.find(s=>s.needsDate).needsDate.known,2,"attackers of the selection are known without any roster");
 const before=new Date(Date.parse(wars[0])-86400000).toISOString().slice(0,10);
 assert.match(E.validateExportDate(before,need.identity.bounds),/ältesten belegten Datum/);
 const done=await run(books,{dates:[[1,"2026-12-15"]]});
 assert.deepEqual(done.members.map(f=>f.subject).sort(),["#8PYL","#9PYL"],"only players proven by this selection; the third stays unknown");
 const refused=await run(books,{dates:[[1,before]]});
 assert.equal(refused.members.length,0);assert.match(refused.evidence.skipped.find(s=>/ältesten/.test(s.reason)).reason,/ältesten belegten Datum/);
});

test("3) Members before a later war import: same stored facts, later wars neither need nor change the snapshot",async()=>{
 const roster=["#8PYL","#9PYL","#QPYL"];
 const alone=await run([MEMBERS()],{roster,dates:[[0,"2026-12-15"]]});
 // later: the wars arrive in a separate selection; stored wars then raise the lower bound for the NEXT undated file only
 const later=await run([attackLog()],{roster});
 assert.equal(later.members.length,0,"a war-only selection creates no member snapshot");
 const stored=later.parsed.wars.map(w=>({...w,source:"import",finalized:true}));
 const again=await run([MEMBERS()],{roster,old:stored,dates:[[0,"2026-12-15"]]});
 assert.deepEqual(again.members,alone.members,"the same file gives the same facts in any order, so the server reports it as identical");
 assert.equal(again.identity.bounds.min,stored.map(w=>w.started_at.slice(0,10)).sort()[0]);
 // and together with the wars (same known players) the facts for the common players are unchanged
 const together=await run([attackLog(),MEMBERS()],{roster,dates:[[1,"2026-12-15"]]});
 assert.deepEqual(together.members,alone.members);
});

test("the browser flow takes the lower bound from stored AND selected wars",()=>{
 const src=fs.readFileSync(path.join(root,"cwl-stats.mjs"),"utf8");
 assert.match(src,/exportDateBounds\(\{now:Date\.now\(\),wars:\[\.\.\.old,\.\.\.parsed\.wars\]\}\)/);
 assert.match(src,/nameOnly/);
});
