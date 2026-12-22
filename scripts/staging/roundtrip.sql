-- Fixed synthetic Aurora payload produced by verify-files.cjs at 227fb78.
-- Transaction includes signed recovery into a disposable third clan.
begin;
do $$ begin
 if to_regprocedure('cwl_staging_pstthfgrkoklqstyftnx.rotate_logins()') is null or exists(select from private.cwl_clashperk_evidence)
 then raise exception 'Expected clean staging';end if;
end $$;
set local statement_timeout='8s';
select set_config('request.jwt.claim.sub',(select id::text from auth.users where email='owner@cwl.example.invalid'),true);
set local role authenticated;
do $$ declare p jsonb:=$data$
{
"clanTag": "#000002",
"wars": [
{"war_key": "cp:1", "war_type": "cwl", "started_at": "2024-06-01T00:00:00.000Z", "team_size": 1, "opponent_tag": "#GGP", "opponent_name": "Other"},
{"war_key": "cp:2", "war_type": "cwl", "started_at": "2024-06-02T00:00:00.000Z", "team_size": 1, "opponent_tag": "#GGY", "opponent_name": "Other"},
{"war_key": "cp:3", "war_type": "cwl", "started_at": "2024-06-03T00:00:00.000Z", "team_size": 1, "opponent_tag": "#GGL", "opponent_name": "Other"},
{"war_key": "cp:4", "war_type": "cwl", "started_at": "2024-06-04T00:00:00.000Z", "team_size": 1, "opponent_tag": "#GGQ", "opponent_name": "Other"},
{"war_key": "cp:5", "war_type": "cwl", "started_at": "2024-06-05T00:00:00.000Z", "team_size": 1, "opponent_tag": "#GGG", "opponent_name": "Other"},
{"war_key": "cp:6", "war_type": "cwl", "started_at": "2024-06-06T00:00:00.000Z", "team_size": 1, "opponent_tag": "#GGR", "opponent_name": "Other"},
{"war_key": "cp:7", "war_type": "cwl", "started_at": "2024-06-07T00:00:00.000Z", "team_size": 1, "opponent_tag": "#GGJ", "opponent_name": "Other"},
{"war_key": "cp:31", "war_type": "normal", "started_at": "2024-07-01T00:00:00.000Z", "team_size": 2, "opponent_tag": "#QQQ", "opponent_name": "Other"}
],
"attacks": [
{"war_key": "cp:31", "attacker_tag": "#00000200", "attack_order": 1, "attacker_name": "A", "attacker_th": 15, "defender_tag": "#LYQ", "defender_name": "B", "defender_th": 15, "stars": 3, "destruction": 100},
{"war_key": "cp:1", "attacker_tag": "#00000200", "attack_order": 1, "attacker_name": "A", "attacker_th": 15, "defender_tag": "#LYQ", "defender_name": "B", "defender_th": 15, "stars": 3, "destruction": 100},
{"war_key": "cp:2", "attacker_tag": "#00000200", "attack_order": 1, "attacker_name": "A", "attacker_th": 15, "defender_tag": "#LYQ", "defender_name": "B", "defender_th": 15, "stars": 3, "destruction": 100},
{"war_key": "cp:3", "attacker_tag": "#00000200", "attack_order": 1, "attacker_name": "A", "attacker_th": 15, "defender_tag": "#LYQ", "defender_name": "B", "defender_th": 15, "stars": 3, "destruction": 100},
{"war_key": "cp:4", "attacker_tag": "#00000200", "attack_order": 1, "attacker_name": "A", "attacker_th": 15, "defender_tag": "#LYQ", "defender_name": "B", "defender_th": 15, "stars": 3, "destruction": 100},
{"war_key": "cp:5", "attacker_tag": "#00000200", "attack_order": 1, "attacker_name": "A", "attacker_th": 15, "defender_tag": "#LYQ", "defender_name": "B", "defender_th": 15, "stars": 3, "destruction": 100},
{"war_key": "cp:6", "attacker_tag": "#00000200", "attack_order": 1, "attacker_name": "A", "attacker_th": 15, "defender_tag": "#LYQ", "defender_name": "B", "defender_th": 15, "stars": 3, "destruction": 100},
{"war_key": "cp:7", "attacker_tag": "#00000200", "attack_order": 1, "attacker_name": "A", "attacker_th": 15, "defender_tag": "#LYQ", "defender_name": "B", "defender_th": 15, "stars": 3, "destruction": 100}
],
"missed": [
{"war_key": "cp:31", "player_tag": "#00000200", "player_name": "A", "missed_count": 1},
{"war_key": "cp:31", "player_tag": "#00000220", "player_name": "B", "missed_count": 2}
],
"facts": [
{"kind": "hit", "scope": "cp:31", "subject": "1", "data": {"home": true, "attacker": "#00000200", "defender": "#LYQ", "th": 15, "targetTh": 15, "position": 1, "target": 1, "gained": 3, "stars": 3, "destruction": 100, "league": "Master I", "enemyLeague": "Master I"}},
{"kind": "hit", "scope": "cp:1", "subject": "1", "data": {"home": true, "attacker": "#00000200", "defender": "#LYQ", "th": 15, "targetTh": 15, "position": 1, "target": 1, "gained": 3, "stars": 3, "destruction": 100, "league": "Master I", "enemyLeague": "Master I"}},
{"kind": "hit", "scope": "cp:1", "subject": "2", "data": {"home": false, "attacker": "#LYQ", "defender": "#00000200", "th": 15, "targetTh": 15, "position": 1, "target": 1, "gained": 2, "stars": 2, "destruction": 80, "league": "Master I", "enemyLeague": "Master I"}},
{"kind": "hit", "scope": "cp:2", "subject": "1", "data": {"home": true, "attacker": "#00000200", "defender": "#LYQ", "th": 15, "targetTh": 15, "position": 1, "target": 1, "gained": 3, "stars": 3, "destruction": 100, "league": "Master I", "enemyLeague": "Master I"}},
{"kind": "hit", "scope": "cp:2", "subject": "2", "data": {"home": false, "attacker": "#LYQ", "defender": "#00000200", "th": 15, "targetTh": 15, "position": 1, "target": 1, "gained": 2, "stars": 2, "destruction": 80, "league": "Master I", "enemyLeague": "Master I"}},
{"kind": "hit", "scope": "cp:3", "subject": "1", "data": {"home": true, "attacker": "#00000200", "defender": "#LYQ", "th": 15, "targetTh": 15, "position": 1, "target": 1, "gained": 3, "stars": 3, "destruction": 100, "league": "Master I", "enemyLeague": "Master I"}},
{"kind": "hit", "scope": "cp:3", "subject": "2", "data": {"home": false, "attacker": "#LYQ", "defender": "#00000200", "th": 15, "targetTh": 15, "position": 1, "target": 1, "gained": 2, "stars": 2, "destruction": 80, "league": "Master I", "enemyLeague": "Master I"}},
{"kind": "hit", "scope": "cp:4", "subject": "1", "data": {"home": true, "attacker": "#00000200", "defender": "#LYQ", "th": 15, "targetTh": 15, "position": 1, "target": 1, "gained": 3, "stars": 3, "destruction": 100, "league": "Master I", "enemyLeague": "Master I"}},
{"kind": "hit", "scope": "cp:4", "subject": "2", "data": {"home": false, "attacker": "#LYQ", "defender": "#00000200", "th": 15, "targetTh": 15, "position": 1, "target": 1, "gained": 2, "stars": 2, "destruction": 80, "league": "Master I", "enemyLeague": "Master I"}},
{"kind": "hit", "scope": "cp:5", "subject": "1", "data": {"home": true, "attacker": "#00000200", "defender": "#LYQ", "th": 15, "targetTh": 15, "position": 1, "target": 1, "gained": 3, "stars": 3, "destruction": 100, "league": "Master I", "enemyLeague": "Master I"}},
{"kind": "hit", "scope": "cp:5", "subject": "2", "data": {"home": false, "attacker": "#LYQ", "defender": "#00000200", "th": 15, "targetTh": 15, "position": 1, "target": 1, "gained": 2, "stars": 2, "destruction": 80, "league": "Master I", "enemyLeague": "Master I"}},
{"kind": "hit", "scope": "cp:6", "subject": "1", "data": {"home": true, "attacker": "#00000200", "defender": "#LYQ", "th": 15, "targetTh": 15, "position": 1, "target": 1, "gained": 3, "stars": 3, "destruction": 100, "league": "Master I", "enemyLeague": "Master I"}},
{"kind": "hit", "scope": "cp:6", "subject": "2", "data": {"home": false, "attacker": "#LYQ", "defender": "#00000200", "th": 15, "targetTh": 15, "position": 1, "target": 1, "gained": 2, "stars": 2, "destruction": 80, "league": "Master I", "enemyLeague": "Master I"}},
{"kind": "hit", "scope": "cp:7", "subject": "1", "data": {"home": true, "attacker": "#00000200", "defender": "#LYQ", "th": 15, "targetTh": 15, "position": 1, "target": 1, "gained": 3, "stars": 3, "destruction": 100, "league": "Master I", "enemyLeague": "Master I"}},
{"kind": "hit", "scope": "cp:7", "subject": "2", "data": {"home": false, "attacker": "#LYQ", "defender": "#00000200", "th": 15, "targetTh": 15, "position": 1, "target": 1, "gained": 2, "stars": 2, "destruction": 80, "league": "Master I", "enemyLeague": "Master I"}},
{"kind": "capital", "scope": "2024-01-05", "subject": "#000002", "data": {"loot": 1200, "attacks": 6, "raids": 2, "offense": 100, "defense": 50, "change": -2, "tier": "Gold"}},
{"kind": "war", "scope": "2024-01-01/2024-02-01/alle", "subject": "#00000200", "data": {"th": 14, "wars": 1, "attacks": 1, "stars": 3, "trueStars": 3, "damage": 100, "three": 1, "two": 0, "one": 0, "zero": 0, "missed": 0, "defenses": 1, "defStars": 3, "defDamage": 100, "avgPosition": 1, "avgDistance": -1, "avgThDistance": 0}},
{"kind": "round", "scope": "cp:1", "subject": "#000002", "data": {"anchor": "cp:1", "round": 1, "attacks": 1, "stars": 3, "destruction": 100, "enemyAttacks": 1, "enemyStars": 2, "enemyDestruction": 80}},
{"kind": "defense", "scope": "cp:1", "subject": "#00000200", "data": {"trueStars": 3, "defStars": 2, "defDamage": 80}},
{"kind": "round", "scope": "cp:2", "subject": "#000002", "data": {"anchor": "cp:1", "round": 2, "attacks": 1, "stars": 3, "destruction": 100, "enemyAttacks": 1, "enemyStars": 2, "enemyDestruction": 80}},
{"kind": "defense", "scope": "cp:2", "subject": "#00000200", "data": {"trueStars": 3, "defStars": 2, "defDamage": 80}},
{"kind": "round", "scope": "cp:3", "subject": "#000002", "data": {"anchor": "cp:1", "round": 3, "attacks": 1, "stars": 3, "destruction": 100, "enemyAttacks": 1, "enemyStars": 2, "enemyDestruction": 80}},
{"kind": "defense", "scope": "cp:3", "subject": "#00000200", "data": {"trueStars": 3, "defStars": 2, "defDamage": 80}},
{"kind": "round", "scope": "cp:4", "subject": "#000002", "data": {"anchor": "cp:1", "round": 4, "attacks": 1, "stars": 3, "destruction": 100, "enemyAttacks": 1, "enemyStars": 2, "enemyDestruction": 80}},
{"kind": "defense", "scope": "cp:4", "subject": "#00000200", "data": {"trueStars": 3, "defStars": 2, "defDamage": 80}},
{"kind": "round", "scope": "cp:5", "subject": "#000002", "data": {"anchor": "cp:1", "round": 5, "attacks": 1, "stars": 3, "destruction": 100, "enemyAttacks": 1, "enemyStars": 2, "enemyDestruction": 80}},
{"kind": "defense", "scope": "cp:5", "subject": "#00000200", "data": {"trueStars": 3, "defStars": 2, "defDamage": 80}},
{"kind": "round", "scope": "cp:6", "subject": "#000002", "data": {"anchor": "cp:1", "round": 6, "attacks": 1, "stars": 3, "destruction": 100, "enemyAttacks": 1, "enemyStars": 2, "enemyDestruction": 80}},
{"kind": "defense", "scope": "cp:6", "subject": "#00000200", "data": {"trueStars": 3, "defStars": 2, "defDamage": 80}},
{"kind": "round", "scope": "cp:7", "subject": "#000002", "data": {"anchor": "cp:1", "round": 7, "attacks": 1, "stars": 3, "destruction": 100, "enemyAttacks": 1, "enemyStars": 2, "enemyDestruction": 80}},
{"kind": "defense", "scope": "cp:7", "subject": "#00000200", "data": {"trueStars": 3, "defStars": 2, "defDamage": 80}},
{"kind": "ranking", "scope": "cp:1", "subject": "#000002", "data": {"rank": 1, "attacks": 7, "bonusInclusiveStars": 91, "damage": 700}},
{"kind": "ranking", "scope": "cp:1", "subject": "#GGP", "data": {"rank": 2, "attacks": 7, "bonusInclusiveStars": 14, "damage": 700}},
{"kind": "ranking", "scope": "cp:1", "subject": "#GGY", "data": {"rank": 3, "attacks": 7, "bonusInclusiveStars": 14, "damage": 700}},
{"kind": "ranking", "scope": "cp:1", "subject": "#GGL", "data": {"rank": 4, "attacks": 7, "bonusInclusiveStars": 14, "damage": 700}},
{"kind": "ranking", "scope": "cp:1", "subject": "#GGQ", "data": {"rank": 5, "attacks": 7, "bonusInclusiveStars": 14, "damage": 700}},
{"kind": "ranking", "scope": "cp:1", "subject": "#GGG", "data": {"rank": 6, "attacks": 7, "bonusInclusiveStars": 14, "damage": 700}},
{"kind": "ranking", "scope": "cp:1", "subject": "#GGR", "data": {"rank": 7, "attacks": 7, "bonusInclusiveStars": 14, "damage": 700}},
{"kind": "ranking", "scope": "cp:1", "subject": "#GGJ", "data": {"rank": 8, "attacks": 7, "bonusInclusiveStars": 14, "damage": 700}},
{"kind": "league", "scope": "cp:1", "subject": "#00000200", "data": {"th": 15, "wars": 7, "attacks": 7, "stars": 21, "trueStars": 21, "damage": 700, "three": 7, "two": 0, "one": 0, "zero": 0, "missed": 0, "defenses": 7, "defStars": 14, "defDamage": 560, "dips": 0, "reaches": 0, "avgPosition": 1, "avgDistance": 0}},
{"kind": "season", "scope": "2024-01-01/2024-01-29", "subject": "#00000200", "data": {"th": 15, "donated": 0, "versusAttacks": 2, "trophies": -7, "endTrophies": 1200, "versus": 0, "warStars": 9, "cwlStars": 7, "gold": 0, "elixir": 1, "dark": 2, "games": 500, "loot": 40, "contributed": 20}},
{"kind": "member", "scope": "2024-01-15", "subject": "#00000200", "data": {"th": 15, "trophies": 1200, "role": "Mem", "preference": "out", "tier": "Gold", "labPercent": 90, "heroPercent": 80, "level:King": 40, "achievement:Gold Grab": 1234, "level:Orb": 8}},
{"kind": "raid", "scope": "2024-01-05", "subject": "#00000200", "data": {"loot": 1200, "limit": 5, "bonus": 1, "attacks": 6, "missed": 0, "participation": 1, "weekends": 1}},
{"kind": "raid", "scope": "2024-01-15/52", "subject": "#00000200", "data": {"loot": 1200, "limit": 5, "bonus": 1, "attacks": 6, "missed": 0, "participation": 1, "weekends": 52}},
{"kind": "last", "scope": "2024-01-01/2024-02-01/alle", "subject": "#00000200", "data": {"wars": 5, "lastDay": "2024-01-01"}}
]
}
$data$; c uuid:='00000000-0000-4000-8000-000000000001';r jsonb;
begin
r:=public.cwl_clashperk_batch(c,p);
if (r->>'added')::int<>45 then raise exception 'unexpected preview %',r;end if;
perform public.cwl_clashperk_batch(c,p,r->>'revision');
r:=public.cwl_clashperk_batch(c,p);
if (r->>'identical')::int<>45 then raise exception 'unexpected repeat %',r;end if;
end $$;
reset role;
do $$
declare src uuid:='00000000-0000-4000-8000-000000000001'; dst uuid:=gen_random_uuid(); witness jsonb; receipt uuid; payload jsonb; preview jsonb;
begin
insert into public.cwl_clans(id,name,clash_tag,owner_user_id) values(dst,'TEST Restore','#000002',auth.uid());
insert into public.cwl_cloud_profiles(clan_id,updated_by,profile_json)
select dst,auth.uid(),profile_json||'{"members":[],"cwlLive":{"rounds":[],"warCount":0}}'::jsonb from public.cwl_cloud_profiles where clan_id=src;
set local role authenticated;
witness:=public.cwl_issue_owned_backup_witness(array[src]);
receipt:=(witness#>>'{server_receipt,id}')::uuid;
payload:=witness->'snapshot';
preview:=public.cwl_restore_witnessed_pristine_clan(receipt,payload,dst,1,null,false,null);
perform public.cwl_restore_witnessed_pristine_clan(receipt,payload,dst,1,preview->>'target_fingerprint',true,'RESTORE_ORIGINAL_TO_EMPTY_CLAN');
if (select count(*) from private.cwl_clashperk_evidence where clan_id=dst)<>45
 or (select count(*) from public.cwl_stat_wars where clan_id=dst)<>10
 or exists(select kind,scope,subject,data from private.cwl_clashperk_evidence where clan_id=src except select kind,scope,subject,data from private.cwl_clashperk_evidence where clan_id=dst)
 then raise exception 'Missing evidence';end if;
end $$;
select 'restore passed' as result; rollback;
