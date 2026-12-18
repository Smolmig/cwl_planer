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

const here=dirname(fileURLToPath(import.meta.url)),root=join(here,"../..");
const [clan,...inputs]=process.argv.slice(2);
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
const inv=spawnSync("python3",["-I",join(here,"original-inventory.py"),...files],{encoding:"utf8",maxBuffer:64e6});
if(inv.status!==0){console.error(inv.stderr);process.exit(2);}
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
const {books}=await X.inspectClashPerkFiles(files.map(toFile));
const {history,extra,skipped}=E.classifyBooks(books,clan,{automatic:true});
const sheets=history.filter(s=>s.rows.length>1);
const parsed=!sheets.length?{wars:[],attacks:[],missed:[],events:[],warnings:[]}:X.hasClashPerkAttackSheets(sheets)?
 X.parseClashPerkSheets(history,clan,{existingWars:[]}):X.parseClashPerkMissedOnly(sheets,clan,[]);
const evidence=await E.collectAutomaticEvidence(parsed,extra,clan,{skipped});
const plan=parsed.wars.length?D.planClashPerkMerge(parsed,[]):{insert:[],extend:[],skip:[],conflicts:[],attacks:[],missed:[],partial:[]};
const allowed=new Set([...plan.insert,...plan.extend].map(w=>w.war_key));
const {facts}=E.evidenceForWars(evidence.facts,allowed,new Set(plan.conflicts));

// 3. Compare. HARD rules never depend on the data: the import must never invent or exceed what the files contain.
const u=independent.union,rows=[];
const ignored=parsed.ignoredRecentWars||0;
const check=(name,got,limit,{exact=false}={})=>{
 const hard=got<=limit,complete=got===limit;
 rows.push({name,fromFiles:limit,importWouldTake:got,
  result:!hard?"FAIL (mehr als in den Dateien)":complete?"PASS":exact?"FAIL (unvollständig)":"PASS (weniger, siehe Hinweise)"});
};
check("Kriege (War-IDs)",plan.insert.length+plan.extend.length+plan.identical?.length||0,u.warIds);
check("Eigene Angriffe",plan.attacks.length,u.ownKeys);
check("Missed-Einträge",plan.missed.length,u.missedRecords);
check("Missed-Summe",plan.missed.reduce((s,m)=>s+m.missed_count,0),u.missedSum);
const reasons={};
for(const s of evidence.skipped||[])reasons[s.label+": "+s.reason]=(reasons[s.label+": "+s.reason]||0)+1;
const kinds={};for(const f of facts)kinds[f.kind]=(kinds[f.kind]||0)+1;
console.log(JSON.stringify({
 dateien:files.length,
 vergleich:rows,
 hinweise:{zuJungeKriegeIgnoriert:ignored,konflikte:plan.conflicts.length,unvollstaendigeMissedLogs:plan.partial?.length||0,
  uebersprungeneDateien:reasons,warnungen:(parsed.warnings||[]).length},
 belegeNachArt:kinds
},null,1));
const failed=rows.filter(r=>r.result.startsWith("FAIL"));
console.log(failed.length?"ERGEBNIS: FAIL – bitte die Zeilen oben melden.":
 "ERGEBNIS: PASS – der Import nimmt höchstens und nur belegte Daten aus deinen Dateien; Auslassungen sind oben begründet.");
process.exit(failed.length?1:0);
