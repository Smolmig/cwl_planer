"use strict";
// Reguläre Edge Functions für das Test-Supabase: unveränderte Produktquellen, nur Testadresse statt LIVE-Adresse und der Collector
// auf Clans mit laufender TEST-Frist beschränkt (lab-feed.sql). Aufruf: node scripts/staging/functions/build.cjs <ausgabe>
// Der Inhalt kommt ins Testrepo (functions/). Deployt wird je Funktion nur eine Zeile, die auf den exakten Testrepo-Commit zeigt (entry()).
const fs=require("node:fs"),path=require("node:path");
const root=path.resolve(__dirname,"../../..");
const REF="pstthfgrkoklqstyftnx",ORIGIN="https://cwl-planer-test.github.io";
const APP=["coc-clan-members","coc-cwl-status","coc-cwl-strategy-beta","coc-player-profile","coc-member-rule-commit"];
const ENTRIES={...Object.fromEntries(APP.map(n=>[n,`supabase/functions/${n}/index.ts`])),"coc-lab-feed":"scripts/staging/lab/functions/coc-lab-feed/index.ts"};
const LIVE_ORIGIN="https://smolmig.github.io";
const CLANS=['"cwl_clans?select=id,clash_tag&order=created_at.asc&offset="','"cwl_lab_feed_clans?select=id,clash_tag&order=created_at.asc&offset="'];
const COLLECTOR="supabase/functions/coc-stats-collector/index.ts";
// Den GitHub-Zugang des LIVE-Collectors gibt es in TEST nicht: Dort zählt nur die eigene Signatur (0018).
const GITHUB_AUTH="supabase/functions/coc-stats-collector/collector-auth.mjs";
function transform(file,src){
 if(file===GITHUB_AUTH)return "// TEST: kein GitHub-Zugang zum Collector.\nexport async function verifyCollectorIdentity(){return false}\n";
 let t=src.split(LIVE_ORIGIN).join(ORIGIN);
 if(file===COLLECTOR){
  if(t.split(CLANS[0]).length!==2||(t.match(/"cwl_clans\?/g)||[]).length!==1)throw Error("Clanliste des Collectors anders aufgebaut");
  t=t.replace(CLANS[0],()=>CLANS[1]);
 }
 if(/yjldnvfwposfwmzmcsow|smolmig\.github\.io|sb_secret_/i.test(t))throw Error("LIVE-Bezug in "+file);
 return t;
}
function graph(){
 const files=new Map(),visit=file=>{
  if(files.has(file))return;
  const abs=path.join(root,file);if(!abs.startsWith(root+path.sep)||!fs.existsSync(abs))throw Error("Modul fehlt: "+file);
  const src=fs.readFileSync(abs,"utf8").replace(/\r\n/g,"\n");files.set(file,transform(file,src));
  for(const m of files.get(file).matchAll(/(?:(?:^|;)\s*(?:import|export)\b[^"';()]*?\bfrom\s*["']|(?:^|;)\s*import\s*["']|\bimport\s*\(\s*["'])([^"'\s]+)["']/gm)){
   if(m[1].startsWith("."))visit(path.posix.normalize(path.posix.join(path.posix.dirname(file),m[1].replace(/\?v=[\w.-]+$/,""))));
   else if(m[1]!=="npm:@supabase/server@1")throw Error("Unerwarteter Import "+m[1]+" in "+file);
  }
 };
 for(const f of Object.values(ENTRIES))visit(f);
 for(const n of APP)if(![...files].some(([f,t])=>f.startsWith(`supabase/functions/${n}/`)&&t.includes(ORIGIN)))throw Error("Keine Testadresse in "+n);
 return files;
}
const wrapper=n=>`// Nur Test-Projekt. Erzeugt von scripts/staging/functions/build.cjs, nicht von Hand ändern.
import handler from "./${ENTRIES[n]}";
if(!(Deno.env.get("SUPABASE_URL")||"").startsWith("https://${REF}."))throw Error("Nur für das Test-Projekt");
export default handler;
`;
/** Einzige Zeile, die in Supabase landet: fester Commit, damit der laufende Stand nachweisbar ist. */
function entry(name,sha){
 if(!ENTRIES[name]||!/^[a-f0-9]{40}$/.test(sha))throw Error("Funktion oder Commit ungültig");
 return `export {default} from "https://raw.githubusercontent.com/cwl-planer-test/cwl-planer-test.github.io/${sha}/functions/${name}.ts";\n`;
}
function build(out){
 fs.rmSync(out,{recursive:true,force:true});
 const files=graph();
 for(const n of Object.keys(ENTRIES))files.set(n+".ts",wrapper(n));
 for(const [f,t] of files){const p=path.join(out,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,t)}
 return [...files.keys()];
}
module.exports={build,entry,transform,ENTRIES,COLLECTOR};
if(require.main===module){const out=process.argv[2];if(!out)throw Error("Ausgabeordner fehlt");console.log(build(path.resolve(out)).length+" Dateien, Funktionen: "+Object.keys(ENTRIES).join(", "))}
