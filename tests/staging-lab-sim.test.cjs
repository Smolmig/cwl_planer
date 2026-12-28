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

test("Ranked-Referenzstand ist je Simulationsinstanz isoliert (parallel, Reset, Restore, verworfene ältere Beobachtung)",async()=>{
 const {createSim}=await load();
 const run=s=>{const o=[];for(let r;(r=s.step());)o.push(r.choose??r.status);return o};
 const solo=run(createSim("ranked-weeks"));                      // Referenz: Einzellauf mit den echten Collector-Funktionen
 assert.equal(solo[2],"previous","verworfene ältere Wiederholung: bisheriger Stand bleibt");
 // Parallel: eine andere Instanz wird dazwischen angelegt/zurückgesetzt/durchlaufen
 const a=createSim("ranked-weeks"),b=createSim("ranked-weeks");const oa=[],ob=[];
 oa.push(a.step().choose);ob.push(b.step().choose);oa.push(a.step().choose);ob.push(b.step().choose);
 createSim("ranked-weeks");const c=createSim("ranked-weeks");c.step();c.reset();         // neue/zurückgesetzte Instanz darf nichts verfälschen
 oa.push(a.step().choose);ob.push(b.step().choose);
 assert.equal(oa[2],"previous");assert.equal(ob[2],"previous");
 // Restore reproduziert den Verlauf
 const d=createSim("ranked-weeks");d.step();d.step();const saved=d.state();const e=createSim("ranked-weeks");e.restore(saved);createSim("ranked-weeks");
 assert.equal(e.step().choose,"previous");
 // Nach einer verworfenen älteren Beobachtung bleibt der neuere Referenzstand erhalten (nicht durch den älteren ersetzt): erneut dieselbe ältere Wiederholung wird wieder verworfen
 const f=createSim("ranked-weeks");f.step();f.step();assert.equal(f.step().choose,"previous");
 const {SCENARIOS,evaluateStep,newEvalCtx}=await load();const steps=SCENARIOS["ranked-weeks"].steps({...SCENARIOS["ranked-weeks"].params,own:"#2PPPQ0"}).map(x=>({own:"#2PPPQ0",...x}));
 const ctx=newEvalCtx();evaluateStep(steps[0],"synthetic",ctx);const w2=evaluateStep(steps[1],"synthetic",ctx);
 const ref=ctx.rankedPrev;assert.ok(ref);
 assert.equal(evaluateStep(steps[2],"synthetic",ctx).choose,"previous");assert.equal(ctx.rankedPrev,ref,"Referenzstand nach verworfener älterer Beobachtung unverändert");
 assert.equal(evaluateStep(steps[2],"synthetic",ctx).choose,"previous","zweite identische ältere Wiederholung wird ebenfalls verworfen");assert.equal(ctx.rankedPrev,ref);
 assert.equal(w2.choose,"next");
});

