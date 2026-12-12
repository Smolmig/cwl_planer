"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const http=require("node:http");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
const {chromium}=require("playwright");

const root=path.resolve(__dirname,"..");
const core=()=>import(pathToFileURL(path.join(root,"cwl-stats-core.mjs")));
const read=name=>fs.readFileSync(path.join(root,name),"utf8");
const serve=()=>http.createServer((req,res)=>{
 const name=new URL(req.url||"/","http://localhost").pathname.slice(1);
 if(name==="cloud-sync.mjs"){
  res.writeHead(200,{"content-type":"text/javascript"});res.end("export {};\n");return;
 }
 if(name==="cloud-app.html"||name==="cwl-planning-core.js"||
    /^[a-z0-9-]+\.mjs$/.test(name)){
  if(fs.existsSync(path.join(root,name))){
   res.writeHead(200,{"content-type":name.endsWith(".html")?"text/html":"text/javascript"});
   res.end(read(name));return;
  }
 }
 res.writeHead(404);res.end("");
});

test("Austrian period labels distinguish day, ISO calendar week and month across year boundaries",async()=>{
 const {formatTrendPeriod}=await core();
 assert.equal(formatTrendPeriod("2026-11-03","day",{short:true}),"03.11.26");
 assert.equal(formatTrendPeriod("2026-11-03","day"),"03.11.2026");
 assert.equal(formatTrendPeriod("2028-02-29","day"),"29.02.2028");
 assert.equal(formatTrendPeriod("2026-11-02","week",{short:true}),"KW 45/26");
 assert.equal(formatTrendPeriod("2026-11-02","week"),"KW 45/2026 (ab 02.11.2026)");
 assert.equal(formatTrendPeriod("2025-12-29","week",{short:true}),"KW 01/26");
 assert.equal(formatTrendPeriod("2025-12-29","week"),"KW 01/2026 (ab 29.12.2025)");
 assert.equal(formatTrendPeriod("2027-01-01","week",{short:true}),"KW 53/26");
 assert.equal(formatTrendPeriod("2026-11-01","month",{short:true}),"Nov 26");
 assert.equal(formatTrendPeriod("2026-11-01","month"),"November 2026");
 assert.equal(formatTrendPeriod("2026-01-01","month",{short:true}),"Jän 26");
 assert.equal(formatTrendPeriod("2026-01-01","month"),"Jänner 2026");
 assert.throws(()=>formatTrendPeriod("2026-02-30","day"),/Ungültiges Verlaufsdatum/);
 assert.throws(()=>formatTrendPeriod("2026-11-03","unsupported"),/Ungültige Zeitachse/);
});

// The interactive chart uses the shared workspace formatter, covered in stats-integration.
