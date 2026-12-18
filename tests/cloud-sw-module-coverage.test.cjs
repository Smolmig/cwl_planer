"use strict";
// Service-worker contract: product scripts/modules of the Cloud app must be fetched network-only (never cache-first).
// Existing gaps are LISTED (documented finding, docs/APP_SHELL_PARITY_MATRIX.md) and must not grow: every NEW product file
// (e.g. cwl-plan-rules.js, later shell-*.mjs/css) has to be covered by the cloudModule regex in service-worker.js.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const sw=fs.readFileSync(path.join(root,"service-worker.js"),"utf8");
const re=eval(sw.match(/const cloudModule=(\/.*\/)\.test/)[1]);
const KNOWN_UNCOVERED=new Set(["clan-management-core.js","cwl-deployment-filters.js","cwl-plan-whatif.js","cwl-season-view.mjs","cwl-group-archive.mjs","cwl-archive-recap.mjs","cwl-group-core.mjs","cwl-season-core.mjs","cwl-unified-archive-core.mjs","cwl-archived-deployments-core.mjs","cwl-comparable-form.mjs","cwl-player-linked-history.mjs","cwl-season-lifecycle.mjs","cwl-verified-pause.mjs","cwl-medal-goals.mjs"]);

function referenced(){
  const seen=new Set(),queue=[];
  const scan=(file,asModule)=>{const s=fs.readFileSync(path.join(root,file),"utf8");
    for(const x of s.matchAll(/["'`]\.\/([A-Za-z0-9_-]+\.(?:mjs|js|css))(?:\?[^"'`]*)?["'`]/g))if(x[1]!=="service-worker.js")queue.push(x[1])};
  scan("cloud-app.html");scan("cloud-sync.mjs");
  while(queue.length){const f=queue.pop();if(seen.has(f)||!fs.existsSync(path.join(root,f)))continue;seen.add(f);if(f.endsWith(".mjs"))scan(f)}
  return seen;
}

test("every product file loaded by cloud-app.html / cloud-sync.mjs is network-only, except the documented legacy gaps",()=>{
  const files=referenced();
  assert.ok(files.size>40,"reference scan found the product files");
  const uncovered=[...files].filter(f=>!re.test("/"+f));
  const fresh=uncovered.filter(f=>!KNOWN_UNCOVERED.has(f));
  assert.deepEqual(fresh,[],"new product files must be added to the cloudModule regex in service-worker.js: "+fresh.join(", "));
  const fixed=[...KNOWN_UNCOVERED].filter(f=>re.test("/"+f));
  assert.deepEqual(fixed,[],"these files are now covered, remove them from KNOWN_UNCOVERED: "+fixed.join(", "));
});

test("shared plan rules and future shell modules are network-only; fixture preview files are not product files",()=>{
  for(const f of ["cwl-plan-rules.js","cwl-planning-core.js"])assert.ok(re.test("/"+f),f+" must be network-only");
  // reserved naming for the integrated shell (decision 18.12.): flat shell-*.mjs / shell-*.css — must be covered once they exist
  for(const f of ["shell-app.mjs","shell-tokens.css"])assert.ok(re.test("/"+f),f+" (reserved shell naming) must be network-only in advance");
  const shell=fs.readdirSync(root).filter(f=>/^shell-[a-z0-9-]+\.(mjs|css)$/.test(f));
  for(const f of shell)assert.ok(re.test("/"+f),f+" must be covered by the service-worker network-only rule");
});
