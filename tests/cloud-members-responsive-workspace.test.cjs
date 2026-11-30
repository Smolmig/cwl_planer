const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const html=fs.readFileSync(require("node:path").join(__dirname,"../cloud-app.html"),"utf8"),view=fs.readFileSync(require("node:path").join(__dirname,"../cwl-strategic-pilot-view.mjs"),"utf8");
test("member layout uses aligned comparison rows and compact mobile actions",()=>{
 assert.match(html,/#view-members #memberList\{display:block!important;background:var\(--card\)/);
 assert.match(html,/--member-columns:minmax\(0,1.05fr\) minmax\(0,1.8fr\) 100px 64px minmax\(96px,auto\)/);
 assert.match(html,/id="membersWorkspaceNav"/);
 assert.match(html,/role="listitem"/);
 assert.match(html,/#view-members #cloudMembersSyncBtn,#view-members #guestImportMembersBtn\{width:auto!important/);
 assert.match(html,/member-sort-highlight/);assert.match(html,/Rotation: "\+rotationWeightLabel\(m\)/);
 assert.match(html,/name="cwl_member_filter_query" autocomplete="off"/);
 assert.match(html,/data-1p-ignore data-lpignore="true"/);
 assert.match(html,/inkl\. Ausgetretene/);
});
test("roster participation and comparison are responsive without replacing existing controls",()=>{
 assert.match(view,/strategic-participation-answers/);assert.match(view,/strategic-roster-comparison/);
 assert.match(view,/strategic-roster-jump/);assert.match(view,/root.open=false/);
 assert.match(html,/\.strategic-participation-answers\{display:grid;grid-template-columns:repeat\(auto-fill/);
 assert.match(html,/\.strategic-roster-workspace\{display:grid;grid-template-columns:minmax\(300px,460px\) minmax\(0,1fr\)/);
 assert.match(view,/root\.dataset\.workspace/);assert.match(view,/membersRosterTab/);
});
