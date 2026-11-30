const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const html=fs.readFileSync(require("node:path").join(__dirname,"../cloud-app.html"),"utf8"),view=fs.readFileSync(require("node:path").join(__dirname,"../cwl-strategic-pilot-view.mjs"),"utf8");
test("member layout uses available width and single-column mobile cards",()=>{
 assert.match(html,/grid-template-columns:repeat\(auto-fill,minmax\(min\(100%,390px\),1fr\)\)!important/);
 assert.match(html,/@media\(max-width:699px\)\{\s*#view-members #memberList\{grid-template-columns:minmax\(0,1fr\)!important/);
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
 assert.match(html,/\.strategic-roster-comparison\{max-width:1050px/);
});
