const {test}=require("node:test");const assert=require("node:assert/strict");
const path=require("node:path"),{pathToFileURL}=require("node:url");const {spawnSync}=require("node:child_process");
const PORT=process.env.LAB_DB_PORT;
// Läuft nur mit lokaler Labor-DB (scripts/staging/localdb/run-lab-tests.sh setzt LAB_DB_PORT). Ohne sie: ausdrücklich übersprungen, nie "bestanden".
const skip=PORT?false:"LAB_DB_PORT fehlt (keine lokale Labor-DB) – NICHT ausgeführt";
const root=path.resolve(__dirname,"..");
const lit=v=>"'"+JSON.stringify(v).replaceAll("'","''")+"'::jsonb";
function psql(sql){const r=spawnSync("psql",["-h","/tmp","-p",PORT,"-U","postgres","-X","-q","-At","-v","ON_ERROR_STOP=1","cwl_local"],{input:sql,encoding:"utf8"});
 if(r.status!==0)throw Error("psql: "+r.stderr.slice(0,600));return r.stdout.trim().split("\n")}
test("DB-E2E: Krieg über echte Speicherfunktion – Zeilenzahlen gegen von Hand bestimmte Sollwerte",{skip},async()=>{
 const {createSim}=await import(pathToFileURL(path.join(root,"scripts/staging/lab/sim/cwl-lab-sim.mjs")).href);
 const cases=[
  {scenario:"cw-lifecycle",seed:undefined,expect:{wars:1,finalized:1,attacks:18,missed:2}},      // 10 Spieler x 2 Angriffe, 2 vergessen
  {scenario:"cwl-7-days",seed:undefined,expect:{wars:7,finalized:6,attacks:98,missed:1}}];         // 6 Tage x 15 - 1 vergessen + 9 laufende
 for(const c of cases){
  // Tag des Simulationsclans: erst anlegen und lesen, dann Szenario mit diesem Tag erzeugen, dann alles in einer Transaktion schreiben
  const t=psql(`begin;do $$ declare l uuid; begin select id into strict l from auth.users where email='labci@cwl.example.invalid'; perform set_config('request.jwt.claim.sub',l::text,true); end $$;set local role authenticated;select public.cwl_lab_sim_create_clan('E2E')->>'tag';rollback;`).filter(Boolean).pop();
  assert.match(t,/^#2PP[0289PYLQGRJCUV]$/);
  const sim=createSim(c.scenario,{own:t});const stmts=[];
  for(let r;(r=sim.step());)if(r.snapshot)stmts.push(`insert into res select public.cwl_lab_sim_record((select (v->>'id')::uuid from sc),${lit(r.snapshot.war)},${lit(r.snapshot.attacks)},${lit(r.snapshot.missed)});`);
  const out=psql(["begin;","create temp table res(r text);","grant all on res to authenticated;",
   `do $$ declare l uuid; begin select id into strict l from auth.users where email='labci@cwl.example.invalid'; perform set_config('request.jwt.claim.sub',l::text,true); end $$;`,
   "set local role authenticated;","create temp table sc as select public.cwl_lab_sim_create_clan('E2E') v;",
   ...stmts,"reset role;",
   "select 'wars='||count(*)||',finalized='||count(*) filter(where finalized) from public.cwl_stat_wars where clan_id=(select (v->>'id')::uuid from sc);",
   "select 'attacks='||count(*) from public.cwl_stat_attacks where clan_id=(select (v->>'id')::uuid from sc);",
   "select 'missed='||count(*) from public.cwl_stat_missed where clan_id=(select (v->>'id')::uuid from sc);",
   "select 'results='||string_agg(distinct r,'|') from res;","rollback;"].join("\n"));
  const o=Object.fromEntries(out.filter(l=>l.includes("=")).flatMap(l=>l.split(",")).map(x=>x.split("=")));
  assert.equal(Number(o.wars),c.expect.wars,c.scenario+" wars");assert.equal(Number(o.finalized),c.expect.finalized,c.scenario+" finalized");
  assert.equal(Number(o.attacks),c.expect.attacks,c.scenario+" attacks");assert.equal(Number(o.missed),c.expect.missed,c.scenario+" missed");
  assert.doesNotMatch(o.results,/conflicting|out_of_scope/,c.scenario+" Speicherfunktion lehnte ab: "+o.results);
 }
});

// Roster- und Raid-Szenarien der Simulation laufen über die regulären Collector-Wege der Test-DB (cwl_lab_sim_roster / cwl_lab_sim_raid).
test("DB-E2E: Roster- und Raid-Szenario – gespeicherte Zeilen gegen von Hand bestimmte Sollwerte",{skip},async()=>{
 const {createSim}=await import(pathToFileURL(path.join(root,"scripts/staging/lab/sim/cwl-lab-sim.mjs")).href);
 const auth=`do $$ declare l uuid; begin select id into strict l from auth.users where email='labci@cwl.example.invalid'; perform set_config('request.jwt.claim.sub',l::text,true); end $$;`;
 const tag=psql(`begin;${auth}set local role authenticated;select public.cwl_lab_sim_create_clan('Probe')->>'tag';rollback;`).pop();
 assert.match(tag,/^#2PP[0289PYLQGRJCUV]$/);
 // --- Roster: 12 -> Austritt 2 -> Wiedereintritt+1 Neuer -> Spenden unbekannt (Seite abgeschnitten wird abgewiesen)
 const rs=createSim("roster-join-leave",{own:tag});const rst=[];
 for(let r;(r=rs.step());)if(r.evidence)rst.push(`select public.cwl_lab_sim_roster((select (v->>'id')::uuid from sc),'${r.at}'::timestamptz,${lit(r.evidence)});`);
 assert.equal(rst.length,4,"vier lesbare Schritte (der abgeschnittene wird nicht geschrieben)");
 const rp=createSim("raid-weekend",{own:tag});const rdt=[];
 for(let r;(r=rp.step());)if(r.seasons)rdt.push(`insert into res select public.cwl_lab_sim_raid((select (v->>'id')::uuid from sc),${lit(r.seasons)})::text;`);
 assert.equal(rdt.length,5);
 const out=psql(["begin;","create temp table res(r text);","grant all on res to authenticated;",auth,"set local role authenticated;","create temp table sc as select public.cwl_lab_sim_create_clan('E2E2') v;",
  ...rst,...rdt,"reset role;",
  "select 'tenure='||count(*)||',present='||count(*) filter(where is_present) from public.cwl_clan_member_tenure where clan_id=(select (v->>'id')::uuid from sc);",
  "select 'raidobs='||count(*) from private.cwl_grind_raid_observations where clan_id=(select (v->>'id')::uuid from sc);",
  "select 'visits2='||count(*) from public.cwl_clan_member_tenure where clan_id=(select (v->>'id')::uuid from sc) and observed_visits=2;",
  "select 'ctl='||enabled from private.cwl_grind_raid_control;","rollback;"].join("\n"));
 const o=Object.fromEntries(out.filter(l=>l.includes("=")).flatMap(l=>l.split(",")).map(x=>x.split("=")));
 // Spieler 1-12 (12) + Neuer (1) = 13 beobachtete Spieler; zum Schluss sind 13 anwesend (Austritt 3,4 -> 3 kehrt nicht zurück? siehe Szenario: leave [4] im 3. Schritt)
 assert.equal(Number(o.tenure),13,"13 verschiedene Spieler beobachtet");
 assert.equal(Number(o.present),12,"zum Schluss 12 anwesend (12 Mitglieder im letzten lesbaren Schritt)");
 // Raid: beendet 6/6 (1) + abweichende Variante als Konflikt (+1) = 2; laufend/nicht abgeglichen/Wiederholung ergeben nichts Neues
 assert.equal(Number(o.raidobs),2,"zwei Raid-Beobachtungen (Original + Konfliktvariante)");
 assert.equal(o.ctl,"false","globaler Raid-Schalter unverändert");
});
