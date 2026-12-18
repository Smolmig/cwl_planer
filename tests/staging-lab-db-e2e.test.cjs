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
