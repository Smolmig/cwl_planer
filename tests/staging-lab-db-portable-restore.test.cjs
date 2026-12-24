"use strict";
// Vollständiges Cloud-Backup gegen das echte Produktschema: sichern, in einen Ersatzclan wiederherstellen, jeden Bereich
// vergleichen; danach gelöschte Vorschläge im Ursprungsclan zurückholen. Mit Planvorschlägen aus älteren Planständen –
// daran scheiterte die Wiederherstellung bis 20261222180000 („stale_revision“).
const {test}=require("node:test");const assert=require("node:assert/strict");
const path=require("node:path"),{pathToFileURL}=require("node:url");
const PORT=process.env.LAB_DB_PORT;
// Läuft nur mit lokaler Labor-DB (run-lab-tests.sh setzt LAB_DB_PORT). Ohne sie: ausdrücklich übersprungen, nie "bestanden".
const skip=PORT?false:"LAB_DB_PORT fehlt (keine lokale Labor-DB) – NICHT ausgeführt";
const OWNER="66666666-6666-4666-8666-666666666666",CLAN="77777777-7777-4777-8777-777777777771",COPY="77777777-7777-4777-8777-777777777772",TAG="#2PY8";

test("DB-E2E: vollständiges Backup mit Planvorschlägen lässt sich wiederherstellen",{skip},async()=>{
 const {createStack}=require("./helpers/local-stack.cjs");
 const core=await import(pathToFileURL(path.resolve(__dirname,"..","cloud-portable-backup-core.mjs")).href);
 const {psql,handle}=createStack({port:PORT});
 const sb={auth:{getUser:async()=>({data:{user:{id:OWNER}},error:null})},rpc:(rpc,args)=>handle({uid:OWNER,rpc,args})};
 const plan={name:"Sicherung",members:[],archivedMembers:[],archives:[],dayGoals:[],config:{slots:15,days:7},locks:Array.from({length:7},()=>({locked:false,lineup:[],snapshots:{}})),cwlLive:{rounds:[],warCount:0}};
 const json=v=>"'"+JSON.stringify(v).replaceAll("'","''")+"'::jsonb";
 await psql(`delete from public.cwl_clans where owner_user_id='${OWNER}';
  set session_replication_role=replica; -- Ausgangsdaten ohne Protokoll-Trigger anlegen
  insert into auth.users(id,email) values('${OWNER}','restore@cwl.example.invalid') on conflict do nothing;
  insert into public.cwl_clans(id,name,clash_tag,owner_user_id) values('${CLAN}','Sicherung','${TAG}','${OWNER}'),('${COPY}','Sicherung (Ersatz)','${TAG}','${OWNER}');
  insert into public.cwl_clan_memberships(clan_id,user_id,role) values('${CLAN}','${OWNER}','owner'),('${COPY}','${OWNER}','owner') on conflict do nothing;
  insert into public.cwl_cloud_profiles(clan_id,profile_json,revision,updated_by) values('${CLAN}',${json(plan)},9,'${OWNER}'),('${COPY}',${json(plan)},1,'${OWNER}');
  insert into public.cwl_profile_snapshots(clan_id,revision,profile_json) values('${CLAN}',4,${json({...plan,name:"Stand 4"})});
  insert into public.cwl_plan_suggestions(clan_id,cycle_id,author_id,base_revision,suggested_profile,status) values
   ('${CLAN}','88888888-8888-4888-8888-888888888888','${OWNER}',4,${json(plan)},'pending'),
   ('${CLAN}','88888888-8888-4888-8888-888888888888','${OWNER}',2,${json(plan)},'accepted');`);

 const file=await core.exportWitnessedOwnerCloudSnapshot({sb,clanIds:[CLAN]});
 assert.equal(file.clans[0].tables.cwl_plan_suggestions.length,2);
 const preview=await core.previewWitnessedPristineClanRestore({sb,file,sourceClanId:CLAN,targetClanId:COPY});
 const done=await core.applyWitnessedPristineClanRestore({sb,file,sourceClanId:CLAN,targetClanId:COPY,
  expectedRevision:preview.expected_revision,expectedTargetFingerprint:preview.target_fingerprint,confirmation:"RESTORE_ORIGINAL_TO_EMPTY_CLAN"});
 assert.equal(done.applied,true);
 const rows=async clan=>JSON.parse(await psql(`select coalesce(json_agg(json_build_array(base_revision,status,base_profile->>'name',jsonb_typeof(base_profile)) order by base_revision),'[]')
  from public.cwl_plan_suggestions where clan_id='${clan}'`));
 assert.deepEqual(await rows(COPY),[[2,"accepted",null,"null"],[4,"pending","Stand 4","object"]],"Sicherungspunkt wird Ausgangsstand, ohne ihn kein stilles Zusammenführen");

 // Normale Einreichungen bleiben unverändert streng.
 await assert.rejects(()=>psql(`insert into public.cwl_plan_suggestions(clan_id,cycle_id,author_id,base_revision,suggested_profile,status)
  values('${CLAN}','88888888-8888-4888-8888-888888888888','${OWNER}',3,${json(plan)},'pending')`),/stale_revision/);

 await psql(`delete from public.cwl_plan_suggestions where clan_id='${CLAN}'`);
 const again=await core.previewWitnessedMissingHistoryRestore({sb,file,targetClanId:CLAN});
 const recovered=await core.applyWitnessedMissingHistoryRestore({sb,file,targetClanId:CLAN,expectedRevision:again.expected_revision,
  expectedTargetFingerprint:again.target_fingerprint,confirmation:"RESTORE_WITNESSED_MISSING_HISTORY"});
 assert.equal(recovered.applied,true);
 assert.equal((await rows(CLAN)).length,2);
});
