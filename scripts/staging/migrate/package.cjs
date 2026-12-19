"use strict";
// Erzeugt das Migrationspaket (Dateien + manifest.json) aus scripts/staging/migrations/ für das Testrepo.
const fs=require("node:fs"),path=require("node:path");const g=require("./guard.cjs");
const src=path.resolve(__dirname,"../migrations"),out=process.argv[2];
if(!out)throw new Error("Aufruf: package.cjs <zielordner>");
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});
const names=fs.readdirSync(src).filter(f=>f.endsWith(".sql")).sort();
const migrations=names.map(n=>{const b=fs.readFileSync(path.join(src,n));fs.writeFileSync(path.join(out,n),b);return {name:n,sha256:g.sha(b)};});
fs.writeFileSync(path.join(out,"manifest.json"),JSON.stringify({project:g.TEST_REF,migrations},null,1)+"\n");
g.loadManifest(out);console.log(`Paket mit ${migrations.length} Migration(en) in ${out}`);
