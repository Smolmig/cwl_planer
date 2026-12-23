"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const read=file=>fs.readFileSync(path.join(root,file),"utf8");

// Die Hilfetexte stehen seit v1.75.0 in cloud-help-content.mjs.
const helpContent=require("node:fs").readFileSync(require("node:path").join(__dirname,"..","cloud-help-content.mjs"),"utf8");
test("Cloud user-facing text is consistent with the statistics and actual features",()=>{
 const html=read("cloud-app.html");
 const ws=read("cwl-stats-workspace.mjs")
 assert.match(ws,/Verpasst/);assert.match(ws,/Kleine Stichprobe/);assert.match(ws,/Dreierquote/)
 assert.match(helpContent,/durchschnittlich erreichte Sterne pro Angriff/)
 const stats=read("cwl-stats.mjs");
 assert.match(read("cwl-stats-workspace.mjs"),/Dreierquote/);
 assert.doesNotMatch(stats,/3★-Hit-Rate/);
 assert.match(helpContent,/Eine Aufstellung allein belegt keine verpassten Angriffe/);
 assert.doesNotMatch(html,/>Hit Rate</);
 assert.match(helpContent,/auf bis zu sieben CWL-Kriegstage/);
 assert.match(html,/Neu in v1\.75\.0/);
});

test("Every Cloud user decision uses the planner's app-native modal",()=>{
 const html=read("cloud-app.html");
 const sync=read("cloud-sync.mjs");
 const backups=read("cloud-backups.mjs");
 const stats=read("cwl-stats.mjs");
 for(const [name,code] of [["cloud-sync",sync],["cloud-backups",backups],["cwl-stats",stats]]){
  assert.doesNotMatch(code,/(?:^|[^\w.])(?:confirm|prompt|alert)\s*\(/m,name+" must not use browser popups");
 }
 assert.match(html,/confirmAction:\(message,options\)=>confirmInline/);
 assert.match(html,/askAction:\(options\)=>askInlineAction/);
 assert.match(sync,/confirmAction:\(message,options\)=>storage\.confirmAction/);
 assert.match(sync,/askAction:options=>storage\.askAction/);
 assert.match(sync,/!await storage\.confirmAction/);
 assert.match(backups,/!await confirmAction/);
 assert.match(stats,/!await confirmAction/);
 assert.match(html,/body:has\(#cloudOverlay\.open\) \.inline-action-backdrop\{z-index:510\}/);
 assert.match(html,/body:has\(#cloudOverlay\.open\) \.inline-action-panel\{z-index:515\}/);
});

test("UX release metadata and cloud app references agree without changing offline PWA",()=>{
 const html=read("cloud-app.html"),sync=read("cloud-sync.mjs");
 const version=JSON.parse(read("cloud-version.json"));
 assert.equal(version.version,"v1.75.0");
 assert.match(html,/const APP_VERSION="v1\.75\.0";/);
 assert.match(html,/cloud-sync\.mjs\?v=1\.75\.0/);
 assert.match(sync,/cloud-backups\.mjs\?v=1\.75\.0/);
 assert.match(read("index.html"),/const APP_VERSION="v1\.1\.0";/);
 assert.match(read("CHANGELOG.md"),/\[1\.3\.8\]/);
});
