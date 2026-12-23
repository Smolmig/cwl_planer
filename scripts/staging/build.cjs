"use strict";
const fs=require("node:fs"),path=require("node:path"),{execFileSync}=require("node:child_process");
const target="https://pstthfgrkoklqstyftnx.supabase.co";
const {stagingOrigin}=require("./origin.cjs");
const origin=stagingOrigin();
if(process.env.CWL_STAGING_SUPABASE_URL&&process.env.CWL_STAGING_SUPABASE_URL!==target)throw Error("Falsches Projekt");
if(require("node:crypto").createHash("sha256").update(process.env.CWL_STAGING_PUBLISHABLE_KEY||"").digest("hex")!=="5acbe8d613076649159622943a615894ff80b7beaec1c5f67e85418fe725a575"&&!(process.env.CWL_OFFLINE_TEST==="1"&&process.env.CWL_STAGING_PUBLISHABLE_KEY==="sb_publishable_synthetic_test_1234567890"))throw Error("Unbekannter Projektschlüssel");
const out=process.argv[2];
execFileSync(process.execPath,[path.resolve(__dirname,"../build_clashperk_staging_preview.cjs"),out],
 {env:{...process.env,CWL_STAGING_SUPABASE_URL:target,CWL_STAGING_STRATEGIC:"false"}});
function edit(file,from,to){
 const p=path.join(out,file),s=fs.readFileSync(p,"utf8");
 if(s.split(from).length!==2)throw Error("Staging anchor changed: "+file);
 fs.writeFileSync(p,s.replace(from,()=>to));
}
const policy=["default-src 'none'","script-src 'self' 'unsafe-inline' https://esm.sh",
 // assets.clashk.ing: dieselben Rathausbilder wie LIVE (nur Bilder, ohne Referrer).
 "style-src 'self' 'unsafe-inline'","img-src 'self' data: blob: https://assets.clashk.ing","font-src 'self' data:",
 "manifest-src 'self'","worker-src 'self' blob:","form-action 'none'","base-uri 'none'",
 "connect-src 'self' "+target+"/rest/v1/ "+target+"/auth/v1/token "+target+"/auth/v1/user "+
 target+"/auth/v1/logout "+["coc-lab-sync",...Object.keys(require("./functions/build.cjs").ENTRIES)].map(f=>target+"/functions/v1/"+f+" ").join("")+target.replace("https:","wss:")+"/realtime/v1/"].join("; ");
edit("cloud-app.html","<head>",`<head>
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex,nofollow">
<script>if(location.origin!=="${origin}")location.replace("about:blank");
window.CWLEnvironmentNotice="Testseite, unabhängig von Live.";</script>`);
edit("cloud-sync.mjs","const sb=createClient",`if(location.origin!=="${origin}")throw Error("Falsche Testadresse");
const sb=createClient`);
edit("cloud-sync.mjs","detectSessionInUrl:true","detectSessionInUrl:false,storageKey:'cwl-staging-auth-v1'");
edit("cloud-sync.mjs",'const $=id=>',`window.__cwlStagingSb=sb;
for(const action of ["signUp","resetPasswordForEmail","updateUser"])
 sb.auth[action]=async()=>({data:{},error:new Error("In der Testumgebung gesperrt")});
// Für den Simulationsclan antwortet die Labor-Simulation, sonst läuft der normale Aufruf.
{const real=sb.functions;Object.defineProperty(sb,"functions",{configurable:true,value:{invoke:async(name,options)=>
 (/^coc-(cwl-status|cwl-strategy-beta|clan-members)$/.test(name)&&await (await import("./cwl-lab-clash.mjs")).simInvoke(sb,name,options?.body))||real.invoke(name,options)}})}
const $=id=>`);
fs.writeFileSync(path.join(out,"index.html"),'<!doctype html><meta charset=utf-8><title>CWL TEST</title><meta http-equiv="refresh" content="0;url=./cloud-app.html"><a href="./cloud-app.html">CWL TEST öffnen</a>');
// PWA-Prüfmodus (#494): reguläre Service-Worker-/Offline-Planer-Logik unverändert, nur isolierte TEST-Konfiguration.
// Nur für die abschließende Abnahme (Cache/Update-Verhalten); nicht für laufende Entwicklung (veraltete Caches).
if(process.env.CWL_STAGING_PWA_MODE==="live-sw"){
 const root=path.resolve(__dirname,"../..");
 for(const f of ["service-worker.js","CWL_Mitgliederliste_Vorlage.csv"])fs.copyFileSync(path.join(root,f),path.join(out,f));
 const idx=fs.readFileSync(path.join(root,"index.html"),"utf8").split("\n").filter(l=>!/<meta property="og:(url|image)"|<meta name="twitter:image"/.test(l)).join("\n");
 fs.writeFileSync(path.join(out,"index.html"),idx);
 edit("cloud-app.html",'if(location.pathname.endsWith("/cloud-app.html")){ swRegistration=await navigator.serviceWorker.register("./service-worker.js"); return; }','if(location.pathname.endsWith("/cloud-app.html"))return;');
}
for(const file of fs.readdirSync(out)){
 if(file.endsWith(".png"))continue;
 const src=fs.readFileSync(path.join(out,file),"utf8");
 if(/yjldnvfwposfwmzmcsow|sb_secret_|smolmig\.github\.io/i.test(src)||
 [...src.matchAll(/sb_publishable_[\w-]+/g)].some(([k])=>k!==process.env.CWL_STAGING_PUBLISHABLE_KEY))
 throw Error("Unexpected production or key reference: "+file);
}
for(const file of ["check.html","check.mjs","Aurora.zip"])
 fs.copyFileSync(path.join(__dirname,file),path.join(out,file));
