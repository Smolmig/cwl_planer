// Disposable PostgreSQL only. No external connection or production input.
import {PGlite} from '@electric-sql/pglite'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const db = new PGlite()
const read = path => fs.readFileSync(path,'utf8')
const patch = read('supabase/experimental/grind-event-names.sql')
const migration = id => read('supabase/migrations/'+fs.readdirSync('supabase/migrations').find(f=>f.startsWith(id)))
const section = (id,start,end) => {
 const sql=migration(id), i=sql.indexOf(start), j=sql.indexOf(end,i)
 assert.ok(i>=0 && j>i)
 return sql.slice(i,j+end.length)
}
const signature = 'private.cwl_grind_public_payload(uuid,uuid,text,jsonb,timestamptz)'
const definition = async()=> (await db.query(`SELECT pg_get_functiondef(oid) body,proacl::text acl,proowner,prosecdef,proconfig
 FROM pg_proc WHERE oid='${signature}'::regprocedure`)).rows[0]
const id='00000000-0000-0000-0000-000000000001'
const tag='#PYL02'
const project=async result=>(await db.query(`SELECT private.cwl_grind_public_payload($1,$1,'#PYL',$2,'2026-01-05') v`,[id,result])).rows[0].v
try {
 await db.exec(`CREATE SCHEMA private; CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE TABLE public.cwl_clans(id uuid primary key);
 CREATE TABLE public.cwl_activity_campaigns(id uuid primary key,clan_id uuid NOT NULL,clan_tag text NOT NULL);
 ${section('20261210133756','CREATE TABLE private.cwl_grind_publications','REVOKE ALL ON private.cwl_grind_publications FROM PUBLIC,anon,authenticated,service_role;')}
 INSERT INTO public.cwl_clans VALUES ('${id}'),('${id.replace(/1$/,'2')}');
 ${section('20261030100706','create table public.cwl_profile_snapshots','enable row level security;')}
 CREATE TABLE public.cwl_clan_member_tenure(clan_id uuid,source_clash_tag text,player_tag text,last_donations_at timestamptz,last_observed_at timestamptz,is_present boolean,observed_visits int);
 CREATE TABLE public.cwl_clan_absence_observations(clan_id uuid,source_clash_tag text,player_tag text,prior_visit_number int,return_observed_at timestamptz,leave_observed_at timestamptz,last_absent_observed_at timestamptz,current_streak_seconds int);
 CREATE TABLE private.cwl_grind_battle_poll_status(clan_id uuid,source_clash_tag text,player_tag text,last_poll_at timestamptz,last_clean_at timestamptz,last_quality text);
 CREATE TABLE private.cwl_grind_games_baseline(clan_id uuid,source_clash_tag text,player_tag text,observed_at timestamptz);
 CREATE TABLE private.cwl_grind_raid_observations(clan_id uuid,source_clash_tag text,members jsonb,observed_at timestamptz);
 CREATE FUNCTION private.cwl_grind_exception_current(uuid,text,timestamptz) RETURNS boolean LANGUAGE sql AS 'SELECT $1 IS NOT NULL';
 ${section('20261210133756','CREATE FUNCTION private.cwl_grind_public_player_ref','$ref$;')}
 ${section('20261210151543','CREATE OR REPLACE FUNCTION private.cwl_grind_public_payload','$function$;')}
 REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC;
 ${section('20261210195603','-- Preserve the private/public separation;','END $patch$;')}
 ${migration('20261210212059')}
 ${migration('20261211063400')}
 DO $$ DECLARE src text; next_src text; BEGIN
 ${section('20261213010000',"SELECT pg_get_functiondef('private.cwl_grind_public_payload","'exception publication anchor missing';END IF; EXECUTE next_src;")}
 END $$;
 ${migration('20261213220000')}`)
 const original=await definition()
 await assert.rejects(db.exec(patch),/Check #480/)
 // Use the actual #480 definition if present. Never invoke it.
 const handover='supabase/migrations/20261213110000_grind_prize_handover.sql'
 if(fs.existsSync(handover)){
  await db.exec(read(handover).split('-- Advertise capability')[0])
 } else
 await db.exec(`CREATE FUNCTION public.cwl_grind_confirm_handover(uuid,uuid,bigint,boolean) RETURNS void LANGUAGE sql AS 'SELECT';`)
 for(const role of ['anon','authenticated','service_role']){
  await db.exec(`GRANT EXECUTE ON FUNCTION ${signature} TO ${role}`)
  await assert.rejects(db.exec(patch),/projection privileges/)
  await db.exec(`REVOKE EXECUTE ON FUNCTION ${signature} FROM ${role}`)
 }
 assert.deepEqual(await definition(),original)
 const input={rows:[{tag,name:tag,status:'qualified',qualification:{baseTickets:5}}],pool:[{tag,tickets:5}],rules:[]}
 const baseline=await project(input)
 const ref=baseline.participants[0].id
 const member=name=>({playerTag:tag,name,secret:'private note'})
 for(const [i,name] of ['Old','New','Foreign','Other','Future'].entries())
  await db.query('insert into cwl_profile_snapshots(clan_id,revision,created_at,profile_json) values ($1,$2,$3,$4)',
   [i===2?id.replace(/1$/,'2'):id,i,'2026-01-0'+(i===4?6:i+1),{cwlLive:{clanTag:i===3?'#QPR':'#PYL'},members:[member(name),{playerTag:'#PYL03',name:'Separate'}]}])
 await db.exec('BEGIN;'+patch+patch)
 const applied=await definition()
 assert.deepEqual({...applied,body:original.body},original)
 assert.equal(applied.prosecdef,false)
 const expected=structuredClone(baseline)
 Object.assign(expected.participants[0],{name:'New',away:null})
 assert.deepEqual(await project(input),expected)
 for(const [name,want] of [['Now','Now'],['Spieler '+ref.slice(-6),'New'],['','New']]){
  assert.equal((await project({...input,rows:[{tag,name}]})).participants[0].name,want)
 }
 assert.equal((await project({rows:[{tag:'#PYL04'}]})).participants[0].name,'Name nicht erfasst')
 await db.exec(`INSERT INTO cwl_clan_member_tenure VALUES ('${id}','#PYL','${tag}',null,'2026-01-05',false,2);`)
 expected.participants[0].awayLong=false
 assert.deepEqual(await project(input),expected)
 await db.exec(`INSERT INTO cwl_clan_absence_observations VALUES ('${id}','#PYL','${tag}',2,null,'2026-01-05','2026-01-05',0);`)
 const absent=structuredClone(expected)
 absent.participants[0].away=true
 assert.deepEqual(await project(input),absent)
 assert.deepEqual(await project({...input,id}),expected)
 for(const change of ["last_observed_at='2026-01-04'","last_observed_at='2026-01-06'","is_present=true,last_observed_at='2026-01-05'","is_present=false,observed_visits=3"]){
  await db.exec('UPDATE cwl_clan_member_tenure SET '+change)
  expected.participants[0].awayLong=change.startsWith("last_observed_at")?null:false
  assert.deepEqual(await project(input),expected)
 }
 await db.exec("UPDATE cwl_clan_absence_observations SET prior_visit_number=3")
 assert.deepEqual(await project(input),absent)
 await db.exec("UPDATE cwl_clan_absence_observations SET current_streak_seconds=259200,leave_observed_at='2026-01-02'")
 assert.equal((await project(input)).participants[0].awayLong,true)
 await db.exec("UPDATE cwl_clan_member_tenure SET is_present=true")
 assert.deepEqual(await project(input),expected)
 await db.query("insert into cwl_profile_snapshots(clan_id,revision,created_at,profile_json) values ($1,8,'2026-01-05',$2)",[id,{cwlLive:{clanTag:'#PYL'},members:[member('A'),member('B')]}])
 assert.equal((await project(input)).participants[0].name,'Name nicht erfasst')

 // The previously published name is a fallback only for this exact active link.
 // An ambiguous newer historical snapshot must not be hidden by that cache.
 await db.query("INSERT INTO public.cwl_activity_campaigns(id,clan_id,clan_tag) VALUES ($1,$1,'#PYL')",[id])
 await db.query("INSERT INTO private.cwl_grind_publications(campaign_id,public_id,published,refreshed_at,payload) VALUES ($1,$1,true,'2026-01-04',$2)",[id,expected])
 assert.equal((await project({...input,id})).participants[0].name,'Name nicht erfasst')
 // Simulate ordinary snapshot rotation in the isolated transaction.
 await db.query('DELETE FROM public.cwl_profile_snapshots WHERE clan_id=$1',[id])
 assert.equal((await project({...input,id})).participants[0].name,'New')
 assert.equal((await project(input)).participants[0].name,'Name nicht erfasst')
 assert.equal((await project({...input,id:id.replace(/1$/,'2')})).participants[0].name,'Name nicht erfasst')
 await db.exec("UPDATE private.cwl_grind_publications SET published=false")
 assert.equal((await project({...input,id})).participants[0].name,'Name nicht erfasst')
 await db.exec("UPDATE private.cwl_grind_publications SET published=true,refreshed_at='2026-01-06'")
 assert.equal((await project({...input,id})).participants[0].name,'Name nicht erfasst')
 await db.exec("UPDATE private.cwl_grind_publications SET refreshed_at='2026-01-04',payload=jsonb_set(payload,'{participants,0,id}','\"wrong-ref\"')")
 assert.equal((await project({...input,id})).participants[0].name,'Name nicht erfasst')
 const alphabet="0289PYLQGRJCUV"
 const rows=Array.from({length:54},(_,i)=>({tag:"#QPR"+alphabet[i%14]+alphabet[Math.floor(i/14)]}))
 await db.query(`INSERT INTO cwl_profile_snapshots(clan_id,revision,created_at,profile_json)
 SELECT $1,100+i,'2026-01-03',$2 FROM generate_series(1,100) i`,[id,{cwlLive:{clanTag:'#PYL'},members:rows.map(({tag},i)=>({playerTag:tag,name:'Test '+i}))}])
 const start=performance.now()
 const many=await project({rows})
 assert.deepEqual(many.participants.map(p=>p.name).sort(),rows.map((_,i)=>'Test '+i).sort())
 console.log('54 missing names, 100 snapshots (ms)',Math.round(performance.now()-start))
 await db.exec('ROLLBACK')
 assert.deepEqual(await definition(),original)
 assert.deepEqual(await project(input),baseline)
 await db.exec(patch)
 await db.exec(original.body)
 assert.deepEqual(await definition(),original)
 console.log('PASS projection, ACL, provenance, rejoin, rollback')
} finally { await db.close() }
