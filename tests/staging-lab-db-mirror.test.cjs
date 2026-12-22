const {test}=require("node:test");const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");const {spawnSync}=require("node:child_process");
const PORT=process.env.LAB_DB_PORT;
// Läuft nur mit lokaler Labor-DB (run-lab-tests.sh setzt LAB_DB_PORT). Ohne sie: ausdrücklich übersprungen, nie "bestanden".
const skip=PORT?false:"LAB_DB_PORT fehlt (keine lokale Labor-DB) – NICHT ausgeführt";
const root=path.resolve(__dirname,"..");
const tables=require("../scripts/staging/mirror/tables.cjs");
function psql(sql){const r=spawnSync("psql",["-h","/tmp","-p",PORT,"-U","postgres","-X","-q","-At","-v","ON_ERROR_STOP=1","cwl_local"],{input:sql,encoding:"utf8",maxBuffer:64e6});
 if(r.status!==0)throw Error("psql: "+r.stderr.slice(0,1500));return r.stdout.trim().split("\n")}
const as=email=>`reset role; do $$ declare l uuid; begin select id into strict l from auth.users where email='${email}'; perform set_config('request.jwt.claim.sub',l::text,true); end $$; set local role authenticated;`;
const ADMIN="praxis@cwl.example.invalid",CI="labci@cwl.example.invalid",OWNER="owner@cwl.example.invalid",TAG="#2PQ0LYR",SRC="11111111-2222-4333-8444-555555555555",CAMP="22222222-2222-4333-8444-555555555555";
// Synthetischer „Live“-Bestand: erfundene Spieler, je Bereich mindestens eine Zeile. Trigger aus (session_replication_role), wie ein fertiger Bestand.
const SEED=`set local session_replication_role=replica;
do $$ declare o uuid; begin select id into strict o from auth.users where email='${OWNER}';
insert into public.cwl_clans(id,name,clash_tag,owner_user_id) values('${SRC}','Spiegelquelle','${TAG}',o);
insert into public.cwl_clan_memberships(clan_id,user_id,role) values('${SRC}',o,'owner');
insert into public.cwl_clans(id,name,clash_tag,owner_user_id) select '33333333-2222-4333-8444-555555555555','Fremdclan','${TAG}',id from auth.users where email='${CI}';
insert into public.cwl_cloud_profiles(clan_id,updated_by,revision,profile_json) select '33333333-2222-4333-8444-555555555555',id,1,'{"name":"Fremdclan","members":[{"tag":"#PY2","note":"FREMDE-NOTIZ"}],"config":{},"locks":[]}' from auth.users where email='${CI}';
insert into public.cwl_cloud_profiles(clan_id,updated_by,revision,profile_json) values('${SRC}',o,7,'{"id":"${SRC}","name":"Spiegelquelle","members":[{"tag":"#PY2","name":"Erfunden Eins","note":"mail quelle@example.com\\nzeile@example.com"}],"config":{"slots":15,"days":7},"locks":[]}');
insert into public.cwl_change_events(clan_id,actor_id,revision,event_type,details) values('${SRC}',o,7,'profile_updated','{"by":"quelle@example.com"}'),('${SRC}',o,6,'profile_updated','{}');
insert into public.cwl_stat_wars(clan_id,war_key,war_type,started_at,team_size,source,source_clash_tag) values('${SRC}','cwl:2026-12:1','cwl','2026-12-02T10:00Z',15,'api','${TAG}'),('${SRC}','import:cw1','normal','2026-11-20T10:00Z',10,'import','${TAG}');
insert into public.cwl_stat_attacks(clan_id,war_key,attacker_tag,attacker_name,attack_order,stars,destruction) values('${SRC}','cwl:2026-12:1','#PY2','Erfunden Eins',1,3,100),('${SRC}','import:cw1','#PY8','Erfunden Zwei',1,2,71);
insert into public.cwl_stat_missed(clan_id,war_key,player_tag,missed_count) values('${SRC}','cwl:2026-12:1','#PY8',1);
insert into public.cwl_clan_member_tenure(clan_id,source_clash_tag,player_tag,first_observed_at,last_present_at,last_observed_at,state_changed_at,is_present) values('${SRC}','${TAG}','#PY2','2026-01-01','2026-12-20','2026-12-20','2026-01-01',true);
insert into public.cwl_group_archives(clan_id,season,clan_tag,group_json) values('${SRC}','2026-12','${TAG}','{"season":"2026-12","clanTag":"${TAG}","clans":[{"tag":"${TAG}"},{"tag":"#2PQ0LYG"}],"rounds":[]}');
insert into public.cwl_own_lineup_archives(clan_id,season,day,war_tag,state,team_size,lineup_json) values('${SRC}','2026-12',1,'#PY0','warEnded',1,'{"members":[{"tag":"#PY2"}]}');
insert into public.cwl_plan_review_state(clan_id,cycle_id,locked_by) values('${SRC}',gen_random_uuid(),o);
insert into public.cwl_plan_suggestions(clan_id,cycle_id,author_id,base_revision,suggested_profile,base_profile) values('${SRC}',gen_random_uuid(),o,5,'{"name":"Vorschlag"}','{"name":"Alter Ausgangsstand"}'),('${SRC}',gen_random_uuid(),o,3,'{"name":"Alt"}',null);
insert into private.cwl_ranked_tournament_facts(clan_id,source_clash_tag,player_tag,season_id,group_tag,visit_number,observed_at,first_observed_at,summary) values('${SRC}','${TAG}','#PY2','28','',1,'2026-12-10','2026-12-10','{}');
insert into public.cwl_activity_campaigns(id,clan_id,clan_tag,title,start_date,end_date,rules,official,replacement_draws) values('${CAMP}','${SRC}','${TAG}','Winter-Grind','2026-12-01','2026-12-28','[]','{"winnerTag":"#PY2"}','[{"winnerTag":"#PY8"}]');
insert into public.cwl_goldpass_raffles(clan_id,season,clan_tag,rules,eligibility,organizer_confirmed,official,updated_by) values('${SRC}','2026-11','${TAG}','{}','{}',true,'{"winnerTag":"#PY2"}',o);
insert into private.cwl_grind_player_exceptions(campaign_id,player_tag,extra_clan_tag,authorized_from) values('${CAMP}','#PY2','#2PQ0LYG','2026-12-01');
insert into private.cwl_grind_publications(campaign_id,published,refreshed_at,payload) values('${CAMP}',true,'2026-12-20','{"rows":[]}');
insert into private.cwl_grind_battle_poll_observations(clan_id,source_clash_tag,player_tag,observed_at,quality,normalized_count,accepted_count) values('${SRC}','${TAG}','#PY2','2026-12-19','clean',0,0);
insert into private.cwl_grind_donation_samples(clan_id,source_clash_tag,player_tag,read_started,recorded_at,visit_number,counter) values('${SRC}','${TAG}','#PY2','2026-12-19','2026-12-19',1,500);
insert into private.cwl_grind_games_baseline(clan_id,source_clash_tag,player_tag,observed_at,counter_value,visit_number) values('${SRC}','${TAG}','#PY2','2026-12-01',1000,1);
end $$;
set local session_replication_role=origin;`;
const EXPORT=fs.readFileSync(path.join(root,"scripts/staging/mirror/live-export.sql"),"utf8").replace("'#DEIN_CLANTAG'",`'${TAG}'`).replace("'DEINE_LOGIN_EMAIL'",`'${OWNER}'`);
// Vergleichsform einer Registertabelle für einen Clan: ohne clan_id, Personenbezüge und von TEST vergebene Spalten.
const shape=(t,clanExpr)=>{const skip=["clan_id",...t.drop,...t.actors,...(t.name.endsWith("publications")?["published"]:[])];
 return `select coalesce(md5(string_agg(x,'' order by x)),'leer')||':'||count(*) from (select regexp_replace(y,'(\\\\[bfnrt])?[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+[.][A-Za-z]{2,}','\\1entfernt','g') x from (select regexp_replace((to_jsonb(t) - array[${skip.map(s=>`'${s}'`).join(",")}]::text[])::text,'[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}','ID','g') y from ${t.name} t where ${t.where.replace(/\$CLAN/g,clanExpr)}) r) s`};
