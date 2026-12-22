// Independent oracle for the ClashPerk import (#492/#269): every expected number below is DEFINED here from the
// scenario table by plain arithmetic. Nothing is taken from parser output. The real pipeline (inspect/classify ->
// parse -> evidence -> merge plan -> player statistics) must reproduce exactly these values. Synthetic data only.
const {test,before}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");

const CLAN="#GYY2LGQ",P1="#GQL",P2="#PYQ",ENEMY="#LYQ",NOW=Date.UTC(2025,0,1);
const OPP=["#GGP","#GGY","#GGL","#GGQ","#GGG","#GGR","#GGJ"];
const REGULAR_START=45474,REGULAR_END=45476,CWL_SERIAL=i=>45443+i;            // Excel date serials (start 2024-07-01, end 2024-07-03; CWL 2024-05-31+i)

// ---- 1. Scenario = the ground truth (hand-defined) -------------------------------------------------------
const REGULAR={warId:31,own:[                                  // [attacker, defenderSlot, stars, newStars, destruction]
  [P1,1,3,3,100],[P2,2,1,1,45],[P1,2,2,1,80]],
 enemy:[[1,2,70],[2,1,40]]};                                   // [targetSlot of ours, stars, destruction]
const CWL={own:{stars:[3,2,3,1,3,2,3],dest:[100,87,100,52,100,76,100]},
 enemy:{stars:[2,2,1,2,2,3,2],dest:[80,87,60,70,55,96,80]}};

// ---- 2. Expected values, derived independently of the app ------------------------------------------------
const sum=a=>a.reduce((x,y)=>x+y,0);
const wins=CWL.own.stars.map((s,i)=>s>CWL.enemy.stars[i]||s===CWL.enemy.stars[i]&&CWL.own.dest[i]>CWL.enemy.dest[i]);
const EXPECT={
 wars:8,ownAttacks:3+7,missedP2:1,
 regular:{stars:3+2,destruction:(100+80)/2},                   // best attack per target, mean over team of 2
 cwl:{stars:sum(CWL.own.stars),victories:wins.filter(Boolean).length,destruction:sum(CWL.own.dest)},
 p1:{performed:2+7,triples:1+CWL.own.stars.filter(s=>s===3).length,stars:3+2+sum(CWL.own.stars),
     destructionTotal:100+80+sum(CWL.own.dest)},
 p2:{performed:1,triples:0,stars:1,destructionTotal:45}
};
EXPECT.cwl.bonusInclusive=EXPECT.cwl.stars+10*EXPECT.cwl.victories;
assert.equal(EXPECT.cwl.victories,4);                          // round 2 is an exact tie and earns no bonus

// ---- 3. Workbook builder (headers are the checked ones from the existing tests) ---------------------------
const read=f=>fs.readFileSync(path.join(__dirname,f),"utf8");
const evSrc=read("clashperk-evidence.test.cjs"),upSrc=read("clashperk-upload-browser.test.cjs");
const header=prefix=>{
 const h=[...evSrc.matchAll(/"([^"\n]*\|[^"\n]*)"/g)].map(m=>m[1]).find(x=>x.startsWith(prefix));
 assert.ok(h,"header "+prefix);return (h.endsWith("|")?h+CLAN:h).split("|");
};
const ATTACK=JSON.parse(upSrc.split("const head=")[1].split(";")[0]);
const MISSED=JSON.parse(upSrc.split("const missedHead=")[1].split(";")[0]);
const title="Test ("+CLAN+")";
const sheet=(rows,head,name=title)=>({name,rows:[head,...rows]});
const row=(a,d,pos,th,warId,order,stars,gained,dest,defPos,home,opp,serial,perMember,type)=>
 [a,"A",pos,th,warId,order,a,d,stars,gained,dest,d,"B",defPos,15,home,CLAN,"Test","Master I",opp,"Other","Master I",serial,perMember,type];
const clone=x=>JSON.parse(JSON.stringify(x));

