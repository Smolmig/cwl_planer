"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"..");
const read=file=>fs.readFileSync(path.join(root,file),"utf8");

test("#226: stats overview and form show concise language, detail stays in disclosures and help",()=>{
 const html=read("cloud-app.html");
 const stats=read("cwl-stats-workspace.mjs")
 assert.match(stats,/Wie entsteht der Formwert/)
 assert.match(stats,/Wilson-Untergrenze/)
 assert.match(stats,/Bester Spieler · Woche ab/)
 assert.doesNotMatch(stats,/Ehrenplatz/)
 assert.match(html,/Datenabdeckung und Importanleitung/)
 assert.doesNotMatch(html,/sxLegacy|statsFormRows/)
});

test("#226: automatic collection status is plain German without leaking internal errors",async()=>{
 const {collectorHealthDisplay}=await import("file://"+path.join(root,"cwl-stats.mjs"));
 const now=Date.parse("2026-11-11T12:00:00Z");
 const ok=collectorHealthDisplay({last_success_at:"2026-11-11T11:00:00Z"},true,now);
 assert.equal(ok.state,"ok");
 assert.match(ok.text,/Kriegsdaten zuletzt erfolgreich geprüft/);
 assert.doesNotMatch(ok.text,/vorläufig|unvollständig/);
 const stale=collectorHealthDisplay({last_success_at:"2026-11-11T07:00:00Z"},true,now);
 assert.equal(stale.state,"stale");
 assert.match(stale.text,/möglicherweise verspätet/);
 assert.match(stale.text,/Neue Angriffe könnten noch fehlen/);
 const bad=collectorHealthDisplay({last_error:"internal_secret_http_429",last_success_at:"2026-11-11T11:00:00Z"},true,now);
 assert.equal(bad.state,"error");
 assert.match(bad.text,/letzte automatische Abgleich ist fehlgeschlagen/);
 assert.doesNotMatch(bad.text,/internal_secret|http_429|Collector|Server-Abgleich/);
 assert.equal(collectorHealthDisplay(null,true,now).state,"none");
 assert.equal(collectorHealthDisplay(null,false,now).state,"none");
});
