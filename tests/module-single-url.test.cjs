// A module imported under two URLs is downloaded and evaluated twice by the browser.
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const root=path.join(__dirname,"..");
// Separate pages with their own cache keys, or modules that run without the app.
// cwl-goldpass-core.mjs stays byte-identical to LIVE while the winter event runs (staging-grind-protection).
const SEPARATE=new Set(["cwl-demo.html","grind-obsidian-view.mjs","cloud-member-rule-server-guard.mjs","cwl-grind-battle-evidence.mjs","cwl-grind-bonus-research.mjs","cwl-grind-qualification.mjs","cwl-goldpass-core.mjs"]);
test("every app module is imported under one URL",()=>{
 const seen=new Map(),re=/(?:from\s*|import\(\s*|import\s+)["'`](?:\.\/)?([\w-]+\.mjs)(\?[^"'`]*)?["'`]/g;
 for(const file of fs.readdirSync(root).filter(f=>/\.(mjs|js|html)$/.test(f)&&f!=="service-worker.js"&&!SEPARATE.has(f))){
  for(const m of fs.readFileSync(path.join(root,file),"utf8").matchAll(re)){
   const urls=seen.get(m[1])||new Map();seen.set(m[1],urls);urls.set(m[2]||"",file)}}
 const twice=[...seen].filter(([,urls])=>urls.size>1).map(([name,urls])=>name+": "+[...urls].map(([q,f])=>(q||"(no query)")+" in "+f).join(", "));
 assert.deepEqual(twice,[]);
});