function books(){
 const defender=slot=>"#LY"+(slot===1?"Q":"G");
 const regular=[];
 REGULAR.own.forEach(([att,slot,stars,gained,dest],i)=>regular.push(
  row(att,defender(slot),att===P1?1:2,15,REGULAR.warId,i+1,stars,gained,dest,slot,1,"#QQQ",REGULAR_START,2,"Regular")));
 REGULAR.enemy.forEach(([slot,stars,dest],i)=>regular.push(
  row("#LYQ",slot===1?P1:P2,slot,15,REGULAR.warId,10+i,stars,stars,dest,slot,0,"#QQQ",REGULAR_START,2,"Regular")));
 const cwl=[];
 for(let i=1;i<=7;i++){
  cwl.push(row(P1,ENEMY,1,15,i,1,CWL.own.stars[i-1],CWL.own.stars[i-1],CWL.own.dest[i-1],1,1,OPP[i-1],CWL_SERIAL(i),1,"CWL"));
  cwl.push(row(ENEMY,P1,1,15,i,2,CWL.enemy.stars[i-1],CWL.enemy.stars[i-1],CWL.enemy.dest[i-1],1,0,OPP[i-1],CWL_SERIAL(i),1,"CWL"));
 }
 const o=CWL.own,e=CWL.enemy,three=o.stars.filter(s=>s===3).length,two=o.stars.filter(s=>s===2).length,one=o.stars.filter(s=>s===1).length;
 const leagueHead=header("Name|Tag|Town Hall|Wars Participated|Number of Attacks|Attack Percentage");
 const league=sheet([["A",P1,15,7,7,100,EXPECT.cwl.stars,EXPECT.cwl.stars/7,EXPECT.cwl.stars,EXPECT.cwl.stars/7,
  EXPECT.cwl.destruction,EXPECT.cwl.destruction/7,three,two,one,0,0,7,sum(e.stars),sum(e.stars)/7,sum(e.dest),sum(e.dest)/7,0,0,1,0]],leagueHead);
 const rank=sheet([CLAN,...OPP].map((t,i)=>[i+1,"Test",t,7,i?14:EXPECT.cwl.bonusInclusive,i?700:EXPECT.cwl.destruction]),header("Rank|Clan|"),"Ranking");
 const rounds=sheet(OPP.map((t,i)=>[i+1,"Test",CLAN,1,o.stars[i],o.dest[i],"Other",t,1,e.stars[i],e.dest[i]]),header("Round|Clan|"),"Rounds");
 const detail=[...Array(7)].map((_,i)=>sheet([["Test","Other","A",P1,o.stars[i],o.stars[i],0,o.dest[i],"B",ENEMY,1,15,1,15,e.stars[i],e.dest[i]]],
  header("Clan|Opponent|"),"Round "+(i+1)+" - Test"));
 const war=sheet([["A",P1,15,1,2,5,2.5,5,2.5,180,90,1,1,0,0,0,1,2,2,70,70,1,0,0]],
  header("Name|Tag|Town Hall|Wars Participated|Number of Attacks|Total Stars"));
 const season=sheet([["A",P1,null,null,null,null,15,0,null,100,2,-7,1200,0,9,7,0,1,2,500,40,20,999]],header("Name|Tag|Discord|"),"1 Jan – 29 Jan 2024 ("+CLAN+")");
 const members=[sheet([["A",P1,null,null,null,"Test","Mem",1200,"Gold","out",15,0,90,80,40,1234]],header("NAME|TAG|Discord"),"All Members"),
  sheet([["A",P1,15,0,40,8]],header("NAME|TAG|Town-Hall|Rushed"),"Units"),sheet([["A",P1,15,8]],header("NAME|TAG|Town-Hall|Orb"),"Equipment")];
 const capital=sheet([["2024-01-05","Gold",1200,200,6,2,100,50,-2,"Stayed"]],header("Weekend|League"));
 const raid=n=>sheet([["A",P1,1200,5,1,6,0,1,n]],header("Name|Tag|Total Loot"));
 const last=sheet([["A",P1,"Test",5,45292,"days"]],header("Name|Tag|Clan|Total Wars"),"All Clans");
 return {
  war:[war],season:[season],members,capital:[capital],raid1:[raid(1)],raid52:[raid(52)],last:[last],
  regular:[sheet(regular,ATTACK)],cwl:[sheet(cwl,ATTACK)],
  missed:[sheet([["B",P2,"Test","Other",REGULAR.warId,REGULAR_END,"Regular",2,1]],MISSED,"Missed Attacks")],
  stats:[league,rank,rounds,...detail]
 };
}

