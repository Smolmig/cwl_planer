const {test}=require("node:test");const assert=require("node:assert/strict");
const path=require("node:path"),{pathToFileURL}=require("node:url");const {spawnSync}=require("node:child_process");
const PORT=process.env.LAB_DB_PORT;
// Läuft nur mit lokaler Labor-DB (run-lab-tests.sh setzt LAB_DB_PORT). Ohne sie: ausdrücklich übersprungen, nie "bestanden".
const skip=PORT?false:"LAB_DB_PORT fehlt (keine lokale Labor-DB) – NICHT ausgeführt";
const root=path.resolve(__dirname,"..");
const lit=v=>"'"+JSON.stringify(v).replaceAll("'","''")+"'::jsonb";
function psql(sql){const r=spawnSync("psql",["-h","/tmp","-p",PORT,"-U","postgres","-X","-q","-At","-v","ON_ERROR_STOP=1","cwl_local"],{input:sql,encoding:"utf8"});
 if(r.status!==0)throw Error("psql: "+r.stderr.slice(0,800));return r.stdout.trim().split("\n")}
const as=email=>`do $$ declare l uuid; begin select id into strict l from auth.users where email='${email}'; perform set_config('request.jwt.claim.sub',l::text,true); end $$;`;

test("DB-E2E Mitten-in-der-CWL: Simulationsprofil passt zu den archivierten Aufstellungen, Fremde und ungültige Profile werden abgelehnt",{skip},async()=>{
 const sim=await import(pathToFileURL(path.join(root,"scripts/staging/lab/sim/cwl-lab-sim.mjs")).href);
 const tag=psql(`begin;${as("labci@cwl.example.invalid")}set local role authenticated;select public.cwl_lab_sim_create_clan('Probe')->>'tag';rollback;`).pop();
 const s=sim.createSim("cwl-mid",{own:tag}),steps=[];for(let r;(r=s.step());)steps.push(r);
 assert.equal(steps.length,4);assert.ok(steps.every(r=>r.archive&&r.profile&&r.snapshot));
 const cid="(select (v->>'id')::uuid from sc)";
 const attempt=(key,call)=>`do $$ declare m text; begin begin perform ${call}; m:='accepted'; exception when others then m:=sqlerrm; end; insert into out values('${key}',to_jsonb(m)); end $$;`;
 const bad=(mut)=>{const p=JSON.parse(JSON.stringify(steps[3].profile));mut(p);return p};
 const out=psql(["begin;","create temp table res(r text);","create temp table out(k text,v jsonb);","grant all on res,out to authenticated;",as("labci@cwl.example.invalid"),"set local role authenticated;",
  "create temp table sc as select public.cwl_lab_sim_create_clan('Mitte') v;",
  ...steps.map(r=>[`insert into res select public.cwl_lab_sim_record(${cid},${lit(r.snapshot.war)},${lit(r.snapshot.attacks)},${lit(r.snapshot.missed)});`,
   `insert into res select (public.cwl_lab_sim_cwl_archive(${cid},${lit(r.archive.season)}#>>'{}',${r.archive.day},${lit(r.archive.group)},${lit(r.archive.lineup)}))::text;`,
   `insert into out select 'w'||${r.archive.day},public.cwl_lab_sim_profile(${cid},${lit(r.profile)});`].join("\n")),
  "reset role;",
  `insert into out select 'profile',profile_json from public.cwl_cloud_profiles where clan_id=${cid};`,
  `insert into out select 'revision',to_jsonb(revision) from public.cwl_cloud_profiles where clan_id=${cid};`,
  `insert into out select 'archLineups',(select jsonb_object_agg(day,(select jsonb_agg(m->>'tag' order by m->>'tag') from jsonb_array_elements(lineup_json->'members') m)) from public.cwl_own_lineup_archives where clan_id=${cid});`,
  as("labci@cwl.example.invalid"),"set local role authenticated;",
  attempt("badTag",`public.cwl_lab_sim_profile(${cid},${lit(bad(p=>{p.members[0].playerTag="#ZZZZ"}))})`),
  attempt("unknownLineup",`public.cwl_lab_sim_profile(${cid},${lit(bad(p=>{p.locks[0].lineup.push("gibtsnicht")}))})`),
  attempt("fewLocks",`public.cwl_lab_sim_profile(${cid},${lit(bad(p=>{p.locks.pop()}))})`),
  attempt("noMembers",`public.cwl_lab_sim_profile(${cid},${lit(bad(p=>{p.members=[]}))})`),
  "reset role;",
  `insert into out select 'afterBad',to_jsonb(revision) from public.cwl_cloud_profiles where clan_id=${cid};`,
  // Fremdes Konto und Praxisclan
  as("praxis@cwl.example.invalid"),"set local role authenticated;",
  attempt("outsider",`public.cwl_lab_sim_profile(${cid},${lit(steps[3].profile)})`),
  `create temp table pc as select public.cwl_lab_create_practice_clan('Profil gesperrt','#PQ0YL2L') v;`,
  attempt("practice",`public.cwl_lab_sim_profile((select v from pc),${lit(steps[3].profile)})`),
  "reset role;",
  // Zurücksetzen
  as("labci@cwl.example.invalid"),"set local role authenticated;",
  `insert into out select 'reset',public.cwl_lab_sim_profile(${cid},null);`,
  "reset role;",
  `insert into out select 'resetProfile',profile_json from public.cwl_cloud_profiles where clan_id=${cid};`,
  "select 'results='||string_agg(distinct r,'|') from res;",
  "select 'OUT='||jsonb_object_agg(k,v)::text from out;","rollback;"].join("\n"));
 const o=JSON.parse(out.find(l=>l.startsWith("OUT=")).slice(4));
 assert.doesNotMatch(out.find(l=>l.startsWith("results=")),/conflicting|out_of_scope|incomplete|error/i,"Speicherfunktionen lehnten ab");
 // Profil nach Tag 4: 20 Mitglieder, Tag 1–3 gesperrt, Tag 4–7 offen; Name des Clans aus der DB, nicht aus dem Fixture
 const p=o.profile;assert.equal(p.members.length,20);assert.equal(p.config.slots,15);assert.equal(p.locks.length,7);
 assert.deepEqual(p.locks.map(l=>l.locked),[true,true,true,false,false,false,false]);
 assert.equal(p.name,"SIM Mitte");
 // Unabhängige Gegenprobe: gesperrte Aufstellungen = Spieler der in der DB archivierten Tagesaufstellungen
 const byId=Object.fromEntries(p.members.map(m=>[m.id,m.playerTag]));
 for(const d of[1,2,3]){const tags=p.locks[d-1].lineup.map(i=>byId[i]).sort();assert.deepEqual(tags,o.archLineups[d],"Tag "+d);
  assert.equal(p.locks[d-1].source,"coc-api");assert.match(p.locks[d-1].warTag,/^#8PP/)}
 assert.equal(o.archLineups[4].length,15,"Tag 4 ist archiviert (läuft), im Profil aber noch nicht gesperrt");
 assert.deepEqual(p.members.slice(15).map(m=>m.name),["Reserve 16","Reserve 17","Reserve 18","Reserve 19","Reserve 20"]);
 assert.ok(p.locks.slice(0,3).every(l=>!l.lineup.some(i=>p.members.slice(15).some(m=>m.id===i))),"Reserve spielte bisher nie");
 assert.ok(o.revision>=4,"jeder Schreibvorgang erhöht die Revision");assert.equal(o.afterBad,o.revision,"abgelehnte Profile ändern nichts");
 assert.match(o.badTag,/Ungültiges Simulationsprofil/);assert.match(o.unknownLineup,/unbekanntes Mitglied/);assert.match(o.fewLocks,/Ungültiges Simulationsprofil/);assert.match(o.noMembers,/Ungültiges Simulationsprofil/);
 assert.doesNotMatch(o.outsider,/^accepted$/);assert.doesNotMatch(o.practice,/^accepted$/);
 assert.equal(o.resetProfile.members.length,0);assert.equal(o.resetProfile.locks.every(l=>!l.locked),true);
});
