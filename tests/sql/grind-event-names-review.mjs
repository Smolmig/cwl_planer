import {PGlite} from '@electric-sql/pglite'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const db = new PGlite(), patch=fs.readFileSync('supabase/experimental/grind-event-names.sql','utf8')
const source=fs.readFileSync('supabase/migrations/20261210151543_grind_exact_event_times.sql','utf8')
const old=source.slice(source.indexOf("CASE WHEN coalesce(r->>'name','')=''"),source.indexOf(' END display_name')+17)
await db.exec(`CREATE SCHEMA private; CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE TABLE cwl_profile_snapshots(clan_id uuid,revision int,created_at timestamptz,profile_json jsonb);
CREATE FUNCTION private.cwl_grind_public_player_ref(uuid,text) RETURNS text LANGUAGE sql AS 'SELECT md5($2)';
CREATE FUNCTION private.cwl_grind_public_payload(p_public uuid,p_clan uuid,p_tag text,p_result jsonb,p_at timestamptz) RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('playerTag',p_result->>'tag','name',display_name) FROM (SELECT ${old} FROM (SELECT p_result r) sub) t $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC;`)
await db.exec(patch);await db.exec(patch)
const id='00000000-0000-0000-0000-000000000001'
for(const [i,name] of ['Old','New','Foreign','Other','Future'].entries()) await db.query('insert into cwl_profile_snapshots values ($1,$2,$3,$4)',[i===2?id.replace(/1$/,'2'):id,i,'2026-01-0'+(i+1),{cwlLive:{clanTag:i===3?'#NO':'#YES'},members:[{playerTag:'#PYL02',name,secret:'private'}]}])
for(const [tag,name,want] of [['#PYL02','#PYL02','New'],['#PYL02','Now','Now'],['#PYL03','','Name nicht erfasst']]){
 const r=await db.query("SELECT private.cwl_grind_public_payload(null,$1,'#YES',$2,'2026-01-04') v",[id,{tag,name}])
 assert.deepEqual(r.rows[0].v,{playerTag:tag,name:want})
}
console.log('PASS')
await db.close()
