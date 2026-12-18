const {test}=require("node:test");
const assert=require("node:assert/strict");
const {spawnSync}=require("node:child_process");
const path=require("node:path");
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

test("local original check compares the real import pipeline with the independent counts and prints counts only",()=>{
 const r=spawnSync("node",[path.join(__dirname,"../scripts/clashperk/verify-originals.mjs"),"#000002",
  path.join(__dirname,"../scripts/staging-uat/Aurora.zip")],{encoding:"utf8",env:{...process.env,NODE_PATH:process.env.NODE_PATH||""}});
 assert.equal(r.status,0,r.stdout+r.stderr);
 assert.match(r.stdout,/ERGEBNIS: PASS/);
 assert.deepEqual(JSON.parse(r.stdout.slice(0,r.stdout.lastIndexOf("}")+1)).vergleich.map(x=>[x.fromFiles,x.importWouldTake]),[[8,8],[8,8],[2,2],[3,3]]);
 assert.doesNotMatch(r.stdout,/#[0289PYLQGRJCUV]{4,}|\.xlsx|Aurora/,"counts and reasons only");
});
