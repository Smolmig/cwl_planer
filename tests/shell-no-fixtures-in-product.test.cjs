"use strict";
// Product modules of the app shell must not depend on fixtures (fixtures, fixture-source, preview, demo-extension stay out of builds).
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const dir=path.join(__dirname,"..","planner-ui");
const EXCLUDED=new Set(["fixtures.mjs","fixture-source.mjs","demo-extension.mjs"]);
function files(d,base=""){return fs.readdirSync(path.join(d,base),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(d,path.join(base,e.name)):[path.join(base,e.name)]);}
test("kein Produktmodul der Shell importiert Fixtures oder die Fixture-Quelle",()=>{
 const product=files(dir).filter(f=>/\.mjs$/.test(f)&&!EXCLUDED.has(f));
 assert.ok(product.length>20);
 for(const f of product){
  const src=fs.readFileSync(path.join(dir,f),"utf8");
  assert.doesNotMatch(src,/from\s+["'][^"']*(?:fixtures|fixture-source|demo-extension)\.mjs["']/,f+" importiert Fixtures");
  assert.doesNotMatch(src,/import\(\s*["'][^"']*(?:fixtures|fixture-source|demo-extension)\.mjs["']\s*\)/,f+" laedt Fixtures dynamisch");
 }
});
test("ohne angeschlossene Datenquelle zeigt das Produkt nichts Erfundenes: leere Quelle, ehrliche Fehler",async()=>{
 const {createEmptySource,assertSource}=await import(path.join(dir,"source.mjs"));
 const s=assertSource(createEmptySource());
 assert.equal(s.kind,"empty");assert.deepEqual(s.clans,[]);assert.deepEqual(s.access,[]);assert.deepEqual(s.actions,[]);
 assert.equal(s.initialWorkspace().clan,null);assert.equal(s.switchWorkspace("#2PQ").clan,null);
 await assert.rejects(()=>s.roster.load("#2PQ"),e=>e.code==="network");
 await assert.rejects(()=>s.refresher.run("api"));
 assert.throws(()=>assertSource({kind:"x"}),/unvollständig/);
});
