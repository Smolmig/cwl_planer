"use strict";
// Browser import: compact overview before confirming and read-back after the commit. Synthetic data only.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const path=require("node:path");
const fs=require("node:fs");
const {pathToFileURL}=require("node:url");
const {JSDOM}=require("jsdom");
const root=path.resolve(__dirname,"..");
const xlsx=()=>import(pathToFileURL(path.join(root,"cwl-clashperk-xlsx.mjs")).href);
const db=()=>import(pathToFileURL(path.join(root,"cwl-clashperk-import-db.mjs")).href);
global.DOMParser=new JSDOM("<!doctype html><html><body></body></html>").window.DOMParser;
const tag="#99JP2RL2";
const header=["Tag","Name","Position","Town Hall","War ID","Attack Order","Attacker Tag","Defender Tag","Stars","New Stars","Destruction",
 "Defender Tag","Defender Name","Defender Position","Defender TH","Attacker Home Clan","Clan Tag","Clan Name","Clan League/Level",
 "Enemy Clan Tag","Enemy Clan Name","Enemy Clan League/Level","War Start Time","Team Size","War Type"];
const missedHeader=["Name","Tag","Clan","Enemy Clan","War ID","Ended","War Type","Team Size","Missed"];
const hit=(warId,order,attacker,stars,dest)=>[attacker,"Example",1,18,warId,order,attacker,"#2PYL",stars,stars,dest,"#2PYL","Enemy",1,18,1,
 tag,"United Fighters","Master I","#2QPYL","Opponent","Master I",46000+warId,2,"normal"];
const sheet=rows=>({name:"United Fighters (#99JP2RL2)",rows:[header,...rows]});
const missed=rows=>({name:"Missed Attacks",rows:[missedHeader,...rows]});
async function plan(){
 const {parseClashPerkSheets}=await xlsx();
 const {planClashPerkMerge}=await db();
 const parsed=parseClashPerkSheets([sheet([hit(1,1,"#8PYL",3,100),hit(1,2,"#8PYL",2,87.5),hit(2,1,"#9PYL",1,40)]),
  missed([["M","#QPYL","United Fighters","Opponent",2,46003,"Regular",2,1]])],tag);
 return {parsed,plan:planClashPerkMerge(parsed,[])};
}
// In-memory stand-in for the three tables, exactly as the commit would have stored the plan.
function storage(p,{facts=null,previewAnswer}={}){
 const own=rows=>rows.map(r=>({clan_id:"clan-id",...r}));
 const t={
  cwl_stat_wars:own(p.insert.concat(p.extend).map(w=>({...w}))),
  cwl_stat_attacks:own(p.attacks.map(a=>({...a,destruction:Math.round(a.destruction)}))),
  cwl_stat_missed:own(p.missed.map(m=>({...m})))
 };
 const filters=[];
 const sb={
  from(table){
   let rows=t[table],lo=0,hi=1e9;
   if(!rows)throw Error("unexpected table "+table);
   const q={select:()=>q,order:()=>q,
    eq:(c,v)=>{filters.push([table,c,v]);rows=rows.filter(r=>r[c]===v);return q},
    in:(_c,keys)=>{rows=rows.filter(r=>keys.includes(r.war_key));return q},
    range:(a,b)=>{lo=a;hi=b;return Promise.resolve({data:rows.slice(lo,hi+1),error:null})}};
   return q;
  },
  rpc(name){
   assert.equal(name,"cwl_clashperk_batch");
   return Promise.resolve(previewAnswer?{data:previewAnswer,error:null}:{data:null,error:{message:"x"}});
  }
 };
 return {t,sb,filters};
}