// ---- 4. The real pipeline, exactly as cwl-stats.mjs wires it (without the database reads) -------------------
let X,E,D,C;
before(async()=>{
 X=await import("../cwl-clashperk-xlsx.mjs");E=await import("../cwl-clashperk-evidence.mjs");
 D=await import("../cwl-clashperk-import-db.mjs");C=await import("../cwl-stats-core.mjs");
});
async function run(workbooks,{existing=[],now=NOW,clan=CLAN,known=null}={}){
 const list=workbooks.map((workbook,index)=>({workbook:clone(workbook),index}));
 const {history,extra,skipped}=E.classifyBooks(list,clan,{automatic:true});
 const sheets=history.filter(s=>s.rows.length>1);
 const parsed=!sheets.length?{wars:[],attacks:[],missed:[],warnings:[]}:X.hasClashPerkAttackSheets(sheets)?
  X.parseClashPerkSheets(history,clan,{now,existingWars:existing}):X.parseClashPerkMissedOnly(sheets,clan,existing);
 const evidence=await E.collectAutomaticEvidence(parsed,extra,clan,{now,skipped,identity:{names:E.clanNamesFromBooks(list,clan),knownTags:new Set(),accepted:new Set()}});
 const plan=parsed.wars.length?D.planClashPerkMerge(parsed,existing,known?{knownEvidence:known}:{}):{insert:[],extend:[],skip:[],identical:[],conflicts:[],attacks:[],missed:[]};
 const allowed=new Set([...plan.identical,...plan.insert.map(w=>w.war_key),...plan.extend.map(w=>w.war_key)]);
 const {facts}=E.evidenceForWars(evidence.facts,allowed,new Set([...plan.conflicts,...plan.skip]));
 return {parsed,plan,facts,evidence};
}
const everything=b=>[b.regular,b.cwl,b.missed,b.war,b.stats,b.season,b.members,b.capital,b.raid1,b.raid52,b.last];
const stored=plan=>plan.insert.map(w=>({...w,source:"import",finalized:true}));
function statistics(plan){
 const wars=plan.insert.map(w=>({...w,source:"import",finalized:true}));
 const result=C.computePlayerFormWindows(wars,plan.attacks,{asOf:NOW,windows:[730],missedEvents:plan.missed});
 const get=tag=>(Array.isArray(result)?result.find(p=>p.tag===tag):result.players?.find?.(p=>p.tag===tag)||result.get?.(tag))?.windows[730];
 return {p1:get(P1),p2:get(P2)};
}

// ---- 5. Assertions ---------------------------------------------------------------------------------------
test("attack logs, missed log and CWL Stats resolve to exactly the defined wars, attacks, facts and statistics",async()=>{
 const b=books();
 const r=await run([b.regular,b.cwl,b.missed,b.stats]);
 assert.equal(r.plan.insert.length,EXPECT.wars,"wars");
 assert.deepEqual(r.plan.conflicts,[]);
 assert.equal(r.plan.attacks.length,EXPECT.ownAttacks,"own attacks only; enemy attacks never become own statistics");
 const regular=r.plan.insert.find(w=>w.war_type==="normal");
 assert.ok(regular);
 const round=r.facts.filter(f=>f.kind==="round").sort((x,y)=>x.data.round-y.data.round);
 assert.deepEqual(round.map(f=>f.data.stars),CWL.own.stars);
 assert.deepEqual(round.map(f=>f.data.enemyStars),CWL.enemy.stars);
 assert.deepEqual(round.map(f=>f.data.destruction),CWL.own.dest);
 const own=r.facts.find(f=>f.kind==="ranking"&&f.subject===CLAN);
 assert.equal(own.data.bonusInclusiveStars,EXPECT.cwl.bonusInclusive);
 assert.equal(own.data.attacks,7);
 const league=r.facts.find(f=>f.kind==="league"&&f.subject===P1);
 assert.equal(league.data.stars,EXPECT.cwl.stars);
 const {p1,p2}=statistics(r.plan);
 for(const [got,want] of [[p1,EXPECT.p1],[p2,EXPECT.p2]]){
  assert.equal(got.performed,want.performed);assert.equal(got.triples,want.triples);
  assert.equal(got.stars,want.stars);assert.equal(got.destructionTotal,want.destructionTotal);
 }
 assert.equal(p2.missedKnown,EXPECT.missedP2,"known missed attack is counted, never as a 0-star attack");
 assert.equal(p2.attacks,1);
});

test("the remaining export kinds keep exactly the defined values, unknown stays unknown, private columns are dropped",async()=>{
 const b=books(),r=await run(everything(b));
  const by=k=>r.facts.filter(f=>f.kind===k);
 assert.equal(by("hit").length,3+2+14,"every attack row of both sides becomes one hit fact");
 assert.equal(by("round").length,7);assert.equal(by("ranking").length,8);assert.equal(by("defense").length,7);
 // Exports without a provable period/mode/clan binding are omitted with a reason, never guessed (no manual input exists).
 assert.deepEqual(r.evidence.skipped.map(x=>x.label+": "+x.reason).sort(),["Letzte Kriege: Zeitraum oder Kriegsart nicht eindeutig belegt","Mitglieder: Das Exportdatum fehlt im Export. Nichts übernommen, damit kein Datum erfunden wird."]);
 const war=by("war")[0],season=by("season")[0];
 assert.equal(war.data.attacks,2);assert.equal(war.data.stars,5);assert.equal(war.data.damage,180);
 assert.equal(season.data.donated,0,"a reported 0 stays 0");
 assert.equal(season.data.trophies,-7);
 assert.ok(!("received" in season.data),"a missing value is never turned into 0");
 const capital=by("capital")[0];assert.equal(capital.data.loot,1200);assert.equal(capital.data.attacks,6);
 const raids=by("raid");assert.equal(raids.length,2);
 assert.ok(raids.some(x=>x.data.weekends===1&&x.scope===capital.scope),"single weekend bound to the matching Clankapital weekend");
 assert.ok(raids.some(x=>x.data.weekends===52&&x.scope!==capital.scope),"52-weekend totals stay a separate observation");
 assert.equal(by("last").length+by("member").length,0,"omitted kinds leave no fact behind");
 assert.doesNotMatch(JSON.stringify(r.facts),/private|1234|Discord/i);
});

