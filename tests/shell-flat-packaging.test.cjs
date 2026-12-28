"use strict";
// The flat root files (shell-*.mjs/css) are generated from planner-ui/ and must never drift or pull in fixtures.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.join(__dirname,"..");
const {build,existing}=require("../scripts/shell/build-flat.cjs");
test("generierte Shell-Dateien stimmen mit planner-ui ueberein (kein Drift, keine veralteten Dateien)",()=>{
 const files=build();
 for(const [name,text] of files)assert.equal(fs.existsSync(path.join(root,name))&&fs.readFileSync(path.join(root,name),"utf8"),text,name+" weicht ab: node scripts/shell/build-flat.cjs");
 assert.deepEqual(existing().filter(f=>!files.has(f)),[],"veraltete generierte Dateien");
});
test("gepacktes Bundle enthaelt keine Fixtures, keine Vorschau und nur aufloesbare Importe",()=>{
 const files=build();
 for(const [name,text] of files){
  assert.match(name,/^shell-[a-z0-9-]+\.(mjs|css)$/);
  assert.ok(text.startsWith(name.endsWith(".css")?"/* GENERIERT":"// GENERIERT"));
  if(!name.endsWith(".mjs"))continue;
  assert.doesNotMatch(text,/fixtures\.mjs|fixture-source|demo-extension|preview\.html/,name);
  const version=JSON.parse(fs.readFileSync(path.join(root,"cloud-version.json"),"utf8")).version.replace(/^v/,"");
  for(const m of text.matchAll(/(?:from\s+|import\s*\(\s*)["'](\.\/[^"'?]+)(\?v=[^"']+)?["']/g)){
   assert.ok(fs.existsSync(path.join(root,m[1])),name+" importiert fehlende Datei "+m[1]);
   assert.ok(/^\.\/(shell-|cwl-|cloud-release-history|cloud-help-content)[a-z0-9-]*\.mjs$/.test(m[1]),name+" importiert "+m[1]);
   assert.equal(m[2],"?v="+version,name+": jeder innere Import traegt den Release-Cache-Schluessel ("+m[1]+")");
  }
 }
 assert.ok(!files.has("shell-fixtures.mjs")&&!files.has("shell-fixture-source.mjs"));
 assert.ok(files.has("shell-app.mjs")&&files.has("shell-tokens.css")&&files.has("shell-components.css"));
});
test("die Bruecke zur bestehenden App zeigt im gepackten Modul auf das Wurzel-cloud-app.html",()=>{
 const t=build().get("shell-nav-config.mjs");
 assert.match(t,/new URL\("\.\/cloud-app\.html\?shell=0", import\.meta\.url\)/,"Bruecke oeffnet die bestehende Oberflaeche");
});

test("Loader-Hook: Cache-Schluessel und Host-Begrenzung entsprechen dem Release-Stand",()=>{
 const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8"),version=JSON.parse(fs.readFileSync(path.join(root,"cloud-version.json"),"utf8")).version.replace(/^v/,"");
 const hook=html.slice(html.indexOf("const KEY=\"cwl_shell_ui_v1\""));
 for(const m of hook.matchAll(/shell-[a-z-]+\.(?:mjs|css)\?v=([0-9.]+)/g))assert.equal(m[1],version,"Hook nutzt den Release-Cache-Schluessel");
 assert.match(hook,/"cwl-planer-test\.github\.io","localhost","127\.0\.0\.1","\[::1\]"/,"?shell= wirkt nur auf TEST-/lokalen Hosts");
});

test("Shell-CSS ist wohlgeformt: Klammern ausgeglichen, Auswahllisten nicht zerschnitten (sonst verschluckt der Browser alle folgenden Regeln)",()=>{
 const fs=require("node:fs"),path=require("node:path");
 for(const f of ["shell-tokens.css","shell-components.css"]){
  const css=fs.readFileSync(path.join(__dirname,"..",f),"utf8").replace(/\/\*[\s\S]*?\*\//g,"");
  let depth=0,paren=0,head="";
  for(const ch of css){
   if(ch==="("){paren++}else if(ch===")"){paren--;assert.ok(paren>=0,f+": ueberzaehlige Klammer zu")}
   if(ch==="{"){assert.equal(paren,0,f+": offene Klammer vor { in: "+head.trim().slice(-80));depth++;head=""}
   else if(ch==="}"){depth--;assert.ok(depth>=0,f+": ueberzaehlige }");head=""}
   else if(ch===";"){head=""}
   else head+=ch;
  }
  assert.equal(depth,0,f+": Klammern nicht ausgeglichen");assert.equal(paren,0);
 }
});
