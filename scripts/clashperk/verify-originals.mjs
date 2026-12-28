#!/usr/bin/env node
// Local, offline, read-only acceptance check for your private ClashPerk originals (nothing is uploaded, no network,
// no database, no credentials). It compares what the IMPORT PIPELINE would take from the files with numbers counted
// independently by scripts/clashperk/original-inventory.py (plain Python, no app code) and prints PASS/FAIL.
// Output contains counts and reasons only: no names, tags, Discord IDs or file names.
//
//   node scripts/clashperk/verify-originals.mjs '#CLANTAG' <folder | file.xlsx | export.zip> ...
import {spawnSync} from "node:child_process";
import {readFileSync,readdirSync,statSync,mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,basename,dirname} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {judge,judgeAdditional,digest,digestsOf,MESSAGE} from "./verify-judge.mjs";

const here=dirname(fileURLToPath(import.meta.url)),root=join(here,"../..");
let args=process.argv.slice(2),nowIso=null;
const details=args.includes("--details");args=args.filter(a=>a!=="--details");
const ni=args.indexOf("--now");if(ni>=0){nowIso=args[ni+1];args.splice(ni,2);}
const [clan,...inputs]=args;
const now=nowIso?Date.parse(nowIso):Date.now();
if(!Number.isFinite(now)){console.error("Ungültiges --now.");process.exit(2);}
if(!clan||!/^#[0289PYLQGRJCUV]{3,15}$/.test(clan)||!inputs.length){
 console.error("Usage: node scripts/clashperk/verify-originals.mjs '#CLANTAG' <folder|file.xlsx|export.zip> ...");process.exit(2);
}
const tmp=mkdtempSync(join(tmpdir(),"cwl-originals-"));
process.on("exit",()=>rmSync(tmp,{recursive:true,force:true}));
const files=[];
(function gather(list,depth=0){
 for(const p of list){
  const st=statSync(p);
  if(st.isDirectory()&&depth<4)gather(readdirSync(p).sort().map(n=>join(p,n)),depth+1);
  else if(/\.zip$/i.test(p)){
   const out=join(tmp,String(files.length)+"-"+basename(p,".zip"));
   const r=spawnSync("python3",["-I","-c","import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);[z.extract(n,sys.argv[2]) for n in z.namelist() if n.lower().endswith('.xlsx') and '..' not in n and not n.startswith('/')]",p,out]);
   if(r.status!==0)throw Error("ZIP konnte nicht gelesen werden.");
   gather([out],depth+1);
  }else if(/\.xlsx$/i.test(p))files.push(p);
 }
})(inputs);
if(!files.length){console.error("Keine XLSX-Dateien gefunden.");process.exit(2);}

// 1. Independent counts (plain Python).
const inv=spawnSync("python3",["-I",join(here,"original-inventory.py"),"--clan",clan,"--now",new Date(now).toISOString(),...files],{encoding:"utf8",maxBuffer:64e6});
if(inv.status!==0){console.error("Zählung nicht möglich: eine Datei ist keine lesbare ClashPerk-XLSX.");process.exit(2);}
const independent=JSON.parse(inv.stdout);

