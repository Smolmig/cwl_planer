"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.join(__dirname,"..");
const html=fs.readFileSync(path.join(root,"cloud-app.html"),"utf8");
const doc=fs.readFileSync(path.join(root,"docs","APP_SHELL_PARITY_MATRIX.md"),"utf8");
const STATUS=["Keine Shell-Ansicht","Fixture","Eingebettet","Adapter","Integriert","Abgenommen"];
const section=doc.slice(doc.indexOf("## 9. Ansichtsabdeckung"),doc.indexOf("## 8. Befunde"));
const rows=[...section.matchAll(/^\| `(view-[a-z-]+)` \| ([^|]+) \| ([^|]+) \| ([^|]+) \|$/gm)].map(m=>({view:m[1],target:m[2].trim(),status:m[3].trim()}));
test("jede Altansicht aus cloud-app.html steht mit Ziel und gueltigem Status in der Ansichtsabdeckung",()=>{
 const ids=[...new Set([...html.matchAll(/id="(view-[a-z-]+)"/g)].map(m=>m[1]))].sort();
 assert.ok(ids.length>=16,"Altansichten gefunden");
 assert.deepEqual(rows.map(r=>r.view).sort(),ids,"Tabelle und cloud-app.html muessen dieselben Ansichten nennen");
 for(const r of rows){assert.ok(r.target.length>2,r.view+" braucht ein Ziel");assert.ok(STATUS.includes(r.status),r.view+": Status "+r.status);}
});
