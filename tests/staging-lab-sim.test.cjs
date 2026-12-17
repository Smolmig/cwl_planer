const {test}=require("node:test");
const assert=require("node:assert/strict");
const crypto=require("node:crypto");
const load=()=>import("../scripts/staging/lab/sim/cwl-lab-sim.mjs");
const digest=x=>crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex");
function check(r){
 const e=r.expect;
 if("snapshot" in e)assert.equal(r.snapshot,null,r.label);
 if("finalized" in e)assert.equal(r.finalized,e.finalized,r.label);
 if("missed" in e)assert.equal(r.missedPlayers,e.missed,r.label);
 if("missedPlayers" in e){assert.equal(r.missedPlayers,e.missedPlayers,r.label);assert.equal(r.missedComplete,true)}
 if("observations" in e){assert.equal(r.observations,e.observations,r.label);assert.deepEqual(r.issues,e.issues,r.label)}
 if("status" in e){assert.equal(r.status,e.status,r.label);if(e.choose)assert.equal(r.choose,e.choose,r.label);if(e.attackStatus)assert.equal(r.attackStatus,e.attackStatus,r.label)}
 if("records" in e){assert.equal(r.records,e.records,r.label);if("ambiguous" in e)assert.equal(r.ambiguous,e.ambiguous);if("rejected" in e)assert.equal(r.rejected,e.rejected);if(e.coverage)assert.equal(r.coverage,e.coverage)}
 if("members" in e){assert.equal(r.members,e.members,r.label);if("unknownDonations" in e)assert.equal(r.unknownDonations,e.unknownDonations)}
 if("throws" in e)assert.equal(r.throws,e.throws,r.label);
 if("error" in e)assert.deepEqual(r.error,e.error,r.label);
}
test("alle Szenarien erfüllen ihre erwarteten Ergebnisse über die echte Collector-Logik",async()=>{
 const {SCENARIOS,createSim}=await load();
 for(const name of Object.keys(SCENARIOS)){
  const sim=createSim(name);let prevKey=null;
  const keys=new Set();
  for(let r;(r=sim.step());){check(r);
   if(r.expect.distinctKey){assert.ok(!keys.has(r.key),"war_key je Tag eindeutig");keys.add(r.key)}
   if(r.expect.sameKeyAsPrevious)assert.equal(r.key,prevKey,"dedupe key");
   if(r.key)prevKey=r.key;
   assert.equal(r.source,"synthetic");}
 }
});
test("Wiederholung mit gleichem Seed ist bitgenau, anderer Seed unterscheidet sich",async()=>{
 const {createSim}=await load();
 const run=(seed)=>{const s=createSim("cw-lifecycle",{seed});const out=[];for(let r;(r=s.step());)out.push(r);return digest(out)};
 assert.equal(run(11),run(11));assert.notEqual(run(11),run(12));
});
test("Pause/Reset/Restore: gespeicherter Szenariozustand reproduziert den Stand",async()=>{
 const {createSim}=await load();
 const a=createSim("late-and-repeat");a.step();a.step();const saved=a.state();
 const b=createSim("late-and-repeat");b.restore(saved);assert.deepEqual(b.state().log.map(l=>l.key),saved.log.map(l=>l.key));
 b.reset();assert.equal(b.state().index,0);
});
test("laufender Krieg ist nie final; unbekannte Quellmodi werden abgewiesen; kein Fehler erzeugt Daten",async()=>{
 const {createSim,evaluateStep,classifyHttp}=await load();
 assert.throws(()=>evaluateStep({label:"x",atMs:0,http:429},"fake"),/unknown_source_mode/);
 assert.equal(classifyHttp(401).retry,false);assert.equal(classifyHttp(429).retry,true);assert.equal(classifyHttp(503).retry,true);
 const s=createSim("api-errors");for(let r;(r=s.step());)assert.equal(r.snapshot,undefined);
});

test("Beitritt/Austritt/Wiedereintritt: Mitgliederwechsel sichtbar, unbekannte Spenden nie als 0",async()=>{
 const {createSim}=await load();const s=createSim("roster-join-leave");const log=[];for(let r;(r=s.step());)log.push(r);
 const {pt}=await load();assert.ok(log[0].tags.includes(pt(3))&&!log[1].tags.includes(pt(3))&&!log[1].tags.includes(pt(4)));
 assert.ok(log[2].tags.includes(pt(3))&&!log[2].tags.includes(pt(4))&&log[2].tags.includes(pt(20)),"Wiedereintritt/Neuer");
 assert.equal(log[3].unknownDonations,12);assert.equal(log[4].members,undefined);
});
