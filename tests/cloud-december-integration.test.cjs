"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const root=path.resolve(__dirname,".."),read=p=>fs.readFileSync(path.join(root,p),"utf8");
function importClosure(entry){
 const seen=new Set(),pending=[entry];
 while(pending.length){
  const file=pending.pop();if(seen.has(file))continue;seen.add(file);
  const source=read(file);
  for(const [,specifier] of source.matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)["'](\.[^"']+)["']/g)){
   const relative=path.posix.normalize(path.posix.join(path.posix.dirname(file),specifier.split("?")[0]));
   assert.ok(!relative.startsWith("../")&&fs.existsSync(path.join(root,relative)),file+" needs "+relative);
   pending.push(relative);
  }
 }
 return seen;
}
// Die Hilfetexte stehen seit v1.75.0 in cloud-help-content.mjs.
const helpContent=require("node:fs").readFileSync(require("node:path").join(__dirname,"..","cloud-help-content.mjs"),"utf8");
test("combined collector deployment includes exact local import closure, including dynamically imported runner",()=>{
 const base="supabase/functions/coc-stats-collector/";
 const files=importClosure(base+"index.ts");
 for(const file of [base+"collector-strategic-runner.mjs",base+"collector-strategic-cycle.mjs",base+"collector-strategic-history.mjs",base+"collector-strategic-solver-memo.mjs","cwl-planning-core.js","cwl-strategic-history-adapter.mjs","cwl-strategic-experiment.mjs","cwl-strategic-rest.mjs"])
  assert.ok(files.has(file),file+" must ship with the collector");
 // The linked-clan shadow entry point is not called by production collector.
 assert.ok(!files.has(base+"collector-strategic-linked-shadow.mjs"));
});
test("combined worker import closure ships the same solver and bypasses offline cache",()=>{
 const files=importClosure("cwl-strategic-preview-worker.mjs"),sw=read("service-worker.js");
 for(const file of ["cwl-planning-core.js","cwl-strategic-pilot.mjs","cwl-strategic-rest.mjs","cwl-strategic-experiment.mjs"])
  assert.ok(files.has(file),file);
 assert.ok(sw.includes("cwl-strategic-[a-z-]+\\.mjs"));
 assert.match(read("cloud-sync.mjs"),/new Worker\("\.\/cwl-strategic-preview-worker\.mjs\?v=1\.75\.0"/);
});
test("both archive-confirmed reference and loading feedback survive integration",()=>{
 const stats=read("cwl-stats.mjs"),html=read("cloud-app.html");
 assert.match(stats,/memberFormHistory=\{\.\.\.merged,cwlScope,partial:/);
 assert.match(stats,/strategicSnapshot=\{clanId:id,clanTag:ctx.clanTag,role:ctx.role/);
 assert.match(stats,/asOf:captured.at,cwlScope:history.cwlScope/);
 assert.match(stats,/notice\(message,"loading"\)/);
 assert.match(html,/Kombi-Form · CW \+ CWL/);
 assert.match(html,/Stand prüfen/);
 assert.match(helpContent,/Planfreigabe und Vorschläge verwaltest du ausschließlich bei \[\[Mitglieder\]\]/);
});