test("cwl-complete: Gruppe und Aufstellung je Tag – sieben Runden, genau eine eigene Begegnung je Runde, verschiedene Gegner, Aufstellung = Kriegsstand, reproduzierbar",async()=>{
 const {createSim}=await load();
 const run=()=>{const s=createSim("cwl-complete",{own:"#2PPQ"}),o=[];for(let r;(r=s.step());)o.push(r);return o},a=run(),b=run();
 assert.equal(digest(a.map(r=>r.archive)),digest(b.map(r=>r.archive)),"gleicher Startwert = gleiche Archive");
 assert.equal(a.length,8);
 const last=a[7].archive;assert.equal(last.group.clans.length,8);assert.equal(last.group.rounds.length,7);
 const opp=new Set();
 for(const [i,rd] of last.group.rounds.entries()){
  const own=rd.matches.filter(m=>m.available&&[m.clan.tag,m.opponent.tag].includes("#2PPQ"));assert.equal(own.length,1,"Runde "+(i+1));
  assert.equal(own[0].state,"warEnded");opp.add(own[0].opponent.tag);
  // jeder der 8 Clans spielt je Runde genau einmal
  const seen=rd.matches.filter(m=>m.available).flatMap(m=>[m.clan.tag,m.opponent.tag]);assert.equal(new Set(seen).size,8,"Runde "+(i+1)+" jeder Clan genau einmal");
 }
 assert.equal(opp.size,7,"sieben verschiedene Gegner");
 // Zwischenstände: künftige Runden nicht verfügbar; laufender Tag 7 ist inWar
 const d3=a[2].archive;assert.deepEqual(d3.group.rounds.map(r=>r.matches.filter(m=>m.available).length),[4,4,4,0,0,0,0]);
 assert.equal(a[6].archive.lineup.state,"inWar");assert.equal(a[6].archive.group.rounds[6].matches.find(m=>m.clan.tag==="#2PPQ").state,"inWar");
 // Aufstellung stimmt mit dem Kriegsstand überein (Angriffe und Sterne), Tag 3 mit einem fehlenden Angriff
 for(const r of a.filter(x=>x.archive.state==="warEnded")){
  const atk=r.snapshot.attacks.length,lin=r.archive.lineup.lineup.members.reduce((n,m)=>n+m.attacks.length,0);
  assert.equal(lin,atk,"Tag "+r.archive.day);
  const m=r.archive.group.rounds[r.archive.day-1].matches.find(x=>x.clan.tag==="#2PPQ");assert.equal(m.clan.attacks,atk);assert.equal(m.warTag,r.archive.lineup.warTag);
 }
 assert.equal(a[2].archive.lineup.lineup.members.reduce((n,m)=>n+m.attacks.length,0),14);
});
test("cwl-mid: Planerprofil je Schritt – 20 Mitglieder, gesperrte Tage = beendete Kriege mit deren Spielern, Reserve nie im Krieg, reproduzierbar",async()=>{
 const {createSim}=await load();
 const run=()=>{const s=createSim("cwl-mid",{own:"#2PPQ"}),o=[];for(let r;(r=s.step());)o.push(r);return o},a=run(),b=run();
 assert.equal(a.length,4);assert.deepEqual(a.map(r=>r.profile),b.map(r=>r.profile),"reproduzierbar");
 assert.deepEqual(a.map(r=>r.profile.locks.filter(l=>l.locked).length),[1,2,3,3],"Tag 4 läuft: noch nicht gesperrt");
 const last=a[3].profile,tagOf=Object.fromEntries(last.members.map(m=>[m.id,m.playerTag]));
 assert.equal(last.members.length,20);assert.equal(new Set(last.members.map(m=>m.id)).size,20);assert.equal(new Set(last.members.map(m=>m.playerTag)).size,20);
 for(const d of[1,2,3]){const war=a[d-1].snapshot.attacks,lock=last.locks[d-1];
  const inWar=new Set(a[d-1].archive.lineup.lineup.members.map(m=>m.tag));
  assert.deepEqual(new Set(lock.lineup.map(i=>tagOf[i])),inWar,"Tag "+d+": Aufstellung = Spieler des Kriegs");
  assert.equal(lock.warTag,a[d-1].archive.lineup.warTag);assert.equal(lock.source,"coc-api");assert.equal(Object.keys(lock.snapshots).length,15);
  assert.ok(war.length<=15);
 }
 assert.ok(last.members.slice(15).every(m=>!last.locks.some(l=>l.lineup.includes(m.id))),"Reserve war nie im Krieg");
 assert.ok(last.members.every(m=>m.statuses.length===7&&Number.isInteger(m.townHall)),"Mitgliederformat des Planers");
});

test("Simulationsclan: der automatische Mitgliederabgleich wird beim ersten Aufruf abgeschaltet, von Hand geht er weiter", async () => {
  const { simInvoke } = await import("../scripts/staging/lab/sim/cwl-lab-clash.mjs");
  const rows = { cwl_clans: { clash_tag: "#2PP0" }, cwl_cloud_profiles: { profile_json: { members: [{ playerTag: "#PY2", name: "Eins", townHall: 15 }] } } };
  const sb = { from: t => { const q = { select: () => q, eq: () => q, order: () => q, limit: () => q, maybeSingle: async () => ({ data: rows[t], error: null }), then: r => r({ data: [], error: null }) }; return q; } };
  const kept = new Map(), before = globalThis.localStorage;
  globalThis.localStorage = { getItem: k => kept.has(k) ? kept.get(k) : null, setItem: (k, v) => kept.set(k, v) };
  try {
    const first = await simInvoke(sb, "coc-clan-members", { clanId: "c1" });
    assert.equal(first.data, null);
    assert.equal(kept.get("cwl_auto_roster_c1"), "off");
    const second = await simInvoke(sb, "coc-clan-members", { clanId: "c1" });
    assert.deepEqual(second.data.members.map(m => m.tag), ["#PY2"]);
  } finally { globalThis.localStorage = before; }
});
