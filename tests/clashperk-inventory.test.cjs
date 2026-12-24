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
 const rows=jsonOf(r.stdout).vergleich;
 assert.deepEqual(rows.filter(x=>!x.name.startsWith("Werte")).map(x=>[x.belegtInDenDateien,x.importNimmt,x.result]),
  [[8,8,"PASS"],[8,8,"PASS"],[15,15,"PASS"],[2,2,"PASS"],[3,3,"PASS"]]);
 assert.deepEqual(rows.filter(x=>x.name.startsWith("Werte")).map(x=>x.result),["PASS","PASS","PASS"]);
 assert.doesNotMatch(r.stdout,/#[0289PYLQGRJCUV]{4,}|\.xlsx|Aurora|firstHeader/,"counts and reasons only");
});

test("legitimate omission is derived independently: a war younger than 3 days is excluded by both sides and still PASS",()=>{
 const r=verify(["#000002","--now","2024-07-03T12:00:00Z",AURORA]);
 assert.equal(r.status,0,r.stdout+r.stderr);
 const j=jsonOf(r.stdout);
 assert.equal(j.legitimAusgeschlossenLautUnabhaengigerZaehlung.zuJungeKriege,1);
 assert.deepEqual(j.vergleich.filter(x=>!x.name.startsWith("Werte")).map(x=>[x.belegtInDenDateien,x.importNimmt]),[[7,7],[7,7],[14,14],[0,0],[0,0]]);
});

test("a clan tag without eligible data is never PASS",()=>{
 const r=verify(["#QGLQ","--now","2026-01-01T00:00:00Z",AURORA]);
 assert.equal(r.status,3,r.stdout);
 assert.match(r.stdout,/keine geeigneten Daten/);assert.doesNotMatch(r.stdout,/ERGEBNIS: PASS/);
});

test("negative controls of the verdict: nothing imported, too few, too many",async()=>{
 const {judge}=await import("../scripts/clashperk/verify-judge.mjs");
 const d={ownAttacks:"a",hits:"b",missed:"c"};
 const exp={wars:8,ownKeys:8,enemyKeys:7,missedRecords:2,missedSum:3,digests:d};
 const ok={wars:8,ownAttacks:8,hitFacts:15,missedRecords:2,missedSum:3,digests:d};
 assert.equal(judge(exp,ok).verdict,"PASS");
 const zero=judge(exp,{wars:0,ownAttacks:0,hitFacts:0,missedRecords:0,missedSum:0});
 assert.equal(zero.verdict,"FAIL");assert.ok(zero.rows.filter(r=>!r.name.startsWith("Werte")).every(r=>r.result==="FAIL"),"0 with eligible data is conspicuous in every count row");
 const fewer=judge(exp,{...ok,wars:7,ownAttacks:7});
 assert.equal(fewer.verdict,"MANUELL");assert.notEqual(fewer.verdict,"PASS");
 assert.equal(judge(exp,{...ok,ownAttacks:9}).verdict,"FAIL");
 assert.equal(judge({...exp,wars:0,ownKeys:0,enemyKeys:0,missedRecords:0,missedSum:0},{wars:0,ownAttacks:0,hitFacts:0,missedRecords:0,missedSum:0,digests:d}).verdict,"MANUELL");
 assert.equal(judge(exp,{...ok,digests:{...d,hits:"x"}}).verdict,"FAIL","equal counts, different values");
});

test("unreadable input fails with a generic message that leaks neither path nor content",()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"bad-"));
 fs.writeFileSync(path.join(dir,"secret-name.xlsx"),"not a zip, PRIVATE-CONTENT");
 const r=verify(["#000002",dir]);
 assert.equal(r.status,2);
 assert.doesNotMatch(r.stdout+r.stderr,/secret-name|PRIVATE-CONTENT|\/tmp\//);
});

