"use strict";
// Parity-Nachweis TEST vs. LIVE-Quellstand: Jede Abweichung des gebauten TEST-Bundles gegenüber den Quelldateien muss
// ausdrücklich erlaubt sein (Umgebungswerte, TEST-Schutz, Labor-Einbindung). Alles andere ist byte-identisch oder Fehler.
// Aufruf: node scripts/staging/parity.cjs <dist> [<quellordner>] [--json]
const fs=require("node:fs"),path=require("node:path");
const root=path.resolve(__dirname,"../.."),dist=path.resolve(process.argv[2]||"");
const R=s=>new RegExp(s);
// Zeilenweise erlaubte Abweichungen (Multimengen-Diff). "removed" = nur in Quelle, "added" = nur im TEST-Bundle.
const LINE_RULES={
 "cloud-app.html":{removed:[R("^<title>CWL Planer</title>$"),R("sb-yjldnvfwposfwmzmcsow-auth-token"),R("^<meta property=\"og:(title|url|image)\""),R("^<meta name=\"twitter:image\""),
   R("^<meta name=\"apple-mobile-web-app-title\""),R("^</head>$"),R("^<body>$"),R("location\\.pathname\\.endsWith\\(\"/cloud-app\\.html\"\\)\\)return;")],
  added:[R("^<meta http-equiv=\"Content-Security-Policy\""),R("^<meta name=\"(referrer|robots)\""),R("cwl-planer-test\\.github\\.io\"\\)location\\.replace"),R("^<title>CWL Planer · TEST</title>$"),
   R("sb-pstthfgrkoklqstyftnx-auth-token"),R("^<meta property=\"og:title\" content=\"CWL TEST"),R("^<meta name=\"apple-mobile-web-app-title\" content=\"CWL TEST\">$"),
   R("^<style id=\"cwl-staging-style\">"),R("^<body><div id=\"cwl-staging-watermark\""),R("navigator\\.serviceWorker\\.register\\(\"\\./service-worker\\.js\""),
   R("^<script type=\"module\" src=\"\\./cwl-(test-lab|lab-feed)\\.mjs\"></script>$"),
   // test site only: one line of environment info, refined by cwl-lab-feed.mjs
   R("^window\\.CWLEnvironmentNotice=\"Testseite, unabhängig von Live")]},
 "cloud-manifest.webmanifest":{removed:[R("^\\s+\"(name|short_name|description)\":")],added:[R("^\\s+\"(name|short_name|description)\":")]},
 "cloud-sync.mjs":{removed:[R("^const SUPABASE_URL=\"https://yjldnvfwposfwmzmcsow"),R("^const SUPABASE_PUBLISHABLE_KEY="),R("detectSessionInUrl:true")],
  added:[R("^const SUPABASE_URL=\"https://pstthfgrkoklqstyftnx"),R("^const SUPABASE_PUBLISHABLE_KEY="),R("Falsche Testadresse"),R("detectSessionInUrl:false,storageKey:'cwl-staging-auth-v1'"),
   R("^window\\.__cwlStagingSb=sb;$"),R("^for\\(const action of \\[\"signUp\",\"resetPasswordForEmail\",\"updateUser\"\\]\\)$"),R("In der Testumgebung gesperrt"),
   // test site only: the simulation answers the CWL functions for the simulation clan
   R("^// Für den Simulationsclan antwortet die Labor-Simulation"),R("^\\{const real=sb\\.functions;Object\\.defineProperty\\(sb,\"functions\""),R("^\\(/\\^coc-\\(cwl-status\\|cwl-strategy-beta\\|clan-members\\).*cwl-lab-clash\\.mjs")]},
 "grind-public-app.mjs":{removed:[R("^const base=\"https://yjldnvfwposfwmzmcsow"),R("^const publishableKey=")],added:[R("^const base=\"https://pstthfgrkoklqstyftnx"),R("^const publishableKey=")]},
};
// Ersetzt statt verändert (bewusste Abweichung, im Bericht als Risiko ausgewiesen: TEST prüft diese Pfade NICHT wie LIVE).
const REPLACED={"index.html":"Weiterleitung statt Offline-Planer","service-worker.js":"TEST-Service-Worker ohne Cache; LIVE-Cache-/Update-Verhalten wird in TEST nicht geprüft"};
// Nur im TEST-Bundle vorhanden (Staging-Hilfen/Labor/Fixtures).
const NEW_OK=[R("^(Aurora\\.zip|check\\.html|check\\.mjs|stand\\.json|SHA256SUMS|\\.nojekyll|live-export\\.sql)$"),R("^cwl-lab-.*\\.mjs$"),R("^cwl-test-lab\\.mjs$")];
const multiset=(a,b)=>{const c=new Map();for(const l of a)c.set(l,(c.get(l)||0)+1);const add=[];for(const l of b){if(c.get(l)>0)c.set(l,c.get(l)-1);else add.push(l)}
 const rem=[];for(const [l,n] of c)for(let i=0;i<n;i++)rem.push(l);return {rem,add};};