// The browser parser needs a DOMParser; Node has none. Install once next to the repo: npm install --no-save jsdom
if(typeof DOMParser==="undefined"){
 try{const {JSDOM}=(await import("jsdom")).default?await import("jsdom"):await import("jsdom");
  globalThis.DOMParser=new JSDOM("").window.DOMParser;
 }catch{console.error("Bitte einmalig 'npm install --no-save jsdom' im Repo-Ordner ausführen (lokal, ohne Netzwerkzugriff auf deine Daten).");process.exit(2);}
}
// 2. The real pipeline, in the same order as the app (cwl-stats.mjs importClashPerkFiles), without a database.
const load=f=>import(pathToFileURL(join(root,f)).href);
const [X,E,D]=await Promise.all([load("cwl-clashperk-xlsx.mjs"),load("cwl-clashperk-evidence.mjs"),load("cwl-clashperk-import-db.mjs")]);
const toFile=p=>new File([readFileSync(p)],basename(p));
try{
const {books}=await X.inspectClashPerkFiles(files.map(toFile));
const {history,extra,skipped}=E.classifyBooks(books,clan,{automatic:true});
const sheets=history.filter(s=>s.rows.length>1);
const parsed=!sheets.length?{wars:[],attacks:[],missed:[],events:[],warnings:[]}:X.hasClashPerkAttackSheets(sheets)?
 X.parseClashPerkSheets(history,clan,{now,existingWars:[]}):X.parseClashPerkMissedOnly(sheets,clan,[]);
// Name-only exports (Season) are bound like in the app; without the planner's roster only the tags proven by these files count as known.
const identity={names:E.clanNamesFromBooks(books,clan),knownTags:new Set(),accepted:new Set()};
const evidence=await E.collectAutomaticEvidence(parsed,extra,clan,{now,skipped:[...skipped],identity});
// Second pass: what the user gets after consciously choosing "Trotzdem übernehmen" for every uncertain sheet and after
// confirming the export day proven by the file for Clan Members. Same pipeline, only the user's decisions are set.
const accept=new Set((evidence.skipped||[]).filter(s=>s.confirm).map(s=>s.index));
const dates=new Map(extra.filter(i=>i.kind==="member"&&i.book.exportedAt).map(i=>[i.index,i.book.exportedAt]));
const accepted=await E.collectAutomaticEvidence(parsed,extra,clan,{now,skipped:[...skipped],identity:{...identity,accepted:accept,dates}});
const plan=parsed.wars.length?D.planClashPerkMerge(parsed,[]):{insert:[],extend:[],skip:[],conflicts:[],attacks:[],missed:[],partial:[],identical:[]};
const allowed=new Set([...plan.insert,...plan.extend].map(w=>w.war_key));
const {facts}=E.evidenceForWars(evidence.facts,allowed,new Set(plan.conflicts));
const got={wars:plan.insert.length+plan.extend.length,ownAttacks:plan.attacks.length,hitFacts:facts.filter(f=>f.kind==="hit").length,
 missedRecords:plan.missed.length,missedSum:plan.missed.reduce((n,m)=>n+m.missed_count,0),digests:digestsOf(plan,facts)};
// Additional evidence, grouped by scope exactly like the independent expectation (no names, only hashes and counts).
const lineOf=f=>Object.entries(f.data).map(([k,v])=>[f.scope,f.subject,k,String(v)].join("|"));
const perScope=(list,kind)=>{const m=new Map();for(const f of list.filter(x=>x.kind===kind)){if(!m.has(f.scope))m.set(f.scope,[]);m.get(f.scope).push(...lineOf(f));}return [...m.values()].map(digest);};
const complete=[...plan.insert,...plan.extend].filter(w=>w.missed_log_complete).map(w=>String(w.war_key).replace(/^cp:/,""));
const evLines=f=>Object.entries(f.data).map(([k,v])=>[String(f.scope).replace(/^cp:/,""),f.subject,k,String(v).replace(/^cp:/,"")].join("|"));
const evidenceGot={};
// EVERY stored kind other than hits, Season and Members is captured here, also kinds the independent side does not know
// (e.g. raid): the judge treats a kind the files do not prove as FAIL ("more than the files hold").
const allKinds=E.evidenceForWars(accepted.facts,allowed,new Set(plan.conflicts)).facts;
for(const kind of new Set(allKinds.map(f=>f.kind))){
 if(["hit","season","member"].includes(kind))continue;
 const mine=allKinds.filter(f=>f.kind===kind),dated=mine.filter(f=>!String(f.scope).startsWith("u:")),undated=mine.filter(f=>String(f.scope).startsWith("u:"));
 const lines=dated.flatMap(evLines);
 if(lines.length)evidenceGot[kind]={lines:lines.length,digest:digest(lines)};
 // Undated snapshots (War Stats, Raids over several weekends): one opaque scope per file, compared by content only.
 const byScope=new Map();
 for(const f of undated){if(!byScope.has(f.scope))byScope.set(f.scope,[]);byScope.get(f.scope).push(...Object.entries(f.data).map(([k,v])=>[f.subject,k,String(v)].join("|")));}
 if(byScope.size)evidenceGot[kind+"@undated"]={files:byScope.size,digests:[...byScope.values()].map(digest)};
}
const memberFacts=accepted.facts.filter(f=>f.kind==="member");
const gotMore={completeMissedWars:complete.length,completeMissedWarsDigest:digest(complete),
 seasonSheetsAuto:perScope(evidence.facts,"season").length,seasonDigestsAuto:perScope(evidence.facts,"season"),
 seasonRowsAccepted:accepted.facts.filter(f=>f.kind==="season").length,seasonDigestsAccepted:perScope(accepted.facts,"season"),
 evidence:evidenceGot,memberPlayers:memberFacts.length,memberDigest:digest(memberFacts.flatMap(lineOf))};
const more=judgeAdditional(independent.eligible,gotMore);
const base=judge(independent.eligible,got);
const {rows,nothingToCheck}=base,allRows=[...rows,...more];
const verdict=allRows.some(r=>r.result==="FAIL")?"FAIL":nothingToCheck||allRows.some(r=>r.result==="MANUELL")?"MANUELL":"PASS";
const reasons={};
for(const s of evidence.skipped||[])reasons[s.label+": "+s.reason]=(reasons[s.label+": "+s.reason]||0)+1;
const kinds={};for(const f of facts)kinds[f.kind]=(kinds[f.kind]||0)+1;
console.log(JSON.stringify({
 dateien:files.length,
 vergleich:rows,
 zusatzvergleich:more,
 legitimAusgeschlossenLautUnabhaengigerZaehlung:{fremderClan:independent.eligible.excludedForeignClanWars,
  zuJungeKriege:independent.eligible.excludedRecentWars,missedOhneAngriffsprotokoll:independent.eligible.missedWithoutAttackLog},
 hinweiseDerApp:{zuJungeKriegeIgnoriert:parsed.ignoredRecentWars||0,konflikte:plan.conflicts.length,
  uebersprungeneDateien:reasons,warnungen:(parsed.warnings||[]).length},
 zusatzbelegeNichtUnabhaengigBewiesen:Object.fromEntries(Object.entries(kinds).filter(([k])=>k!=="hit"))
},null,1));
if(nothingToCheck)console.log("Hinweis: keine geeigneten Daten für diesen Clan-Tag gefunden – Clan-Tag und Dateien prüfen.");
console.log(MESSAGE[verdict]);
process.exit(verdict==="PASS"?0:verdict==="FAIL"?1:3);
}catch(e){
 const q=independent.eligible;
 if(q.wars===0&&q.ownKeys===0&&q.missedRecords===0){
  console.log("Hinweis: keine geeigneten Daten für diesen Clan-Tag gefunden – Clan-Tag und Dateien prüfen.");
  console.log(MESSAGE.MANUELL);process.exit(3);
 }
 console.error("Prüfung abgebrochen: eine Datei oder ein Blatt konnte nicht gelesen oder zugeordnet werden. Die genaue Meldung kann Clan-Namen oder Tags enthalten und erscheint nur lokal mit --details.");
 if(details)console.error("Detail (nur lokal ansehen, nicht weitergeben): "+String(e?.message||"").slice(0,300));
 process.exit(2);
}