// ---- value comparison (P2): equal counts with different values must FAIL --------------------------------------
const unzipTo=()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),"aur-"));spawnSync("unzip",["-q",AURORA,"-d",dir]);return dir;};
async function auroraPipeline(){
 const {JSDOM}=require("jsdom");global.DOMParser=new JSDOM("").window.DOMParser;
 const R=path.join(__dirname,"..")+"/",imp=f=>import(R+f),dir=unzipTo();
 const X=await imp("cwl-clashperk-xlsx.mjs"),E=await imp("cwl-clashperk-evidence.mjs"),D=await imp("cwl-clashperk-import-db.mjs");
 const files=fs.readdirSync(dir).sort().map(f=>new File([fs.readFileSync(path.join(dir,f))],f));
 const {books}=await X.inspectClashPerkFiles(files);const {history,extra,skipped}=E.classifyBooks(books,"#000002",{automatic:true});
 const now=Date.UTC(2026,0,1),parsed=X.parseClashPerkSheets(history,"#000002",{now,existingWars:[]});
 const ev=await E.collectAutomaticEvidence(parsed,extra,"#000002",{now,skipped}),plan=D.planClashPerkMerge(parsed,[]);
 const {facts}=E.evidenceForWars(ev.facts,new Set(plan.insert.map(w=>w.war_key)),new Set());
 return {plan,facts};
}
const eligibleOf=extra=>JSON.parse(spawnSync("python3",["-I",path.join(__dirname,"../scripts/clashperk/original-inventory.py"),"--clan","#000002","--now","2026-01-01T00:00:00Z",...extra],{encoding:"utf8"}).stdout).eligible;

test("mutation control: stars minus 1 and destruction halved keep every count but fail the value comparison",async()=>{
 const {judge,digestsOf}=await import("../scripts/clashperk/verify-judge.mjs");
 const {plan,facts}=await auroraPipeline(),expected=eligibleOf([AURORA]);
 const counts=p=>({wars:8,ownAttacks:p.attacks.length,hitFacts:facts.filter(f=>f.kind==="hit").length,missedRecords:p.missed.length,
  missedSum:p.missed.reduce((n,m)=>n+m.missed_count,0)});
 const good=judge(expected,{...counts(plan),digests:digestsOf(plan,facts)});
 assert.equal(good.verdict,"PASS",JSON.stringify(good.rows));
 const bad=JSON.parse(JSON.stringify({plan,facts}));
 for(const a of bad.plan.attacks){a.stars-=1;a.destruction=Math.round(a.destruction/2)}
 for(const f of bad.facts.filter(x=>x.kind==="hit")){f.data.stars-=1;f.data.destruction=Math.round(f.data.destruction/2)}
 const r=judge(expected,{...counts(bad.plan),digests:digestsOf(bad.plan,bad.facts)});
 assert.equal(r.verdict,"FAIL");assert.ok(r.rows.filter(x=>x.name.startsWith("Werte")&&x.result==="FAIL").length>=2);
 assert.ok(r.rows.filter(x=>!x.name.startsWith("Werte")).every(x=>x.result==="PASS"),"counts alone would have said PASS");
 const one=JSON.parse(JSON.stringify({plan,facts}));one.plan.missed[0].missed_count+=1;
 assert.equal(judge(expected,{...counts(one.plan),digests:digestsOf(one.plan,one.facts)}).rows.find(x=>x.name==="Werte der Missed-Einträge").result,"FAIL");
});

test("decimal destruction in the export is rounded identically by the pipeline and the independent computation",()=>{
 const dir=unzipTo(),f=path.join(dir,"02-CWL.xlsx");
 const py=`
import sys,zipfile
src=sys.argv[1];data={}
z=zipfile.ZipFile(src)
for i in z.infolist():data[i.filename]=(i,z.read(i.filename))
z.close()
t=data["xl/worksheets/sheet1.xml"][1].decode()
for value in sys.argv[2:]:
    assert "<v>100</v>" in t
    t=t.replace("<v>100</v>","<v>"+value+"</v>",1)
data["xl/worksheets/sheet1.xml"]=(data["xl/worksheets/sheet1.xml"][0],t.encode())
out=zipfile.ZipFile(src,"w",zipfile.ZIP_DEFLATED)
for n,(i,b) in data.items():out.writestr(i,b)
out.close()`;
 assert.equal(spawnSync("python3",["-I","-c",py,f,"87.5","12.49","99.5"],{encoding:"utf8"}).status,0);
 const r=verify(["#000002","--now","2026-01-01T00:00:00Z",dir]);
 // Why status 0 OR 3 is accepted here: the edited destruction no longer agrees with the CWL Stats workbook of the same set
 // ("CWL-Rundenergebnis passt nicht zum Angriffslog"), so the app refuses the whole CWL Stats family. The independent side
 // deliberately does NOT re-implement that consistency rule (it matches rounds by opponent tag and attack set only), therefore
 // it still expects the CWL rows and the verdict becomes MANUELL (3), never PASS and never FAIL. Status 0 is the case without
 // such a workbook. What this test proves is the rounding of the war values, not the CWL Stats.
 assert.ok([0,3].includes(r.status),r.stdout+r.stderr);
 assert.ok(jsonOf(r.stdout).vergleich.filter(x=>x.name.startsWith("Werte")).every(x=>x.result==="PASS"));
 assert.ok(!jsonOf(r.stdout).zusatzvergleich.some(x=>x.result==="FAIL"),"inconsistent CWL Stats are refused, not mis-stored");
});

