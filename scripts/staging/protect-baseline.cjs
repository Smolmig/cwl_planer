"use strict";
// Erzeugt tests/fixtures/staging-v1.74.0-protected.json: SHA-256 aller für die Weihnachts-Grind-Kampagne (Ende 28.12.2026 20:00 MEZ)
// und den Collector relevanten Dateien im LIVE-Stand v1.74.0 (Tag). Einmalig/bewusst neu zu erzeugen, nie automatisch in CI.
const {execFileSync}=require("node:child_process"),crypto=require("node:crypto"),fs=require("node:fs"),path=require("node:path");
const root=path.resolve(__dirname,"../..");const TAG=process.argv[2]||"v1.74.0";
const git=(...a)=>execFileSync("git",a,{cwd:root,maxBuffer:1<<28});
const list=git("ls-tree","-r","--name-only",TAG).toString().split("\n").filter(Boolean);
const PROT=/^(supabase\/migrations\/|supabase\/functions\/)|(^|\/)(cwl-grind|cwl-activity|cwl-goldpass|cwl-raffle|grind-)[^/]*$|^scripts\/cwl-(activity|grind|goldpass|season|rollover)[^/]*$/;
const files={};for(const f of list)if(PROT.test(f))files[f]=crypto.createHash("sha256").update(git("cat-file","blob",`${TAG}:${f}`)).digest("hex");
fs.writeFileSync(path.join(root,"tests/fixtures/staging-v1.74.0-protected.json"),JSON.stringify({tag:TAG,commit:git("rev-parse",TAG+"^{commit}").toString().trim(),count:Object.keys(files).length,files},null,1)+"\n");
console.log(Object.keys(files).length+" geschützte Dateien aus "+TAG);
