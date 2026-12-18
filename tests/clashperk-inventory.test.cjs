const {test}=require("node:test");
const assert=require("node:assert/strict");
const {spawnSync}=require("node:child_process");
const path=require("node:path");
const fs=require("node:fs"),os=require("node:os");
// The independent stdlib inventory must reproduce the numbers DEFINED by the synthetic Aurora generator
// (scripts/staging/fixtures.py): 11 workbooks, 1 regular attack, 7 CWL rounds x 2 sides, 2 missed records.
test("independent original inventory matches the synthetic fixture definition and leaks no tags or names",()=>{
 const r=spawnSync("python3",["-I",path.join(__dirname,"../scripts/clashperk/original-inventory.py"),
  path.join(__dirname,"../scripts/staging-uat/Aurora.zip")],{encoding:"utf8"});
 assert.equal(r.status,0,r.stderr);
 const d=JSON.parse(r.stdout),logs=d.files.filter(f=>f.kind==="attack-log"),missed=d.files.filter(f=>f.kind==="missed");
 assert.equal(d.total.files,11);
 assert.deepEqual(logs.map(f=>[f.rawRows,f.warIds,f.uniqueAttackKeys,f.ownKeys,f.enemyKeys]).sort(),[[1,1,1,1,0],[14,7,14,7,7]].sort());
 assert.deepEqual(missed.map(f=>[f.uniqueRecords,f.missedSum]),[[2,3]]);
 assert.doesNotMatch(r.stdout,/#[0289PYLQGRJCUV]{3,}|Test|Aurora|\.xlsx/,"counts only");
});

const verify=(args,opts={})=>spawnSync("node",[path.join(__dirname,"../scripts/clashperk/verify-originals.mjs"),...args],{encoding:"utf8",...opts});
const AURORA=path.join(__dirname,"../scripts/staging-uat/Aurora.zip");
const jsonOf=out=>JSON.parse(out.slice(0,out.lastIndexOf("}")+1));

test("exact synthetic case is PASS and states what it does NOT prove",()=>{
 const r=verify(["#000002","--now","2026-01-01T00:00:00Z",AURORA]);
 assert.equal(r.status,0,r.stdout+r.stderr);
 assert.match(r.stdout,/ERGEBNIS: PASS/);assert.match(r.stdout,/NICHT bewiesen: Zusatzbelege/);
 assert.deepEqual(jsonOf(r.stdout).vergleich.map(x=>[x.belegtInDenDateien,x.importNimmt,x.result]),
  [[8,8,"PASS"],[8,8,"PASS"],[15,15,"PASS"],[2,2,"PASS"],[3,3,"PASS"]]);
 assert.doesNotMatch(r.stdout,/#[0289PYLQGRJCUV]{4,}|\.xlsx|Aurora|firstHeader/,"counts and reasons only");
});

test("legitimate omission is derived independently: a war younger than 3 days is excluded by both sides and still PASS",()=>{
 const r=verify(["#000002","--now","2024-07-03T12:00:00Z",AURORA]);
 assert.equal(r.status,0,r.stdout+r.stderr);
 const j=jsonOf(r.stdout);
 assert.equal(j.legitimAusgeschlossenLautUnabhaengigerZaehlung.zuJungeKriege,1);
 assert.deepEqual(j.vergleich.map(x=>[x.belegtInDenDateien,x.importNimmt]),[[7,7],[7,7],[14,14],[0,0],[0,0]]);
});

test("a clan tag without eligible data is never PASS",()=>{
 const r=verify(["#QGLQ","--now","2026-01-01T00:00:00Z",AURORA]);
 assert.equal(r.status,3,r.stdout);
 assert.match(r.stdout,/keine geeigneten Daten/);assert.doesNotMatch(r.stdout,/ERGEBNIS: PASS/);
});

test("negative controls of the verdict: nothing imported, too few, too many",async()=>{
 const {judge}=await import("../scripts/clashperk/verify-judge.mjs");
 const exp={wars:8,ownKeys:8,enemyKeys:7,missedRecords:2,missedSum:3};
 const ok={wars:8,ownAttacks:8,hitFacts:15,missedRecords:2,missedSum:3};
 assert.equal(judge(exp,ok).verdict,"PASS");
 const zero=judge(exp,{wars:0,ownAttacks:0,hitFacts:0,missedRecords:0,missedSum:0});
 assert.equal(zero.verdict,"FAIL");assert.ok(zero.rows.every(r=>r.result==="FAIL"),"0 with eligible data is conspicuous in every row");
 const fewer=judge(exp,{...ok,wars:7,ownAttacks:7});
 assert.equal(fewer.verdict,"MANUELL");assert.notEqual(fewer.verdict,"PASS");
 assert.equal(judge(exp,{...ok,ownAttacks:9}).verdict,"FAIL");
 assert.equal(judge({...exp,wars:0,ownKeys:0,enemyKeys:0,missedRecords:0,missedSum:0},{wars:0,ownAttacks:0,hitFacts:0,missedRecords:0,missedSum:0}).verdict,"MANUELL");
});

test("unreadable input fails with a generic message that leaks neither path nor content",()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"bad-"));
 fs.writeFileSync(path.join(dir,"secret-name.xlsx"),"not a zip, PRIVATE-CONTENT");
 const r=verify(["#000002",dir]);
 assert.equal(r.status,2);
 assert.doesNotMatch(r.stdout+r.stderr,/secret-name|PRIVATE-CONTENT|\/tmp\//);
});
