const {test}=require("node:test");const assert=require("node:assert/strict");const {spawn,spawnSync}=require("node:child_process");
const PORT=process.env.LAB_DB_PORT;
const skip=PORT?false:"LAB_DB_PORT fehlt (keine lokale Labor-DB) – NICHT ausgeführt";
const ARGS=["-h","/tmp","-p",PORT,"-U","postgres","-X","-q","-At","-v","ON_ERROR_STOP=1","cwl_local"];
function psql(sql){const r=spawnSync("psql",ARGS,{input:sql,encoding:"utf8"});if(r.status!==0)throw Error("psql: "+r.stderr.slice(0,600));return r.stdout.trim()}
function psqlAsync(sql){return new Promise((res,rej)=>{const p=spawn("psql",ARGS);let o="",e="";p.stdout.on("data",d=>o+=d);p.stderr.on("data",d=>e+=d);p.on("close",c=>c===0?res({out:o.trim(),t:Date.now()}):rej(Error("psql "+c+": "+e.slice(0,500))));p.stdin.end(sql)})}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const R="'00000000-0000-4000-8000-0000000000a1'",TAG="#8PYL";
const OBS=`set local role service_role;select public.cwl_observe_clan_roster_evidence_at(${R}::uuid,'${TAG}','[{"tag":"#8PQL","role":"member","donations":10}]'::jsonb,clock_timestamp(),false);reset role;`;
// Parallelität: Eine Simulationsschleife (Trigger kurz aus, Zeilen verschoben) darf weder echte Clans verändern noch Trigger aktiv aus lassen;
// konkurrierende reguläre Collector-Schreibvorgänge warten, statt ohne Trigger zu schreiben.
test("Isolation: Simulation parallel zum regulären Collector – kein Einfluss auf fremde Clans, Trigger bleiben aktiv",{skip},async()=>{
 psql(`insert into auth.users(id,email) values('00000000-0000-4000-8000-0000000000a2','iso-owner@example.invalid') on conflict do nothing;
  insert into public.cwl_clans(id,name,clash_tag,owner_user_id) values(${R},'Iso Realclan','${TAG}','00000000-0000-4000-8000-0000000000a2') on conflict do nothing;
  begin;${OBS}commit;`);
 const real0=psql(`select md5(t::text)||'|'||t.first_observed_at from public.cwl_clan_member_tenure t where clan_id=${R}`);
 assert.ok(real0.length>10,"Echter Clan hat Beobachtung");
 const simSql=`begin;do $$ declare l uuid; begin select id into strict l from auth.users where email='labci@cwl.example.invalid'; perform set_config('request.jwt.claim.sub',l::text,true); end $$;set local role authenticated;
  create temp table sc as select public.cwl_lab_sim_create_clan('Iso') v;
  select public.cwl_lab_sim_roster((v->>'id')::uuid,now()-interval '3 days','[{"tag":"#2PPPQ0","role":"member","donations":1}]'::jsonb) from sc;
  reset role;select pg_sleep(2.5);select 'simid='||(v->>'id') from sc;commit;`;
 const a=psqlAsync(simSql);await sleep(1200);
 const t0=Date.now();const b=psqlAsync(`begin;${OBS}commit;select 'ok';`);   // regulärer Schreibvorgang auf dieselbe Tabelle, während die Simulation läuft
 const [ra,rb]=await Promise.all([a,b]);
 assert.match(rb.out,/ok/);
 assert.ok(rb.t-t0>=800,`Collector-Schreibvorgang hätte auf die Simulation warten müssen (${rb.t-t0} ms)`);   // Sperre statt Schreiben ohne Trigger
 const simId=ra.out.match(/simid=(\S+)/)[1];
 const trig=psql(`select count(*) from pg_trigger tg join pg_class c on c.oid=tg.tgrelid join pg_namespace n on n.oid=c.relnamespace where not tg.tgisinternal and tg.tgenabled<>'O' and ((n.nspname='public' and c.relname in('cwl_clan_member_tenure','cwl_clan_absence_observations','cwl_clan_donation_observations')) or (n.nspname='private' and c.relname='cwl_grind_battle_roster_points'))`);
 assert.equal(trig,"0","Alle Trigger wieder aktiv");
 const real1=psql(`select t.first_observed_at||'|'||t.observed_visits from public.cwl_clan_member_tenure t where clan_id=${R}`);
 assert.equal(real1.split("|")[0],real0.split("|")[1],"first_observed_at des echten Clans unverändert (nicht verschoben)");
 assert.equal(real1.split("|")[1],"1","Besuche des echten Clans unverändert");
 const sim=psql(`select count(*)||'|'||(min(first_observed_at)<now()-interval '2 days') from public.cwl_clan_member_tenure where clan_id='${simId}'`);
 assert.match(sim,/^1\|true$/);
 // Reset des Simulationsclans lässt den echten Clan unberührt
 psql(`begin;do $$ declare l uuid; begin select id into strict l from auth.users where email='labci@cwl.example.invalid'; perform set_config('request.jwt.claim.sub',l::text,true); end $$;set local role authenticated;select public.cwl_lab_sim_reset('${simId}');commit;`);
 assert.equal(psql(`select count(*) from public.cwl_clan_member_tenure where clan_id='${simId}'`),"0");
 assert.equal(psql(`select count(*) from public.cwl_clan_member_tenure where clan_id=${R}`),"1");
 psql(`delete from public.cwl_clans where id in(${R},'${simId}');delete from auth.users where id='00000000-0000-4000-8000-0000000000a2'`);
});