const NEW="(select (v->'clans'->0->>'clanId')::uuid from applied)";

test("LIVE-Spiegel: Export ist eine reine Leseabfrage, aktuell und ohne Personenbezüge",async()=>{
 const build=require("../scripts/staging/mirror/build.cjs");
 assert.equal(fs.readFileSync(path.join(root,"scripts/staging/mirror/live-export.sql"),"utf8"),build.exportSql(),"live-export.sql veraltet");
 const body=build.exportSql().replace(/^--.*$/gm,"");
 assert.doesNotMatch(body,/\b(insert|update|delete|alter|drop|create|grant|truncate|call|do|set)\b/i,"nur SELECT");
 assert.doesNotMatch(body,/auth\.(?!users u on)|u\.(?!id\b|email\b)\w|cwl_clan_memberships|cwl_clan_invites|cwl_access_blocks|cwl_clan_presence|problem_reports|secret|witness|checkpoint/i);
 assert.equal(body.trim().split(";").filter(s=>s.trim()).length,1,"genau eine Anweisung");
});

test("DB-E2E LIVE-Spiegel: Export → Vorschau → Laden → unverändert, geändert, ersetzen, entfernen; Quelle bleibt unberührt",{skip},()=>{
 const out=psql(["begin;",SEED,
  "create temp table ex as "+EXPORT,
  "create temp table ex_all as "+EXPORT.replace(`('${TAG}', '${OWNER}')`,`('*', '${OWNER}')`),
  "select 'ALL='||(select string_agg(c->>'tag',',') from jsonb_array_elements(mirror::jsonb->'clans') c) from ex_all;",
  "create temp table applied(v jsonb);create temp table out(k text,v text);grant select on ex to authenticated;grant all on applied,out to authenticated;",
  "create temp table before as "+tables.map(t=>`select '${t.name}' n,(${shape(t,`'${SRC}'::uuid`)}) h`).join(" union all ")+";grant select on before to authenticated;",
  "select 'PAYLOAD='||mirror from ex;",
  as(ADMIN),
  "insert into out select 'preview',public.cwl_lab_mirror_preview((select mirror::jsonb from ex))::text;",
  "insert into applied select public.cwl_lab_mirror_apply((select mirror::jsonb from ex),'SPIEGELN');",
  "insert into out select 'status1',public.cwl_lab_mirror_status()::text;",
  "insert into out select 'role',(select role from public.cwl_clan_memberships where clan_id="+NEW+" and user_id=auth.uid());",
  "insert into out select 'clans',(select string_agg(e->>'kind'||':'||(e->>'name'),',') from jsonb_array_elements(public.cwl_lab_list_clans()) e where e->>'kind'='mirror');",
  // Gespiegelte Ziehungen sind da, neue bleiben gesperrt (auch für die Datenbankrolle selbst)
  "reset role;",
  `do $$ declare m text; begin begin update public.cwl_activity_campaigns set official='{"winnerTag":"#X"}' where clan_id=(select (v->'clans'->0->>'clanId')::uuid from applied); m:='accepted'; exception when others then m:=sqlerrm; end; insert into out values('newDraw',m); end $$;`,
  "reset role;",
  ...tables.map(t=>`insert into out select 'cmp:${t.name}',(select h from before where n='${t.name}')||'|'||(${shape(t,NEW)});`),
  "insert into out select 'proposals',(select string_agg(coalesce(base_profile->>'name',jsonb_typeof(base_profile)),',' order by base_revision desc) from public.cwl_plan_suggestions where clan_id="+NEW+");",
  "insert into out select 'published',published::text from private.cwl_grind_publications where campaign_id in (select id from public.cwl_activity_campaigns where clan_id="+NEW+");",
  "insert into out select 'linked',(select count(*) from public.cwl_activity_campaigns c join private.cwl_grind_player_exceptions e on e.campaign_id=c.id join private.cwl_grind_publications p on p.campaign_id=c.id where c.clan_id="+NEW+" and c.id<>'"+CAMP+"')::text||':'||(select count(*) from public.cwl_activity_campaigns where id='"+CAMP+"')::text;",
  "insert into out select 'actors',(select count(*) from public.cwl_change_events e join auth.users u on u.id=e.actor_id where e.clan_id="+NEW+" and u.email='"+ADMIN+"')::text;",
  "insert into out select 'profile',(select profile_json->>'id'||' '||revision from public.cwl_cloud_profiles where clan_id="+NEW+")||' '||"+NEW+";",
  // Änderung in TEST erkennen, ohne ausdrückliches Verwerfen nichts überschreiben
  "update public.cwl_cloud_profiles set profile_json=jsonb_set(profile_json,'{name}','\"In TEST geändert\"') where clan_id="+NEW+";",
  as(ADMIN),
  "insert into out select 'status2',public.cwl_lab_mirror_status()::text;",
  `do $$ declare m text; begin begin perform public.cwl_lab_mirror_apply((select mirror::jsonb from ex),'SPIEGELN'); m:='accepted'; exception when others then m:=sqlerrm; end; insert into out values('refresh',m); end $$;`,
  "create temp table old as select "+NEW+" id;",
  "update applied set v=public.cwl_lab_mirror_apply((select mirror::jsonb from ex),'SPIEGELN',true);",
  "reset role;",
  "insert into out select 'oldGone',(select count(*) from public.cwl_clans where id=(select id from old))::text||':'||(select count(*) from public.cwl_stat_wars where clan_id=(select id from old));",
  // Fremde und ungültige Dateien
  as(OWNER),
  `do $$ declare m text; begin begin perform public.cwl_lab_mirror_apply('{}','SPIEGELN'); m:='accepted'; exception when others then m:=sqlerrm; end; insert into out values('outsider',m); end $$;`,
  as(CI),
  `do $$ declare m text; begin begin perform public.cwl_lab_mirror_status(); m:='accepted'; exception when others then m:=sqlerrm; end; insert into out values('ciScope',m); end $$;`,
  as(ADMIN),
  ...["email:jsonb_set(mirror::jsonb,'{clans,0,name}','\"a@b.de\"')","unknown:jsonb_set(mirror::jsonb,'{clans,0,tables,public.cwl_clan_memberships}','[{\"x\":1}]')","column:jsonb_set(mirror::jsonb,'{clans,0,tables,public.cwl_stat_missed,0,neu}','1')","format:'{\"format\":\"x\"}'::jsonb"]
   .map(x=>{const [k,...e]=x.split(":");return `do $$ declare m text; begin begin perform public.cwl_lab_mirror_apply((select ${e.join(":")} from ex),'SPIEGELN',true); m:='accepted'; exception when others then m:=sqlerrm; end; insert into out values('bad-${k}',m); end $$;`}),
  `do $$ declare c jsonb; begin c:=public.cwl_lab_mirror_status()->0; perform public.cwl_lab_mirror_delete((c->>'clanId')::uuid,c->>'name'); end $$;`,
  "insert into out select 'status3',public.cwl_lab_mirror_status()::text;",
  "reset role;",
  "insert into out select 'left',(select count(*) from public.cwl_clans where id="+NEW+")::text;",
  "insert into out select 'source',(select string_agg(b.n,',') from before b join ("+tables.map(t=>`select '${t.name}' n,(${shape(t,`'${SRC}'::uuid`)}) h`).join(" union all ")+") a on a.n=b.n where a.h<>b.h);",
  "select 'OUT='||jsonb_object_agg(k,v)::text from out;","rollback;"].join("\n"));
 assert.equal(out.find(l=>l.startsWith("ALL=")),"ALL="+TAG,"ohne Clan-Tag nur die Clans des eigenen Kontos");
 const payload=out.find(l=>l.startsWith("PAYLOAD=")).slice(8),o=JSON.parse(out.find(l=>l.startsWith("OUT=")).slice(4));
 assert.doesNotMatch(payload,/quelle@example\.com|owner@cwl|yjldnvfwposfwmzmcsow/,"keine E-Mail im Export");
 assert.match(payload,/mail entfernt\\nentfernt/,"Adressen im Freitext geschwärzt, auch direkt nach Zeilenumbruch");
 assert.doesNotMatch(payload,/FREMDE-NOTIZ|Fremdclan/,"gleicher Tag bei fremdem Konto wird nicht exportiert");
 assert.equal(JSON.parse(payload).clans.length,1);
 const owner=psql(`select id from auth.users where email='${OWNER}';`)[0];assert.ok(!payload.includes(owner),"keine Konto-ID im Export");
 const preview=JSON.parse(o.preview).clans[0];
 assert.deepEqual(preview.unknown,[]);assert.equal(preview.existing,null);assert.equal(preview.tables["public.cwl_stat_attacks"],2);
 // Jede Tabelle: Inhalt gleich (bis auf clan_id, Personenbezüge, TEST-Spalten). Nicht befüllte Tabellen sind 'leer'.
 const filled=[];for(const t of tables){const [a,b]=o["cmp:"+t.name].split("|");assert.equal(b,a,t.name);if(!a.startsWith("leer"))filled.push(t.name)}
 assert.ok(filled.length>=17,"befüllte Bereiche: "+filled.length);
 const [profileId,revision,newId]=o.profile.split(" ");assert.equal(profileId,newId,"Clan-ID im Profil umgeschrieben");assert.ok(Number(revision)>=1);
 assert.equal(o.proposals,"Alter Ausgangsstand,null","Planvorschläge behalten ihren Ausgangsstand, ein fehlender wird nicht erfunden");
 assert.equal(o.linked,"1:1","Kampagne mit Ausnahmen und Veröffentlichung im Spiegel verbunden, neue Kennung");
 assert.equal(JSON.parse(o.status1)[0].changed,false);assert.equal(JSON.parse(o.status1)[0].name,"Spiegelquelle (Spiegel)");
 assert.equal(o.role,"owner");assert.equal(o.clans,"mirror:Spiegelquelle (Spiegel)");
 assert.match(o.newDraw,/gesperrt/);assert.equal(o.published,"false","öffentliche Grind-Seite bleibt aus");assert.equal(o.actors,"2");
 assert.equal(JSON.parse(o.status2)[0].changed,true);assert.match(o.refresh,/Änderungen verwerfen/);assert.equal(o.oldGone,"0:0");
 assert.match(o.outsider,/keine Berechtigung/);assert.match(o.ciScope,/keine Berechtigung/,"CI-Konto ohne Praxisrechte");
 assert.match(o["bad-email"],/E-Mail/);assert.match(o["bad-unknown"],/noch nicht kennt/);assert.match(o["bad-column"],/noch nicht kennt/);assert.match(o["bad-format"],/Keine gültige/);
 assert.equal(o.status3,"[]");assert.equal(o.left,"0");assert.equal(o.source,null,"Quelldaten unverändert");
});