function compare(distDir,srcDir=root,{pwa=false}={}){
 const out={identical:[],allowedDiff:[],replaced:[],newOk:[],violations:[]};
 for(const f of fs.readdirSync(distDir)){
  const dp=path.join(distDir,f);if(!fs.statSync(dp).isFile())continue;
  const sp=path.join(srcDir,f);
  if(!fs.existsSync(sp)){(NEW_OK.some(r=>r.test(f))?out.newOk:out.violations).push(NEW_OK.some(r=>r.test(f))?f:`unerlaubte neue Datei ${f}`);continue;}
  const a=fs.readFileSync(sp),b=fs.readFileSync(dp);
  if(a.equals(b)){out.identical.push(f);continue;}
  if(REPLACED[f]&&!pwa){out.replaced.push(`${f}: ${REPLACED[f]}`);continue;}
  if(f==="service-worker.js"&&pwa){out.violations.push("PWA-Modus: service-worker.js muss identisch zur Quelle sein");continue;}
  let rule=LINE_RULES[f];
  if(pwa&&f==="index.html")rule={removed:[R("<meta property=\"og:(url|image)\""),R("<meta name=\"twitter:image\"")],added:[]};
  if(pwa&&f==="cloud-app.html"&&rule)rule={...rule,added:rule.added.filter(r=>!/serviceWorker/.test(r.source))};if(!rule){out.violations.push(`unerlaubte Abweichung ${f}`);continue;}
  const {rem,add}=multiset(a.toString().split("\n"),b.toString().split("\n"));
  const bad=[...rem.filter(l=>!rule.removed.some(r=>r.test(l.trim())||r.test(l))).map(l=>`${f} – entfernt: ${l.slice(0,100)}`),
   ...add.filter(l=>!rule.added.some(r=>r.test(l.trim())||r.test(l))).map(l=>`${f} – hinzugefügt: ${l.slice(0,100)}`)];
  if(bad.length)out.violations.push(...bad);else out.allowedDiff.push(`${f} (−${rem.length}/+${add.length} Zeilen)`);
 }
 // Gemeinsame Produktdateien des Quellstands, die im TEST-Bundle fehlen (nur Hinweis: Staging liefert eine Teilmenge).
 out.missingInDist=fs.readdirSync(srcDir).filter(f=>/^cloud-.*\.(mjs|json)$|^cwl-.*\.mjs$/.test(f)&&!fs.existsSync(path.join(distDir,f)));
 return out;
}
module.exports={compare};
if(require.main===module){
 const r=compare(dist,process.argv[3]&&!process.argv[3].startsWith("--")?path.resolve(process.argv[3]):root,{pwa:process.argv.includes("--pwa")});
 console.log(`identisch: ${r.identical.length}; erlaubte Umgebungsabweichung: ${r.allowedDiff.length}; ersetzt: ${r.replaced.length}; nur TEST: ${r.newOk.length}; im Bundle fehlend (Quelle→TEST): ${r.missingInDist.length}`);
 for(const l of r.allowedDiff)console.log("  ~",l);for(const l of r.replaced)console.log("  ⚠",l);
 for(const l of r.missingInDist)console.log("  –",l);
 if(r.violations.length){console.error("VERLETZUNGEN:\n"+r.violations.map(v=>"  ✗ "+v).join("\n"));process.exit(1);}
 if(process.argv.includes("--json"))fs.writeFileSync(path.join(path.dirname(dist),"parity.json"),JSON.stringify(r,null,1));
}