test("overview shows counts per kind, grouped skip reasons, omissions and the 'unknown is never 0' rule without names",async()=>{
 const {importOverview}=await db();
 const {parsed,plan:p}=await plan();
 const text=importOverview({fileCount:17,duplicates:1,
  skipped:[{index:5,label:"Letzte Kriege",reason:"Zeitraum nicht eindeutig"},{index:6,label:"Letzte Kriege",reason:"Zeitraum nicht eindeutig"},
   {index:12,label:"Saison",reason:"Clan nicht eindeutig im Export belegt"}],
  plan:{...p,facts:[{kind:"hit"},{kind:"hit"},{kind:"round"},{kind:"zzz"}],review:{added:3,enriched:1,identical:0}},
  parsed:{...parsed,unmatchedMissed:111,ignoredRecentWars:1},conflicts:2});
 assert.match(text,/^Auf einen Blick\n/);
 assert.match(text,/Dateien: 17 · ausgewertet 13 · nicht übernommen 3 · Duplikate 1\n/);
 assert.match(text,/2 Kriege · 3 eigene Angriffe · 1 Missed-Einträge \(Summe 1\) · 3 neue und 1 ergänzbare Zusatzbelege/);
 assert.match(text,/2 Angriffsbelege, 1 CWL-Runden, 1 zzz/);
 assert.match(text,/Nicht übernommen · Letzte Kriege \(2 Dateien\): Zeitraum nicht eindeutig/);
 assert.match(text,/Nicht übernommen · Saison \(1 Datei\)/);
 assert.match(text,/Ausgelassen: 111 Missed-Einträge ohne passenden Attack-Log-Krieg · 1 laufende oder sehr neue Kriege · 2 Konflikte/);
 assert.match(text,/nie als 0 gewertet/);
 assert.doesNotMatch(text,/#8PYL|Example|United Fighters/);
 const none=importOverview({fileCount:1,plan:{insert:[],extend:[],attacks:[],missed:[]},parsed:{}});
 assert.match(none,/nichts Neues/);
 assert.doesNotMatch(none,/Ausgelassen|Nicht übernommen ·/);
});

test("read-back confirms exactly what was stored, including legacy attack numbers and rounding",async()=>{
 const {verifyStoredImport,verificationText}=await db();
 const {plan:p}=await plan();
 const {t,sb}=storage(p);
 t.cwl_stat_attacks.forEach(a=>{a.attack_order=a.attack_order+10}); // numbering may be reconciled by the server
 const v=await verifyStoredImport(sb,"clan-id",tag,p);
 assert.equal(v.status,"verified");
 assert.deepEqual(v.checked,{wars:2,attacks:3,missed:1,evidence:0});
 assert.match(verificationText(v),/^Gespeichert und geprüft: 2 Kriege, 3 Angriffe, 1 Missed-Einträge wurden/);
});

test("read-back detects a changed star, a missing attack, a missed count and a missing war (negative controls)",async()=>{
 const {verifyStoredImport,verificationText}=await db();
 const {plan:p}=await plan();
 for(const [mutate,expected] of [
  [t=>{t.cwl_stat_attacks[0].stars-=1},/1 eigene Angriffe/],
  [t=>{t.cwl_stat_attacks[1].destruction=50},/1 eigene Angriffe/],
  [t=>{t.cwl_stat_attacks.pop()},/1 eigene Angriffe/],
  [t=>{t.cwl_stat_missed[0].missed_count=2},/1 Missed-Einträge/],
  [t=>{t.cwl_stat_missed.length=0},/1 Missed-Einträge/],
  [t=>{t.cwl_stat_wars.pop()},/1 Kriege fehlen/]
 ]){
  const {t,sb}=storage(p);mutate(t);
  const v=await verifyStoredImport(sb,"clan-id",tag,p);
  assert.equal(v.status,"mismatch");
  assert.match(v.problems.join(";"),expected);
  assert.match(verificationText(v),/Gespeichert, aber die Rückprüfung weicht ab/);
 }
});

test("evidence is verified through the server preview: everything identical, nothing to add or conflicting",async()=>{
 const {verifyStoredImport}=await db();
 const {plan:p}=await plan();
 const withFacts={...p,facts:[{kind:"round"},{kind:"round"}],review:{revision:"r",added:2,enriched:0,identical:0}};
 const ok=storage(p,{previewAnswer:{revision:"r2",added:0,enriched:0,identical:2,conflicts:0}});
 assert.equal((await verifyStoredImport(ok.sb,"clan-id",tag,withFacts)).status,"verified");
 for(const answer of [{added:1,enriched:0,identical:1,conflicts:0},{added:0,enriched:1,identical:1,conflicts:0},
  {added:0,enriched:0,identical:1,conflicts:1}]){
  const bad=storage(p,{previewAnswer:{revision:"r2",...answer}});
  const v=await verifyStoredImport(bad.sb,"clan-id",tag,withFacts);
  assert.equal(v.status,"mismatch");assert.match(v.problems[0],/Belege sind nicht wie bestätigt/);
 }
});

test("unreadable read-back is never reported as verified and never throws",async()=>{
 const {verifyStoredImport,verificationText}=await db();
 const {plan:p}=await plan();
 const sb={from(){throw Error("offline")},rpc(){throw Error("offline")}};
 const v=await verifyStoredImport(sb,"c",tag,p);
 assert.equal(v.status,"unreadable");
 assert.doesNotMatch(verificationText(v),/Gespeichert und geprüft/);
 assert.match(verificationText(v),/nicht bestätigt/);
 const rpcFail=storage(p);
 const withFacts={...p,facts:[{kind:"round"}],review:{revision:"r",added:1,enriched:0,identical:0}};
 assert.equal((await verifyStoredImport(rpcFail.sb,"clan-id",tag,withFacts)).status,"unreadable");
});

test("browser flow wires overview before the confirmation and the read-back after commit and reload",()=>{
 const src=fs.readFileSync(path.join(root,"cwl-stats.mjs"),"utf8");
 const ov=src.indexOf("importOverview({"),confirm=src.indexOf("confirmAction(summary"),
  commit=src.indexOf("await commitClashPerkMerge(sb,plan"),reload=src.indexOf("await load(true);",commit),
  verify=src.indexOf("verifyStoredImport(sb,clanId",commit);
 assert.ok(ov>0&&ov<confirm,"overview is part of the text the user confirms");
 assert.ok(commit<reload&&reload<verify,"read-back happens after the commit and the forced reload");
 assert.match(src,/verification\.status==="verified"\?"success":verification\.status==="mismatch"\?"error":"status"/);
});

test("read-back is bound to the clan: a matching row of ANOTHER clan cannot hide a missing own row",async()=>{
 const {verifyStoredImport}=await db();
 const {plan:p}=await plan();
 const {t,sb,filters}=storage(p);
 const removed=t.cwl_stat_attacks.pop();
 t.cwl_stat_attacks.push({...removed,clan_id:"other-clan"});
 const v=await verifyStoredImport(sb,"clan-id",tag,p);
 assert.equal(v.status,"mismatch");assert.match(v.problems.join(";"),/1 eigene Angriffe/);
 assert.ok(filters.length>=3&&filters.every(f=>f[1]==="clan_id"&&f[2]==="clan-id"),"every read filters by clan_id");
});
