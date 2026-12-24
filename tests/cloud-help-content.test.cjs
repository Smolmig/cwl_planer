"use strict";
// Schutz gegen veraltete Hilfe: Beschriftungen, Ansichten, Werte und Prüfstand müssen zur App passen.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
const root=path.resolve(__dirname,"..");
const read=f=>fs.readFileSync(path.join(root,f),"utf8");
const load=f=>import(pathToFileURL(path.join(root,f)).href);
const app=read("cloud-app.html");

// Alle Quellen der Cloud-App, aber ohne die Hilfe selbst und ohne Versionsnotizen.
function appSources(){
 const files=fs.readdirSync(root).filter(f=>/\.(mjs|js)$/.test(f)&&!/^(cloud-help-|cloud-release-history|grind-|service-worker)/.test(f));
 const html=app.replace(/<div class="latest-changelog"[\s\S]*?<\/ul>/,"");
 return [html,...files.map(read)].join("\n").replace(/&amp;/g,"&");
}

test("Hilfe wurde für die aktuelle Cloud-Version geprüft",async()=>{
 const {REVIEWED_FOR}=await load("cloud-help-content.mjs");
 assert.equal(REVIEWED_FOR,JSON.parse(read("cloud-version.json")).version,
  "Neuer Cloud-Release: betroffene Hilfethemen und FAQ prüfen, anpassen und REVIEWED_FOR hochsetzen.");
});

// Grenze: geprüft wird nur, ob der Wortlaut irgendwo in den App-Quellen steht. Wird nur eine von
// mehreren Stellen umbenannt, bleibt der Test grün.
test("Jede [[Beschriftung]] der Hilfe kommt in den App-Quellen vor",async()=>{
 const {TOPICS,FAQ,CATEGORIES,blockTexts}=await load("cloud-help-content.mjs");
 const texts=[...TOPICS.flatMap(t=>[t.summary,...t.blocks.flatMap(blockTexts)]),...FAQ.map(f=>f.a),...CATEGORIES.map(c=>c.sub)];
 const labels=new Set(texts.flatMap(t=>[...t.matchAll(/\[\[(.+?)\]\]/g)].map(m=>m[1])));
 assert.ok(labels.size>60);
 const sources=appSources();
 assert.deepEqual([...labels].filter(l=>!sources.includes(l)),[],"In der App umbenannt oder entfernt – Hilfe anpassen");
});

