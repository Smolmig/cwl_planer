"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const read=file=>fs.readFileSync(path.join(root,file),"utf8");
const html=read("cloud-app.html");

const helpContent=require("node:fs").readFileSync(require("node:path").join(__dirname,"..","cloud-help-content.mjs"),"utf8");
test("#226 clan management shows plain actions and keeps detailed evidence behind a disclosure",()=>{
 const section=html.slice(html.indexOf('<section id="view-clan-management"'),html.indexOf('<section id="view-account"'));
 assert.ok(section.length>0);
 assert.match(section,/<h2 id="clanManagementTitle">Clanverwaltung<\/h2>/);
 assert.match(section,/Rangänderungen führst du selbst in Clash durch/);
 assert.match(section,/bestätigte Kriegsdaten/);
 assert.match(section,/data-management-filter="open"/);
 assert.match(section,/data-management-filter="all"/);
 assert.match(section,/Wann eine Beförderung prüfen\?/);
 assert.match(section,/Angriffsleistung berücksichtigen/);
 assert.match(section,/Mindestens belegte Angriffe/);
 assert.match(section,/Rückkehr prüfen ab \(Tage Abwesenheit/);
 assert.match(section,/<details class="clan-management-criteria clan-management-explanation"><summary>Wie entstehen diese Vorschläge\?<\/summary>/);
 assert.match(section,/maximal 3 Stunden Abstand/);
 assert.match(section,/Keine automatische Beförderung, Degradierung oder Änderung am CWL-Plan/);
 assert.doesNotMatch(section,/Leistungspfad aktiv|Treuepfad aktiv|Ränge & Nachweise/);
});

test("#226 review labels are clear, but permanent storage decisions and permission checks remain unchanged",()=>{
 assert.match(html,/\["Als geprüft markieren","acknowledged"\]/);
 assert.match(html,/\["Vorschlag ausblenden","exception"\]/);
 assert.match(html,/item.state==="acknowledged"\?"Geprüft"/);
 assert.match(html,/item.state==="exception"\?"Ausgeblendet"/);
 assert.match(html,/\?"Wieder anzeigen":"Prüfung wieder öffnen"/);
 assert.match(html,/cloud\.saveManagementReview\(/);
 assert.match(html,/!cloud\.active\|\|!cloud\.isOwner\(\)/);
 assert.match(html,/clan!==clanManagementContext/);
 assert.match(helpContent,/\[\[Als geprüft markieren\]\]/);
 assert.match(helpContent,/\[\[Vorschlag ausblenden\]\]/);
 assert.match(helpContent,/\[\[Wieder anzeigen\]\]/);
 assert.match(helpContent,/\[\[Prüfung wieder öffnen\]\]/);
});

test("#226 copy release applies only to Cloud and preserves local PWA version",()=>{
 assert.match(html,/Neu in v1\.75\.0/);
 assert.match(html,/const APP_VERSION="v1\.75\.0"/);
 assert.equal(JSON.parse(read("cloud-version.json")).version,"v1.75.0");
 assert.match(read("index.html"),/const APP_VERSION="v1\.1\.0"/);
 assert.match(read("CHANGELOG.md"),/\[1\.75\.0\]/);
});