test("order, repetition and split delivery give identical stored facts",async()=>{
 const b=books();
 const all=await run([b.regular,b.cwl,b.missed,b.stats]);
 const reversed=await run([b.stats,b.missed,b.cwl,b.regular]);
 const key=f=>JSON.stringify([f.kind,f.scope,f.subject,f.data]);
 assert.deepEqual(all.facts.map(key).sort(),reversed.facts.map(key).sort());
 assert.deepEqual(all.plan.attacks.map(a=>[a.war_key,a.attacker_tag,a.stars,a.destruction]).sort(),
  reversed.plan.attacks.map(a=>[a.war_key,a.attacker_tag,a.stars,a.destruction]).sort());
 const again=await run([b.regular,b.cwl,b.missed,b.stats],{existing:stored(all.plan)});
 assert.equal(again.plan.insert.length,0);
 assert.deepEqual(again.plan.conflicts,[]);
 const duplicate=await run([b.regular,b.regular,b.cwl,b.cwl,b.stats]);
 assert.equal(duplicate.plan.insert.length,EXPECT.wars,"selecting a file twice never doubles anything");
 assert.equal(duplicate.plan.attacks.length,EXPECT.ownAttacks);
});

test("a contradicting re-export is a conflict, the verified rest stays importable",async()=>{
 const b=books(),all=await run([b.regular,b.cwl,b.missed,b.stats]);
 const known={attacks:all.plan.attacks,missed:all.plan.missed};
 const bad=clone(b.cwl);
 bad[0].rows[1][8]=1;bad[0].rows[1][9]=1;bad[0].rows[1][10]=40;       // war 1, first own attack: 3 stars/100% -> 1 star/40%
 const again=await run([bad,b.regular],{existing:stored(all.plan),known});
 assert.equal(again.plan.conflicts.length,1,"exactly the contradicted war is held back");
 assert.deepEqual(again.plan.insert,[]);
 const same=await run([b.regular,b.cwl],{existing:stored(all.plan),known});
 assert.deepEqual(same.plan.conflicts,[]);assert.equal(same.plan.identical.length,8);
});

test("confirmed API data is never overwritten or claimed by an import",async()=>{
 const b=books();
 const api={war_key:"api:1",source:"api",finalized:true,war_type:"normal",started_at:"2024-07-01T12:00:00Z",
  opponent_tag:"#QQQ",team_size:2,source_clash_tag:CLAN};
 const r=await run([b.regular,b.cwl,b.stats],{existing:[api]});
 assert.ok(!r.plan.insert.some(w=>w.war_type==="normal"),"the regular war overlapping a real API war is not inserted");
 assert.equal(r.plan.insert.filter(w=>w.war_type==="cwl").length,7,"unrelated CWL wars of the same file stay importable");
 assert.ok(r.plan.conflicts.length+r.plan.skip.length+r.plan.apiMatched?.length>=1);
 assert.ok(!r.plan.attacks.some(a=>a.war_key==="api:1"));
});

test("a file of another clan and unfinished wars never enter the clan",async()=>{
 const b=books();
 const foreign=await run([b.regular,b.cwl,b.stats],{clan:"#QGLQ"}).then(r=>r,e=>({error:e}));
 assert.ok(foreign.error||foreign.plan.insert.length===0,"nothing of a foreign clan is stored under another clan");
 const recent=await run([b.regular,b.cwl,b.stats],{now:Date.UTC(2024,6,3,12)});
 assert.ok(recent.parsed.ignoredRecentWars>=1,"the war that is still running / ended <3 days ago is reported as ignored");
 assert.ok(!recent.plan.insert.some(w=>w.war_type==="normal"),"it is not stored as finished history");
});

test("the oracle drives the same pipeline order as the app (no silent drift between test wiring and product code)",()=>{
 const app=fs.readFileSync(path.join(__dirname,"../cwl-stats.mjs"),"utf8");
 const order=["classifyBooks(books,","parseClashPerkSheets(sheets,","parseClashPerkMissedOnly(","readStoredContext(sb,","collectAutomaticEvidence(parsed,",
  "planClashPerkMerge(parsed,old,","evidenceForWars(evidence.facts,","previewClashPerkEvidence(sb,"];
 let at=app.indexOf("async function importClashPerkFiles");assert.ok(at>0);
 for(const step of order){const next=app.indexOf(step,at);assert.ok(next>=at,"missing or reordered: "+step);at=next;}
});
