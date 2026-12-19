"use strict";
// The TEST lab (#495) is a separate TEST-only extension and must never be part of the product source that LIVE is built from.
// The shell may only offer a neutral extension point; it must not reference lab code, lab RPCs or the staging schema.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const MARKERS=/cwl-test-lab|cwl-lab-sim|coc-lab-sync|cwl_lab_|cwl_staging_[a-z0-9]{8,}|scripts\/staging\/lab/;

function* files(dir,rel=""){
  for(const e of fs.readdirSync(path.join(root,dir),{withFileTypes:true})){
    const r=path.join(rel,e.name);
    if(e.isDirectory()){if(["node_modules",".git","docs","tests","scripts"].includes(e.name)&&dir==="."||e.name==="node_modules")continue;yield* files(path.join(dir,e.name),r)}
    else if(/\.(mjs|js|css|html|sql|ts|json|webmanifest)$/.test(e.name))yield r;
  }
}

test("product source (root files, planner-ui, supabase) contains no TEST-lab code or references",()=>{
  const hits=[];let n=0;
  for(const f of [...files(".")].filter(f=>!/^(\.github|tests|docs|scripts)[\\/]/.test(f))){n++;
    if(MARKERS.test(fs.readFileSync(path.join(root,f),"utf8")))hits.push(f)}
  assert.ok(n>100,"scan covered the product tree ("+n+" files)");
  assert.deepEqual(hits,[],"TEST-lab references in product source: "+hits.join(", "));
});
