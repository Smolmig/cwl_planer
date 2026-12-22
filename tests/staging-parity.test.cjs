const {test}=require("node:test");const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {execFileSync}=require("node:child_process");
const root=path.resolve(__dirname,"..");const {compare}=require(path.join(root,"scripts/staging/parity.cjs"));
function build(t){const d=fs.mkdtempSync(path.join(os.tmpdir(),"parity-"));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));const out=path.join(d,"dist");
 execFileSync(process.execPath,["scripts/staging/build.cjs",out],{cwd:root,env:{...process.env,CWL_OFFLINE_TEST:"1",CWL_STAGING_PUBLISHABLE_KEY:"sb_publishable_synthetic_test_1234567890"}});return out;}
test("TEST-Bundle weicht vom Quellstand nur um erlaubte Umgebungszeilen ab",t=>{
 const out=build(t),r=compare(out);
 assert.deepEqual(r.violations,[]);
 assert.ok(r.identical.length>60,"gemeinsame Produktdateien byte-identisch");
 for(const f of ["cwl-stats-core.mjs","cwl-goldpass-core.mjs","cwl-grind-battle-evidence.mjs","cloud-backups.mjs","cwl-live-core.mjs"])assert.ok(r.identical.includes(f),f+" identisch");
 assert.deepEqual(r.allowedDiff.map(x=>x.split(" ")[0]).sort(),["cloud-app.html","cloud-manifest.webmanifest","cloud-sync.mjs","grind-public-app.mjs"]);
 assert.ok(r.replaced.some(x=>x.startsWith("service-worker.js")),"SW-Abweichung bleibt als Risiko sichtbar");
});
test("Unerlaubte Abweichungen werden erkannt (Produktlogik, Umgebungsdatei, neue Datei, Produktionsbezug)",t=>{
 const out=build(t);
 fs.appendFileSync(path.join(out,"cwl-stats-core.mjs"),"\nexport const injected=1;\n");
 let r=compare(out);assert.ok(r.violations.some(v=>v.includes("cwl-stats-core.mjs")));
 fs.copyFileSync(path.join(root,"cwl-stats-core.mjs"),path.join(out,"cwl-stats-core.mjs"));
 const s=path.join(out,"cloud-sync.mjs");fs.appendFileSync(s,"\nfetch('https://yjldnvfwposfwmzmcsow.supabase.co');\n");
 r=compare(out);assert.ok(r.violations.some(v=>v.includes("cloud-sync.mjs")&&v.includes("hinzugefügt")));
 fs.writeFileSync(path.join(out,"evil.mjs"),"1");r=compare(out);assert.ok(r.violations.some(v=>v.includes("evil.mjs")));
});
test("PWA-Prüfmodus: reguläre Service-Worker-/Offline-Planer-Logik, Registrierung wie LIVE, nur Meta-Zeilen bereinigt",t=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),"parity-pwa-"));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));const out=path.join(d,"dist");
 execFileSync(process.execPath,["scripts/staging/build.cjs",out],{cwd:root,env:{...process.env,CWL_STAGING_PWA_MODE:"live-sw",CWL_OFFLINE_TEST:"1",CWL_STAGING_PUBLISHABLE_KEY:"sb_publishable_synthetic_test_1234567890"}});
 const r=compare(out,root,{pwa:true});assert.deepEqual(r.violations,[]);
 assert.ok(r.identical.includes("service-worker.js")&&r.identical.includes("CWL_Mitgliederliste_Vorlage.csv")&&r.identical.includes("manifest.webmanifest"));
 assert.deepEqual(r.replaced,[]);
 const html=fs.readFileSync(path.join(out,"cloud-app.html"),"utf8");
 assert.ok(html.includes('if(location.pathname.endsWith("/cloud-app.html"))return;'),"Registrierungslogik wie LIVE");
 assert.doesNotMatch(fs.readFileSync(path.join(out,"index.html"),"utf8"),/smolmig\.github\.io|yjldnvfwposfwmzmcsow/);
 // Default-Modus bleibt unverändert strikt: TEST-eigener Service Worker wird als Risiko gemeldet
 assert.ok(compare(build(t),root).replaced.some(x=>x.startsWith("service-worker.js")));
 // Negativ: manipulierter Service Worker im PWA-Modus
 fs.appendFileSync(path.join(out,"service-worker.js"),"\n//x");assert.ok(compare(out,root,{pwa:true}).violations.length>0);
});