test("error output stays generic by default (sheet names carry clan names/tags); detail is opt-in and local",()=>{
 const src=fs.readFileSync(path.join(__dirname,"../scripts/clashperk/verify-originals.mjs"),"utf8");
 assert.match(src,/--details/);
 assert.doesNotMatch(src,/console\.error\("Prüfung abgebrochen: "\+String\(e\?\.message/);
});

test("additional evidence (Season decision/values, Members values, complete-missed wars): exact is PASS, any deviation is FAIL or MANUELL",async()=>{
 const {judgeAdditional}=await import("../scripts/clashperk/verify-judge.mjs");
 const exp={completeMissedWars:10,completeMissedWarsDigest:"w",
  seasons:[{rows:5,nameRows:5,known:4,strong:true,digest:"s1"},{rows:5,nameRows:1,known:4,strong:false,digest:"s2"}],
  members:[{rows:5,known:4,day:"2026-12-15",digest:"m"}]};
 const ok={completeMissedWars:10,completeMissedWarsDigest:"w",seasonSheetsAuto:1,seasonDigestsAuto:["s1"],seasonRowsAccepted:8,
  seasonDigestsAccepted:["s2","s1"],memberPlayers:4,memberDigest:"m"};
 const res=g=>judgeAdditional(exp,{...ok,...g}).filter(r=>r.result!=="PASS").map(r=>r.result);
 assert.deepEqual(res({}),[]);
 assert.deepEqual(res({memberDigest:"x"}),["FAIL"],"one wrong member value");
 assert.deepEqual(res({seasonDigestsAccepted:["s1","zz"]}),["FAIL"],"one wrong season value");
 assert.deepEqual(res({seasonSheetsAuto:2,seasonDigestsAuto:["s1","s2"]}),["FAIL","FAIL"],"a weak sheet taken without the dialog");
 assert.deepEqual(res({seasonRowsAccepted:9}),["FAIL"],"more players than known");
 assert.deepEqual(res({memberPlayers:3,memberDigest:"x"}),["MANUELL","FAIL"]);
 assert.deepEqual(res({completeMissedWars:11}),["FAIL"],"claims a complete missed log for too many wars");
 assert.deepEqual(res({completeMissedWars:9}),["MANUELL"]);
 assert.deepEqual(res({completeMissedWarsDigest:"other"}),["FAIL"],"same number, other wars");
 assert.deepEqual(judgeAdditional({completeMissedWars:0,completeMissedWarsDigest:"e",seasons:[],members:[]},{completeMissedWars:0,completeMissedWarsDigest:"e"}).map(r=>r.result),["PASS","PASS"],"absent file types give no row");
});

test("Aurora synthetic set: additional comparison runs and nothing in it fails",()=>{
 const r=verify(["#000002","--now","2026-01-01T00:00:00Z",AURORA]);
 const more=jsonOf(r.stdout).zusatzvergleich;
 assert.ok(more.length>=2);assert.ok(more.every(x=>x.result==="PASS"),JSON.stringify(more));
});

test("CWL Stats, War Stats and Clan Capital: exact is PASS; wrong value, missing or extra rows are never PASS",async()=>{
 const {judgeAdditional}=await import("../scripts/clashperk/verify-judge.mjs");
 const ev=()=>({round:{lines:56,digest:"r"},defense:{lines:305,digest:"d"},ranking:{lines:32,digest:"k"},league:{lines:342,digest:"l"},
  capital:{lines:70,digest:"c"},"war@undated":{files:2,digests:["w1","w2"]}});
 const exp={completeMissedWars:1,completeMissedWarsDigest:"x",evidence:ev()};
 const run=g=>judgeAdditional(exp,{completeMissedWars:1,completeMissedWarsDigest:"x",evidence:{...ev(),...g}}).filter(r=>r.result!=="PASS").map(r=>r.name.split(":")[0]+":"+r.result);
 assert.deepEqual(run({}),[]);
 assert.deepEqual(run({ranking:{lines:32,digest:"other"}}),["CWL Stats:FAIL"],"swapped column in the ranking");
 assert.deepEqual(run({capital:{lines:70,digest:"other"}}),["Clankapital:FAIL"]);
 assert.deepEqual(run({"war@undated":{files:2,digests:["w1","zz"]}}),["War Stats:FAIL"]);
 assert.deepEqual(run({"war@undated":{files:1,digests:["w1"]}}),["War Stats:MANUELL","War Stats:FAIL"],"one file dropped");
 assert.deepEqual(run({league:{lines:343,digest:"l"}}),["CWL Stats:FAIL"],"more rows than the files hold");
 const none=judgeAdditional(exp,{completeMissedWars:1,completeMissedWarsDigest:"x",evidence:{}}).filter(r=>r.result!=="PASS").map(r=>r.result);
 assert.ok(none.length>=11&&none.every(r=>r==="MANUELL"),"nothing imported although the files hold data is never PASS, but not a FAIL either");
 assert.deepEqual(judgeAdditional({completeMissedWars:0,completeMissedWarsDigest:"e"},{completeMissedWars:0,completeMissedWarsDigest:"e"}).map(r=>r.result),["PASS","PASS"],"file types that are absent give no row");
});

test("mutation: anything the app stores that the independent side cannot derive is FAIL (unknown kinds, Season/Members without file)",async()=>{
 const {judgeAdditional}=await import("../scripts/clashperk/verify-judge.mjs");
 const base={completeMissedWars:1,completeMissedWarsDigest:"x"};
 const exp={...base,evidence:{ranking:{lines:3,digest:"k"}}};
 const ok={...base,evidence:{ranking:{lines:3,digest:"k"}}};
 const fails=(e,g)=>judgeAdditional(e,g).filter(r=>r.result==="FAIL").map(r=>r.name);
 assert.deepEqual(fails(exp,ok),[]);
 // a kind the checker has no label for (and one it does) that the files do not prove
 assert.deepEqual(fails(exp,{...ok,evidence:{...ok.evidence,units:{lines:5,digest:"u"}}}),["Gespeicherte Belegart ohne Beleg in den Dateien: units"]);
 assert.deepEqual(fails(exp,{...ok,evidence:{...ok.evidence,"raid@undated":{files:1,digests:["r"]}}}),["Gespeicherte Belegart ohne Beleg in den Dateien: raid@undated"]);
 assert.deepEqual(fails(exp,{...ok,evidence:{...ok.evidence,capital:{lines:1,digest:"c"}}}),["Gespeicherte Belegart ohne Beleg in den Dateien: capital"]);
 assert.deepEqual(fails(exp,{...ok,seasonRowsAccepted:2}),["Season: gespeichert, ohne Season-Datei"]);
 assert.deepEqual(fails(exp,{...ok,memberPlayers:2}),["Members: gespeichert, ohne Members-Datei"]);
 assert.ok(!JSON.stringify(judgeAdditional(exp,{...ok,evidence:{...ok.evidence,units:{lines:5,digest:"u"}}})).match(/#[0289PYLQGRJCUV]{3,}/),"kind names only");
});

test("Aurora: raids (one weekend dated through the capital totals, several weekends undated) are derived independently, not just tolerated",()=>{
 const r=verify(["#000002","--now","2026-01-01T00:00:00Z",AURORA]);
 const names=jsonOf(r.stdout).zusatzvergleich.map(x=>x.name).join("|");
 assert.match(names,/Raids \(ein Wochenende, datiert\)/);assert.match(names,/Raids \(mehrere Wochenenden\)/);
});
