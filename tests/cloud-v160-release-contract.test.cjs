"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const read=p=>fs.readFileSync(path.join(root,p),"utf8");

// Die Hilfetexte stehen seit v1.76.0 in cloud-help-content.mjs.
const helpContent=require("node:fs").readFileSync(require("node:path").join(__dirname,"..","cloud-help-content.mjs"),"utf8");
test("cloud release version, banner, module cache-busting and metadata remain synchronized",()=>{
 const html=read("cloud-app.html");
 const sync=read("cloud-sync.mjs");
 const live=read("cwl-live.mjs");
 const json=JSON.parse(read("cloud-version.json"));
 assert.equal(json.version,"v1.76.0");
 assert.match(json.summary,/Update-Verlauf|Mitglieder|Clanverwaltung|Clanwechsel|Statistik|Vergleich|CWL|Form|Einsatz|Freigabe|Vorschlag|Sicherung|Backup|wiederherstellen|Grind|Goldpass/);
 assert.equal(json.released,"2026-12-28");
 assert.match(read("CHANGELOG.md"),/## \[1\.76\.0\] - 2026-12-28/);
 assert.match(sync,/import\("\.\/cwl-strategic-pilot-view\.mjs\?v=1\.76\.0"\)/,"updated lazy view must use the release cache key");
 assert.match(html,/const APP_VERSION="v1\.76\.0"/);
 assert.match(html,/Neu in v1\.76\.0/);
 assert.match(html,/cloud-sync\.mjs\?v=1\.76\.0/);
 assert.match(html,/cwl-planning-core\.js\?v=1\.76\.0/);
 assert.match(html,/cwl-deployment-filters\.js\?v=1\.76\.0/);
 for(const mod of ["cloud-backups","cwl-live","cwl-stats","cwl-current-war"])
  assert.ok(sync.includes('"./'+mod+'.mjs?v=1.76.0"'),mod+" must be cache-busted");
 assert.match(live,/cwl-live-core\.mjs\?v=1\.76\.0/);
 assert.match(live,/cwl-verified-pause\.mjs\?v=1\.27\.0/);
 assert.doesNotMatch(html,/v1\.5\.2(?=["<])/,"old live version not visible");
});
test("offline planner format, file cache and existing profiles are not migrated",()=>{
 const offline=read("index.html");
 const sw=read("service-worker.js");
 assert.match(offline,/const APP_VERSION="v1\.1\.0"/);
 assert.match(offline,/const DATA_VERSION=9/);
 assert.match(sw,/cwl-planer-v1-1-0/);
 assert.match(sw,/cloudModule=.*cloud-app/);
 const cloud=read("cloud-app.html");
 assert.match(cloud,/const DATA_VERSION=9/);
 assert.match(cloud,/const STORAGE_KEY="cwl_planer_mobile_v9"/);
 assert.match(cloud,/getPlanningState:\(\)=>\(\{ok:lastPlan\?\.ok===true/);
});
test("preparation advice remains strictly read-only and cached lineups cannot impersonate current API",()=>{
 const live=read("cwl-live.mjs");
 assert.match(live,/let staleRoundDays=new Set\(\),lastSuccessfulProfile=null/);
 assert.match(live,/lastSuccessfulProfile===ctx\.profile/);
 assert.match(live,/Clash-Abgleich derzeit nicht aktuell/);
 assert.match(live,/lastSuccessfulAt>0/);
 assert.match(live,/const stillCurrent=\(\)=>/);
 assert.match(live,/!stillCurrent\(\)/);
});

test("all strategic browser modules bypass offline service-worker cache",()=>{const sw=read("service-worker.js");assert.ok(sw.includes("cwl-strategic-[a-z-]+\\.mjs"));});

test("notification UI modules share the current release cache key and remain outside offline storage",()=>{
 const sync=read("cloud-sync.mjs"),view=read("cwl-notification-view.mjs"),sw=read("service-worker.js"),html=read("cloud-app.html");
 assert.ok(sync.includes("./cwl-notification-view.mjs?v=1.76.0"));
 assert.ok(view.includes("./cwl-notification-core.mjs?v=1.76.0"));
 assert.ok(sw.includes("cwl-notification-[a-z-]+\\.mjs"));
 assert.ok(sync.includes("#cwlNotificationDialog[open]"));
 assert.ok(helpContent.includes("„Gelesen“ gilt nur auf diesem Gerät"));
});

test("decision details release keeps current published evidence distinct from preview",()=>{
 const sync=read("cloud-sync.mjs"),view=read("cwl-strategic-pilot-model.mjs"),html=read("cloud-app.html");
 assert.ok(sync.includes("trace.baseRevision===revision"));
 assert.ok(sync.includes("trace.observedAt===published.observedAt"));
 assert.ok(view.includes("Für die veröffentlichte Aufstellung ist keine damalige Begründung gespeichert"));
 assert.ok(html.includes("Warum diese Aufstellung?"));
});


test("Grind qualification module bypasses offline cache and shares release cache key",()=>{
 const sw=read("service-worker.js");
 assert.ok(sw.includes("cwl-grind-qualification\\.mjs"));
 for(const mod of ["cwl-activity-campaign.mjs","cwl-activity-campaign-view.mjs"])assert.ok(read(mod).includes("./cwl-grind-qualification.mjs?v=1.76.0"));
});