edit("check.mjs","__KEY__",process.env.CWL_STAGING_PUBLISHABLE_KEY);
// TEST-Labor (#494): ausschließlich im Staging-Bundle, nie im Quell-Root/LIVE-Build.
fs.copyFileSync(path.join(__dirname,"lab","cwl-test-lab.mjs"),path.join(out,"cwl-test-lab.mjs"));
// LIVE-Spiegel: die Lese-Abfrage liegt bei der Testseite, damit der Link im Labor vor jedem Merge funktioniert.
fs.copyFileSync(path.join(__dirname,"mirror","live-export.sql"),path.join(out,"live-export.sql"));
// Simulations-Engine (#494 C): reine Funktionen; Importpfade auf gebündelte Kopien der Collector-Fachlogik umgeschrieben.
{const coll=path.resolve(__dirname,"../../supabase/functions/coc-stats-collector");
 const mods=["collector-core","collector-roster","collector-ranked-snapshot","collector-grind-activity-sources","collector-grind-battle-normalizer"];
 for(const m of mods){
  let t=fs.readFileSync(path.join(coll,m+".mjs"),"utf8").replace('from "./collector-core.mjs"','from "./cwl-lab-collector-core.mjs"');
  if(/from "\.\//.test(t.replace('./cwl-lab-collector-core.mjs','')))throw Error("Unerwarteter Collector-Import: "+m);
  fs.writeFileSync(path.join(out,"cwl-lab-"+m+".mjs"),t);}
 let sim=fs.readFileSync(path.join(__dirname,"lab","sim","cwl-lab-sim.mjs"),"utf8");
 for(const m of mods)sim=sim.replace('"../../../../supabase/functions/coc-stats-collector/'+m+'.mjs"','"./cwl-lab-'+m+'.mjs"');
 if(/supabase\/functions/.test(sim))throw Error("Sim-Importe nicht umgeschrieben");
 fs.writeFileSync(path.join(out,"cwl-lab-sim.mjs"),sim);}
fs.copyFileSync(path.join(__dirname,"lab","sim","cwl-lab-clash.mjs"),path.join(out,"cwl-lab-clash.mjs"));
// Statuslogik des Servers (Liga, Kriege, strategische Projektion) unverändert für die Simulation: Teil bis zu den
// Archiv-/HTTP-Funktionen; ihr Clash-Abruf wird durch die simulierten Antworten ersetzt.
{const fn=path.resolve(__dirname,"../../supabase/functions/coc-cwl-status");
 const src=fs.readFileSync(path.join(fn,"index.ts"),"utf8"),cut=src.indexOf("// After the official CWL leaguegroup drops");
 if(cut<0||src.indexOf("async function loadStatus(")<0||src.indexOf("async function loadStatus(")>cut)throw Error("Status-Funktion anders aufgebaut");
 const local=t=>t.replace(/from "\.\/(strategic-[a-z-]+)\.mjs"/g,'from "./cwl-lab-$1.mjs"');
 const body=local(src.slice(0,cut)).split("\n").filter(l=>!/^import .*("npm:|final-round-recovery)/.test(l)).join("\n");
 if(/from "(npm:|\.\/(?!cwl-lab-))/.test(body))throw Error("Unerwarteter Status-Import");
 fs.writeFileSync(path.join(out,"cwl-lab-cwl-status.mjs"),'// Kopie aus supabase/functions/coc-cwl-status (nur TEST, für die Simulation).\nlet fetch=async()=>{throw Error("simulation_without_upstream")};\n'+body+"export function setUpstream(f){fetch=f;WAR_CACHE.clear();CACHE.clear()}\nexport{loadStatus};\n");
 for(const m of ["projection","opponents","standings","league-rules","group-strength"])
  fs.writeFileSync(path.join(out,"cwl-lab-strategic-"+m+".mjs"),local(fs.readFileSync(path.join(fn,"strategic-"+m+".mjs"),"utf8")));}
// Clash-Daten beim Benutzen (Gegenstück: coc-lab-feed und lab-feed.sql).
fs.copyFileSync(path.join(__dirname,"lab","cwl-lab-feed.mjs"),path.join(out,"cwl-lab-feed.mjs"));
edit("cloud-app.html","</body>",'<script type="module" src="./cwl-test-lab.mjs"></script>\n<script type="module" src="./cwl-lab-feed.mjs"></script>\n</body>');
fs.writeFileSync(path.join(out,".nojekyll"),"");