test("Jede Ansicht der App hat mindestens ein Hilfethema",async()=>{
 const {topicsForView}=await load("cloud-help-content.mjs");
 const alias={"clan-management":"management",clan:"account",appearance:"settings",updates:"settings",help:null};
 const tiles=[...app.matchAll(/<button[^>]*data-more-action="([a-z-]+)"/g)].map(m=>m[1]);
 const nav=[...app.matchAll(/<button class="navbtn[^>]*data-view="([a-z]+)"/g)].map(m=>m[1]);
 const stats=[...app.matchAll(/data-stats-section="([a-z]+)"/g)].map(m=>"stats:"+m[1]);
 assert.ok(tiles.length>=10&&nav.length>=4&&stats.length>=6,"Navigation nicht gefunden: Test anpassen");
 const missing=[...new Set([...tiles,...nav,...stats,"season","grind"])]
  .map(v=>v in alias?alias[v]:v).filter(Boolean).filter(v=>!topicsForView(v).length);
 assert.deepEqual(missing,[],"Neue Ansicht ohne Hilfethema");
});

test("Verweise, Bereiche und Ziele der Themen sind gültig",async()=>{
 const {TOPICS,FAQ,CATEGORIES,AUDIENCE,topicById}=await load("cloud-help-content.mjs");
 assert.equal(new Set(TOPICS.map(t=>t.id)).size,TOPICS.length,"doppelte Themen-ID");
 const goes=["account","profiles","members","plan","summary","stats","rules","backup","management","goldpass","grind","archive","install","settings"];
 for(const t of TOPICS){
  assert.ok(CATEGORIES.some(c=>c.id===t.cat),t.id);
  assert.ok(!t.who||AUDIENCE[t.who],t.id);
  assert.ok(!t.go||goes.includes(t.go),t.id+": "+t.go);
  for(const r of t.related||[])assert.ok(topicById(r),t.id+" → "+r);
 }
 for(const c of CATEGORIES)assert.ok(TOPICS.some(t=>t.cat===c.id),"leerer Bereich "+c.id);
 for(const f of FAQ)assert.ok(topicById(f.topic),f.q);
 const all=JSON.stringify([TOPICS.map(t=>[t.title,t.summary,t.blocks]),FAQ]);
 assert.doesNotMatch(all,/\b(Collector|Shell|RPC|RLS|Revision|Snapshot|UUID|Solver|Owner-)\b/,"Entwicklerbegriffe gehören nicht in die Hilfe");
});

test("Genannte Werte entsprechen den Berechnungen der App",async()=>{
 const {topicById,blockTexts,plain}=await load("cloud-help-content.mjs");
 const text=id=>plain([topicById(id).summary,...topicById(id).blocks.flatMap(blockTexts)].join(" "));
 // Formwert
 assert.match(read("cwl-stats-core.mjs"),/\.65\*b\.performanceIndex\+\.35\*b\.reliability/);
 assert.match(text("form"),/65 % Angriffsleistung \+ 35 % Zuverlässigkeit/);
 const {thresholds}=await load("cwl-stats-workspace.mjs");
 const terms=id=>plain(topicById(id).blocks.flatMap(b=>b.terms||[]).map(x=>x.join(" ")).join(" "));
 for(const days of [30,90,180])for(const min of thresholds[days])assert.ok(terms("form-rank").includes(min+" ("+days+" Tage)"),min+" / "+days+" Tage");
 // Das Rechenbeispiel wird mit der echten Berechnung nachgerechnet.
 const {computePlayerFormWindows}=await load("cwl-stats-core.mjs");
 const window30=(sameRH,sameTriples,otherRH,missed)=>{
  const now=Date.parse("2026-12-23"),wars=[],attacks=[],missedEvents=[];
  for(let i=0;i<sameRH+otherRH+missed;i++){
   wars.push({war_key:"w"+i,war_type:"cwl",source:"api",finalized:true,started_at:new Date(now-(i+1)*3600000).toISOString(),roster_tags:["#2PP"],missed_log_complete:true});
   if(i<sameRH+otherRH)attacks.push({war_key:"w"+i,attacker_tag:"#2PP",attacker_th:16,defender_th:i<sameRH?16:15,stars:i<sameTriples?3:2,destruction:90,attack_order:1});
   else missedEvents.push({war_key:"w"+i,player_tag:"#2PP",missed_count:1});
  }
  return computePlayerFormWindows(wars,attacks,{asOf:now,windows:[30],missedEvents}).players[0].windows[30];
 };
 const example=window30(12,8,7,1),calc=topicById("form").blocks.find(b=>b.calc).calc.slice(1).map(x=>x[1]);
 assert.deepEqual([calc[0],calc[1],calc.at(-1)],[String(example.performanceIndex),String(example.reliability),String(example.formIndex)]);
 assert.equal(window30(4,4,0,0).performanceIndex,71);
 assert.match(text("form"),/4 Dreier aus 4 Angriffen ergeben Leistung 71/);
 // Fairness
 assert.match(app,/rotStats\.spread<=1\?"sehr fair":rotStats\.spread<=2\?"okay":"ungleich"/);
 assert.match(text("fairness"),/bis 1 „sehr fair“, 2 „okay“/);
 // Beförderungskriterien (Standardwerte)
 const rule=name=>Number(read("clan-management-core.js").match(new RegExp(name+":(\\d+)"))[1]);
 const promotion=text("promotion");
 for(const part of [
  rule("performance_min_days")+" bestätigte Clantage",rule("performance_min_attacks")+" belegte Angriffe",
  rule("performance_three_star_percent")+" % Dreierquote","von "+rule("performance_lookback_days")+" Tagen",
  rule("loyalty_min_days")+" Clantage",rule("loyalty_min_donations")+" nachweislich",
  "an "+rule("loyalty_min_active_days")+" Tagen","von "+rule("loyalty_lookback_days")+" Tagen",
 ])assert.ok(promotion.includes(part),part);
 // Beförderungen nur für Mitglieder; der Treueweg verlangt zusätzlich eine frische Spende.
 const core=read("clan-management-core.js");
 assert.equal((core.match(/person\.rank!=="member"\|\|person\.returnRankNote/g)||[]).length,2);
 assert.match(promotion,/nur für den Rang Mitglied/);
 assert.match(core,/Math\.min\(14,rules\.loyalty_lookback_days\)/);
 assert.match(promotion,/in den letzten 14 Tagen ein Spendenzuwachs/);
 // Cloud-Backup enthält weder Verlosungs- noch Raid- oder Ranked-Tabellen.
 assert.doesNotMatch(read("cloud-portable-backup-core.mjs"),/cwl_(grind|goldpass|activity|raid|ranked)/i);
 assert.match(text("backup-cloud"),/Nicht in der Datei: Verlosungen/);
 // 8-Sterne-Ziel
 assert.match(read("cwl-medal-goals.mjs"),/MEDAL_GOAL_STARS = 8/);
});

test("Suche findet Themen und Fragen auch ohne Umlaute und Großschreibung",async()=>{
 const {searchHelp,topicsForView}=await load("cloud-help-content.mjs");
 assert.equal(searchHelp("backup wiederherstellen").topics[0].id,"restore-cloud");
 assert.ok(searchHelp("ZUVERLASSIGKEIT").topics.some(t=>t.id==="form"));
 assert.equal(searchHelp("passwort").topics[0].id,"password");
 assert.ok(searchHelp("push").faq.length);
 for(const [query,id] of [["clan verlassen","leave"],["abmelden","leave"],["profil löschen","profiles"]])
  assert.ok(searchHelp(query).topics.some(t=>t.id===id),query);
 assert.deepEqual(searchHelp("xyzxyz"),{topics:[],faq:[]});
 assert.deepEqual(searchHelp("  "),{topics:[],faq:[]});
 assert.equal(topicsForView("stats:ranked")[0].id,"ranked");
 assert.equal(topicsForView("summary")[0].id,"deployments");
});

test("Hilfe wird erst beim Öffnen geladen und nie aus dem Offline-Cache bedient",()=>{
 assert.match(app,/import\("\.\/cloud-help-view\.mjs\?v=/);
 assert.doesNotMatch(app,/<script[^>]+cloud-help/);
 assert.match(read("service-worker.js"),/cloud-help\(\?:-content\|-view\)\?/);
});

test("Hilfelinks werden für Beobachter nicht gesperrt",()=>{
 assert.match(read("cloud-sync.mjs"),/if\(el\.dataset\.openHelp\)continue;[\s\S]{0,900}role==="viewer" && !keep\.has/);
});

test("Hilfe hebt Zeilen nur mit echter Maus hervor, nicht beim Wischen",()=>{
 const rules=read("cloud-help.css").split("\n").filter(line=>line.includes(":hover{"));
 assert.ok(rules.length);
 assert.deepEqual(rules.filter(line=>!line.startsWith("@media(hover:hover) and (pointer:fine)")),[]);
});
