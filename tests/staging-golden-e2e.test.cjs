const {test}=require("node:test");const assert=require("node:assert/strict");
const path=require("node:path"),{pathToFileURL}=require("node:url");
const root=path.resolve(__dirname,"..");const imp=p=>import(pathToFileURL(path.join(root,p)).href);
// Unabhängig von der Sim-Engine von Hand definierte Rohantwort (Clash /currentwar-Form) mit festen Sollwerten.
// Kette: Rohantwort → buildWarSnapshot (Collector) → gespeicherte Zeilenform → computeWarStats (App-Berechnung).
const T=(s)=>"#"+s;const own="#2PPPP0",opp="#8LLLL0";
const raw={state:"warEnded",teamSize:3,attacksPerMember:2,startTime:"20261201T100000.000Z",endTime:"20261202T100000.000Z",
 clan:{tag:own,name:"Golden",members:[
  {tag:T("2PPPQ0"),name:"Alpha",townhallLevel:15,mapPosition:1,attacks:[{attackerTag:T("2PPPQ0"),defenderTag:T("8LLLQ0"),stars:3,destructionPercentage:100,order:1},{attackerTag:T("2PPPQ0"),defenderTag:T("8LLLR0"),stars:2,destructionPercentage:80,order:4}]},
  {tag:T("2PPPR0"),name:"Beta",townhallLevel:14,mapPosition:2,attacks:[{attackerTag:T("2PPPR0"),defenderTag:T("8LLLR0"),stars:3,destructionPercentage:100,order:2}]},
  {tag:T("2PPPY0"),name:"Gamma",townhallLevel:13,mapPosition:3,attacks:[]}]},
 opponent:{tag:opp,name:"Gegner",members:[
  {tag:T("8LLLQ0"),name:"G1",townhallLevel:15,mapPosition:1,attacks:[]},{tag:T("8LLLR0"),name:"G2",townhallLevel:14,mapPosition:2,attacks:[]},{tag:T("8LLLY0"),name:"G3",townhallLevel:13,mapPosition:3,attacks:[]}]}};
const now=Date.parse("2026-12-10T00:00:00Z");
async function pipeline(){
 const {buildWarSnapshot}=await imp("supabase/functions/coc-stats-collector/collector-core.mjs");
 const snap=buildWarSnapshot(raw,own,{now});const stats=await imp("cwl-stats-core.mjs");return {snap,stats};
}
test("Rohantwort → Collector: erwartete Zeilen (feste Sollwerte, nicht aus der Engine abgeleitet)",async()=>{
 const {snap}=await pipeline();
 assert.equal(snap.war.war_key,"normal:20261201T100000.000Z:"+opp);
 assert.equal(snap.war.team_size,3);assert.equal(snap.war.finalized,true);
 assert.deepEqual(snap.attacks.map(a=>[a.attacker_tag,a.attack_order,a.stars,a.destruction]).sort(),
  [[T("2PPPQ0"),1,3,100],[T("2PPPQ0"),2,2,80],[T("2PPPR0"),1,3,100]].sort());
 assert.equal(snap.attacks.length,3);
});
test("Collector → App-Berechnung: Trefferquote, Sterne, mögliche Angriffe, je Spieler",async()=>{
 const {snap,stats}=await pipeline();
 const war={...snap.war,source:"api",finalized:true};
 const r=stats.computeWarStats([war],snap.attacks,{asOf:now,type:"normal",days:"all"});
 assert.equal(r.attacks,3);assert.equal(r.possibleAttacks,6);
 assert.equal(r.hitRate,67);            // 2 von 3 Angriffen mit 3 Sternen
 assert.equal(r.averageStars,2.67);     // (3+2+3)/3
 const by=Object.fromEntries(r.rows.map(x=>[x.tag,x]));
 const A=by[T("2PPPQ0")],B=by[T("2PPPR0")];
 assert.deepEqual([A.attacks,A.threes,A.averageStars,A.hitRate],[2,1,2.5,50]);   // (3+2)/2 Sterne, 1 von 2 mit 3 Sternen
 assert.deepEqual([B.attacks,B.threes,B.averageStars,B.hitRate],[1,1,3,100]);
 const G=by[T("2PPPY0")];assert.ok(!G||G.missed===null,"Gamma: ohne Missed-Log kein erfundener Wert 0");
 assert.equal(r.missingCoverage,true,"fehlendes Missed-Log wird als Lücke ausgewiesen, nicht als 0");
});
test("Negativfälle: laufender Krieg wird nicht final, unvollständiges Roster wird abgewiesen, Wiederholung liefert identische Zeilen",async()=>{
 const {buildWarSnapshot}=await imp("supabase/functions/coc-stats-collector/collector-core.mjs");
 const running=buildWarSnapshot({...raw,state:"inWar"},own,{now});assert.notEqual(running?.war?.finalized,true);
 assert.throws(()=>buildWarSnapshot({...raw,clan:{...raw.clan,members:raw.clan.members.slice(0,2)}},own,{now}),/incomplete_war_roster/);
 assert.equal(buildWarSnapshot({...raw,endTime:"20261209T235950.000Z"},own,{now}),null,"frisch beendet: erst nach Stabilisierung final");
 const a=buildWarSnapshot(raw,own,{now}),b=buildWarSnapshot(JSON.parse(JSON.stringify(raw)),own,{now});assert.deepEqual(a,b);
});
