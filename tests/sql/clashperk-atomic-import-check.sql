-- PostgreSQL 17: execute draft RPC with realistic RLS and adversarial payloads.
-- All objects/rows are synthetic, run only in an ephemeral CI database.
\set ON_ERROR_STOP on
create function public.clashperk_test_payload(
 p_id text,p_clan text default '#99JP2RL2'
) returns jsonb language sql immutable set search_path=''
as $$
 select jsonb_build_object(
  'clanTag',p_clan,
  'wars',jsonb_build_array(jsonb_build_object(
    'war_key','cp:'||p_id,
    'war_type','normal',
    'started_at',to_char(
      ('2026-01-01 00:00:00+00'::timestamptz +
        (p_id::integer)*interval '1 day') at time zone 'UTC',
      'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'team_size',2,'opponent_tag','#2PYL','opponent_name','Synthetic Enemy'
  )),
  'attacks',jsonb_build_array(
   jsonb_build_object(
    'war_key','cp:'||p_id,'attacker_tag','#8PYL','attack_order',1,
    'attacker_name','Synthetic Player','attacker_th',18,
    'defender_tag','#2QPYL','defender_name','Synthetic Enemy','defender_th',18,
    'stars',3,'destruction',100
   ),
   jsonb_build_object(
    'war_key','cp:'||p_id,'attacker_tag','#8PYL','attack_order',2,
    'attacker_name','Synthetic Player','attacker_th',18,
    'defender_tag','#2QPYL','defender_name','Synthetic Enemy','defender_th',18,
    'stars',2,'destruction',90
   )
  ),
  'missed',jsonb_build_array(
   jsonb_build_object(
    'war_key','cp:'||p_id,'player_tag','#QPYL',
    'player_name','No Attack','missed_count',2
   )
  )
 )
$$;
-- Only signed-in members with editor rights may execute. The function is
-- SECURITY INVOKER; table writes still require the existing policies.
do $$
begin
 if (select p.prosecdef from pg_proc p
     where p.oid='public.cwl_import_clashperk_verified_atomic(uuid,jsonb)'::regprocedure) then
  raise exception 'Unsafe SECURITY DEFINER import';
 end if;
 if has_function_privilege('anon','public.cwl_import_clashperk_verified_atomic(uuid,jsonb)','EXECUTE')
 or has_function_privilege('public','public.cwl_import_clashperk_verified_atomic(uuid,jsonb)','EXECUTE') then
  raise exception 'Public import EXECUTE grant';
 end if;
 if not has_function_privilege('authenticated','public.cwl_import_clashperk_verified_atomic(uuid,jsonb)','EXECUTE') then
  raise exception 'Editor cannot call atomic import RPC';
 end if;
end
$$;

set role authenticated;
set request.jwt.claim.sub='44444444-4444-4444-8444-444444444444';
do $$
begin
 begin
  perform public.cwl_import_clashperk_verified_atomic(
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   public.clashperk_test_payload('100'));
  raise exception 'Viewer was incorrectly allowed to write';
 exception when insufficient_privilege then null;
 end;
end
$$;

set request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
do $$
declare v jsonb;
begin
 v:=public.cwl_import_clashperk_verified_atomic(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  public.clashperk_test_payload('100'));
 if v->>'inserted'<>'1' or v->>'attacks'<>'2' or
    v->>'missed'<>'1' or v->>'completeWars'<>'1' then
  raise exception 'Incorrect first import result %',v;
 end if;
 if not exists (select 1 from public.cwl_stat_wars
  where war_key='cp:100' and finalized and missed_log_complete and
  jsonb_array_length(roster_tags)=2) then
  raise exception 'War not finalized with verified attack slots';
 end if;
 -- Reupload is idempotent; neither attacks nor misses double-count.
 v:=public.cwl_import_clashperk_verified_atomic(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  public.clashperk_test_payload('100'));
 if v->>'extended'<>'1' then
  raise exception 'Reimport not identified as extension';
 end if;
 if (select count(*) from public.cwl_stat_attacks where war_key='cp:100')<>2 or
    (select count(*) from public.cwl_stat_missed where war_key='cp:100')<>1 then
  raise exception 'Duplicate attack or missed on reimport';
 end if;
end
$$;

-- A late invalid Missed row must undo the newly inserted war + its attacks.
do $$
declare v jsonb;
begin
 v:=pg_catalog.jsonb_set(public.clashperk_test_payload('101'),
  '{missed,0,missed_count}','3'::jsonb);
 begin
  perform public.cwl_import_clashperk_verified_atomic(
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',v);
  raise exception 'Expected late Missed validation failure';
 exception when sqlstate '22023' then null;
 end;
 if exists(select 1 from public.cwl_stat_wars where war_key='cp:101') or
    exists(select 1 from public.cwl_stat_attacks where war_key='cp:101') then
  raise exception 'PARTIAL IMPORT survived transaction rollback';
 end if;
end
$$;

-- An attacker with two different counts for the same saved attack causes a
-- hard conflict and rolls back any newly inserted rows in that upload.
do $$
declare v jsonb;
begin
 v:=pg_catalog.jsonb_set(public.clashperk_test_payload('100'),
  '{attacks,0,stars}','0'::jsonb);
 begin
  perform public.cwl_import_clashperk_verified_atomic(
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',v);
  raise exception 'Expected conflicting evidence failure';
 exception when unique_violation then null;
 end;
 if (select stars from public.cwl_stat_attacks where war_key='cp:100'
     and attacker_tag='#8PYL' and attack_order=1)<>3 then
  raise exception 'Previously verified attack was overwritten';
 end if;
end
$$;

-- A partial historical war is finished as a known result but never pretends
-- to have full Missed coverage until later original logs prove the slots.
do $$
declare v jsonb;
begin
 v:=public.clashperk_test_payload('102');
 v:=pg_catalog.jsonb_set(v,'{attacks}',jsonb_build_array(v#>'{attacks,0}'));
 v:=pg_catalog.jsonb_set(v,'{missed}','[]'::jsonb);
 perform public.cwl_import_clashperk_verified_atomic(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',v);
 if not exists(select 1 from public.cwl_stat_wars
  where war_key='cp:102' and finalized and not missed_log_complete) then
  raise exception 'Partial war incorrectly claimed zero missing attacks';
 end if;
 perform public.cwl_import_clashperk_verified_atomic(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  public.clashperk_test_payload('102'));
 if not exists(select 1 from public.cwl_stat_wars
  where war_key='cp:102' and finalized and missed_log_complete) then
  raise exception 'Late verified Missed evidence did not complete war';
 end if;
 if (select count(*) from public.cwl_stat_attacks where war_key='cp:102')<>2 then
  raise exception 'Late reimport created duplicate attacks';
 end if;
end
$$;

-- Other tenant cannot be given the first clan's data by tampering clan_id.
do $$
begin
 begin
  perform public.cwl_import_clashperk_verified_atomic(
   'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
   public.clashperk_test_payload('103'));
  raise exception 'Tenant hop was incorrectly allowed';
 exception when insufficient_privilege then null;
 end;
 if exists(select 1 from public.cwl_stat_wars where war_key='cp:103') then
  raise exception 'Cross-tenant war leaked';
 end if;
end
$$;

-- Identical API and ClashPerk wars may both be stored AS SOURCE EVIDENCE,
-- but the read model counts each only once. Never blindly skip a full
-- Missed import based on metadata alone.
reset role;
insert into public.cwl_stat_wars(
 clan_id,war_key,war_type,started_at,team_size,
 opponent_tag,opponent_name,source,finalized
) values(
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
 'normal:api-collision','normal',
 ('2026-01-01 00:00:00+00'::timestamptz + 104*interval '1 day'),
 2,'#2PYL','API Synthetic','api',true
);
insert into public.cwl_stat_attacks (
 clan_id,war_key,attacker_tag,attack_order,attacker_name,attacker_th,
 defender_tag,defender_name,defender_th,stars,destruction
) values
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','normal:api-collision',
 '#8PYL',1,'Synthetic Player',18,'#2QPYL','Synthetic Enemy',18,3,100),
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','normal:api-collision',
 '#8PYL',2,'Synthetic Player',18,'#2QPYL','Synthetic Enemy',18,2,90);
set role authenticated;
set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$
declare v jsonb;
begin
 v:=public.cwl_import_clashperk_verified_atomic(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  public.clashperk_test_payload('104'));
 if v->>'inserted'<>'1' or v->>'skippedApi'<>'0' or
    v->>'completeWars'<>'1' then
  raise exception 'Verified API source alias was not preserved: %',v;
 end if;
 if (select count(*) from public.cwl_stat_attacks where war_key='cp:104')<>2 or
    (select count(*) from public.cwl_stat_missed where war_key='cp:104')<>1 or
    (select count(*) from public.cwl_stat_attacks where war_key='normal:api-collision')<>2 then
  raise exception 'API/ClashPerk source evidence not retained';
 end if;
 v:=public.cwl_import_clashperk_verified_atomic(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  public.clashperk_test_payload('104'));
 if v->>'extended'<>'1' then
  raise exception 'Repeated API-overlap upload duplicated war';
 end if;
end
$$;

-- The original UF 2 failure: API and ClashPerk start timestamps are
-- exactly one day apart. Both sources must be accepted and kept auditable.
reset role;
insert into public.cwl_stat_wars(
 clan_id,war_key,war_type,started_at,team_size,
 opponent_tag,opponent_name,source,finalized
) values(
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
 'cwl:api-day-shift','cwl',
 ('2026-01-01 00:00:00+00'::timestamptz + 109*interval '1 day' - interval '1 day'),
 2,'#2QPY','API Synthetic','api',true
);
insert into public.cwl_stat_attacks(
 clan_id,war_key,attacker_tag,attack_order,attacker_name,attacker_th,
 defender_tag,defender_name,defender_th,stars,destruction
) values
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','cwl:api-day-shift',
 '#8PYL',1,'Synthetic Player',18,'#2QPYL','Synthetic Enemy',18,3,100),
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','cwl:api-day-shift',
 '#9PYL',1,'Another Player',18,'#2QLL','Synthetic Enemy',18,2,75);
set role authenticated;
set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$
declare v jsonb; out jsonb;
begin
 v:=public.clashperk_test_payload('109');
 v:=pg_catalog.jsonb_set(v,'{wars,0,war_type}','"cwl"'::jsonb);
 v:=pg_catalog.jsonb_set(v,'{wars,0,opponent_tag}','"#2QPY"'::jsonb);
 v:=pg_catalog.jsonb_set(v,'{attacks,1,attacker_tag}','"#9PYL"'::jsonb);
 v:=pg_catalog.jsonb_set(v,'{attacks,1,attack_order}','1'::jsonb);
 v:=pg_catalog.jsonb_set(v,'{attacks,1,defender_tag}','"#2QLL"'::jsonb);
 v:=pg_catalog.jsonb_set(v,'{attacks,1,destruction}','75'::jsonb);
 v:=pg_catalog.jsonb_set(v,'{missed}','[]'::jsonb);
 out:=public.cwl_import_clashperk_verified_atomic(
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',v);
 if out->>'inserted'<>'1' or out->>'attacks'<>'2' then
  raise exception '24-hour verified CWL alias was rejected: %',out;
 end if;
end
$$;

-- Same opponent/size/date is insufficient if a single API attack is
-- missing or has a different result. Entire transaction must roll back.
reset role;
insert into public.cwl_stat_wars(
 clan_id,war_key,war_type,started_at,team_size,
 opponent_tag,opponent_name,source,finalized
) values(
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
 'normal:partial-api','normal',
 ('2026-01-01 00:00:00+00'::timestamptz + 110*interval '1 day'),
 2,'#2PYL','API Synthetic','api',true
);
insert into public.cwl_stat_attacks(
 clan_id,war_key,attacker_tag,attack_order,attacker_name,attacker_th,
 defender_tag,defender_name,defender_th,stars,destruction
) values(
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','normal:partial-api',
 '#8PYL',1,'Synthetic Player',18,'#2QPYL','Synthetic Enemy',18,3,100);
set role authenticated;
set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$
begin
 begin
  perform public.cwl_import_clashperk_verified_atomic(
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   public.clashperk_test_payload('110'));
  raise exception 'Unsafe merge of partial API evidence';
 exception when unique_violation then null;
 end;
 if exists(select 1 from public.cwl_stat_wars where war_key='cp:110') then
  raise exception 'Partial API overlap survived rollback';
 end if;
end
$$;

-- An editor is not allowed to create a war for a second linked app clan.
do $$
begin
 begin
  perform public.cwl_import_clashperk_verified_atomic(
   'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
   public.clashperk_test_payload('105','#2JGC2J8VG'));
  raise exception 'Editor could write other tenant';
 exception when insufficient_privilege then null;
 end;
end
$$;

-- Owner of tenant B may import B alone, without changing tenant A.
set request.jwt.claim.sub='33333333-3333-4333-8333-333333333333';
do $$
declare v jsonb;
begin
 v:=public.cwl_import_clashperk_verified_atomic(
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  public.clashperk_test_payload('106','#2JGC2J8VG'));
 if v->>'inserted'<>'1' then
  raise exception 'Second tenant owner import failed';
 end if;
end
$$;
-- Read isolation must hold as strongly as write isolation. A real HTTP
-- test caught this missing assertion in the earlier synthetic fixture.
set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$
begin
 if exists(select 1 from public.cwl_stat_wars where war_key='cp:106') then
  raise exception 'First clan owner can SELECT another clan''s war';
 end if;
 if not exists(select 1 from public.cwl_stat_wars where war_key='cp:100') then
  raise exception 'First clan owner lost its own war';
 end if;
end
$$;
set request.jwt.claim.sub='44444444-4444-4444-8444-444444444444';
do $$
begin
 if exists(select 1 from public.cwl_stat_wars where war_key='cp:106') then
  raise exception 'Viewer can SELECT another clan''s war';
 end if;
 if not exists(select 1 from public.cwl_stat_wars where war_key='cp:100') then
  raise exception 'Viewer cannot read own clan''s war';
 end if;
end
$$;
reset role;

-- CWL permits ONE attack per player and the server must verify its own
-- missed-count capacity independently of the browser's preview.
set role authenticated;
set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$
declare v jsonb; out jsonb;
begin
 v:=public.clashperk_test_payload('107');
 v:=pg_catalog.jsonb_set(v,'{wars,0,war_type}','"cwl"'::jsonb);
 v:=pg_catalog.jsonb_set(v,'{attacks}',jsonb_build_array(v#>'{attacks,0}'));
 v:=pg_catalog.jsonb_set(v,'{missed,0,missed_count}','1'::jsonb);
 out:=public.cwl_import_clashperk_verified_atomic(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',v);
 if out->>'completeWars'<>'1' or
    (select war_type from public.cwl_stat_wars where war_key='cp:107')<>'cwl' or
    (select count(*) from public.cwl_stat_attacks where war_key='cp:107')<>1 then
  raise exception 'CWL one-attack coverage was not verified';
 end if;
 v:=public.clashperk_test_payload('112');
 v:=pg_catalog.jsonb_set(v,'{wars,0,war_type}','"cwl"'::jsonb);
 v:=pg_catalog.jsonb_set(v,'{missed,0,missed_count}','1'::jsonb);
 begin
  perform public.cwl_import_clashperk_verified_atomic(
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',v);
  raise exception 'Incorrectly accepted second CWL attack';
 exception when sqlstate '22023' then null;
 end;
 if exists(select 1 from public.cwl_stat_wars where war_key='cp:112') then
  raise exception 'Partial invalid CWL imported despite rollback';
 end if;
end
$$;
-- A historical import can have a stale true completeness marker even
-- though only part of the roster is evidenced. A verified reimport must
-- recompute from actual slots and remove that false claim.
set role authenticated;
set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$
declare v jsonb;
begin
 v:=public.clashperk_test_payload('150');
 v:=pg_catalog.jsonb_set(v,'{attacks}',jsonb_build_array(v#>'{attacks,0}'));
 v:=pg_catalog.jsonb_set(v,'{missed}','[]'::jsonb);
 perform public.cwl_import_clashperk_verified_atomic(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',v);
end
$$;
reset role;
update public.cwl_stat_wars set
 missed_log_complete=true,roster_tags='["#8PYL"]'::jsonb
where clan_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
 and war_key='cp:150';
set role authenticated;
set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$
declare v jsonb;
begin
 v:=public.clashperk_test_payload('150');
 v:=pg_catalog.jsonb_set(v,'{attacks}',jsonb_build_array(v#>'{attacks,0}'));
 v:=pg_catalog.jsonb_set(v,'{missed}','[]'::jsonb);
 perform public.cwl_import_clashperk_verified_atomic(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',v);
 if exists(select 1 from public.cwl_stat_wars where war_key='cp:150'
  and (missed_log_complete or roster_tags is not null or not finalized)) then
  raise exception 'Stale imported completeness was not safely recalculated';
 end if;
end
$$;
reset role;

reset role;

do $$
begin
 if (select count(*) from public.cwl_stat_wars
     where clan_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')<>9 then
  raise exception 'Unexpected main tenant war count';
 end if;
 if (select count(*) from public.cwl_stat_wars
     where clan_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')<>1 then
  raise exception 'Unexpected second tenant war count';
 end if;
end
$$;
select 'clashperk-atomic-rpc: all owner/editor/viewer/rollback/tenant/API/retry checks passed' as result;


-- v1.22.2 regression: old ClashPerk imports used GLOBAL war attack
-- numbers (11/45) but current parser uses 1/2 for each player.
-- All attack facts MUST match before any technical PK rekeying.
reset role;
insert into public.cwl_stat_wars(
 clan_id,war_key,war_type,started_at,team_size,opponent_tag,
 opponent_name,source,finalized)
values(
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','cp:180','normal',
 '2026-01-01'::timestamptz+180*interval '1 day',
 2,'#2PYL','Old ClashPerk Source','import',true);
insert into public.cwl_stat_attacks(
 clan_id,war_key,attacker_tag,attack_order,attacker_name,attacker_th,
 defender_tag,defender_name,defender_th,stars,destruction)
values
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','cp:180',
 '#8PYL',11,'Synthetic Player',18,'#2QPYL','Synthetic Enemy',18,3,100),
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','cp:180',
 '#8PYL',45,'Synthetic Player',18,'#2QPYL','Synthetic Enemy',18,2,90);
set role authenticated;
set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$
declare v jsonb;
begin
 v:=public.cwl_import_clashperk_canonical_atomic(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  public.clashperk_test_payload('180'));
 if v->>'extended'<>'1' or v->>'inserted'<>'0'
    or v->>'reconciledLegacyAttacks'<>'2' then
   raise exception 'Legacy import rekey failed: %',v;
 end if;
 if (select count(*) from public.cwl_stat_attacks where war_key='cp:180')<>2 or
    (select count(*) from public.cwl_stat_attacks where war_key='cp:180'
       and attack_order in (1,2))<>2 or
    (select count(*) from public.cwl_stat_attacks where war_key='cp:180'
       and defender_tag='#2QPYL' and
        ((stars=3 and destruction=100 and attack_order=1) or
         (stars=2 and destruction=90 and attack_order=2)))<>2 then
   raise exception 'Historical attack facts were not preserved during rekey';
 end if;
 v:=public.cwl_import_clashperk_canonical_atomic(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  public.clashperk_test_payload('180'));
 if v->>'extended'<>'1' or
    (select count(*) from public.cwl_stat_attacks where war_key='cp:180')<>2
 then raise exception 'Legacy import is not idempotent';end if;
end
$$;

-- A partial old log containing only the second attack must match by
-- full evidence, not by its old order of 56 or its input position.
reset role;
insert into public.cwl_stat_wars(
 clan_id,war_key,war_type,started_at,team_size,
 opponent_tag,opponent_name,source,finalized)
values(
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','cp:182','normal',
 '2026-01-01'::timestamptz+182*interval '1 day',
 2,'#2PYL','Old Partial Log','import',true);
insert into public.cwl_stat_attacks(
 clan_id,war_key,attacker_tag,attack_order,attacker_name,attacker_th,
 defender_tag,defender_name,defender_th,stars,destruction)
values(
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','cp:182',
 '#8PYL',56,'Synthetic Player',18,'#2QPYL','Synthetic Enemy',18,2,90);
set role authenticated;
set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$
declare v jsonb;
begin
 v:=public.cwl_import_clashperk_canonical_atomic(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  public.clashperk_test_payload('182'));
 if v->>'reconciledLegacyAttacks'<>'1' or
  (select count(*) from public.cwl_stat_attacks where war_key='cp:182')<>2 or
  not exists(select 1 from public.cwl_stat_attacks
    where war_key='cp:182' and attack_order=1 and stars=3) or
  not exists(select 1 from public.cwl_stat_attacks
    where war_key='cp:182' and attack_order=2 and stars=2) then
  raise exception 'Partial old attack was lost or duplicated: %',v;
 end if;
end
$$;

-- Genuine contradiction MUST stop the entire batch. A new war in the
-- same upload may not survive when a previously saved old attack differs.
reset role;
insert into public.cwl_stat_wars(
 clan_id,war_key,war_type,started_at,team_size,
 opponent_tag,opponent_name,source,finalized)
values(
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','cp:181','normal',
 '2026-01-01'::timestamptz+181*interval '1 day',
 2,'#2PYL','Conflicting Old Log','import',true);
insert into public.cwl_stat_attacks(
 clan_id,war_key,attacker_tag,attack_order,attacker_name,attacker_th,
 defender_tag,defender_name,defender_th,stars,destruction)
values(
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','cp:181',
 '#8PYL',17,'Synthetic Player',18,'#2QLL','DIFFERENT DEFENDER',18,3,100);
set role authenticated;
set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$
declare payload jsonb;
begin
 payload:=public.clashperk_test_payload('183');
 payload:=jsonb_set(payload,'{wars}',
   (payload->'wars')||(public.clashperk_test_payload('181')->'wars'));
 payload:=jsonb_set(payload,'{attacks}',
   (payload->'attacks')||(public.clashperk_test_payload('181')->'attacks'));
 payload:=jsonb_set(payload,'{missed}',
   (payload->'missed')||(public.clashperk_test_payload('181')->'missed'));
 begin
  perform public.cwl_import_clashperk_canonical_atomic(
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',payload);
  raise exception 'Genuine historical mismatch was silently accepted';
 exception when unique_violation then null;
 end;
 if exists(select 1 from public.cwl_stat_wars where war_key='cp:183') or
    exists(select 1 from public.cwl_stat_attacks where war_key='cp:183') or
    (select count(*) from public.cwl_stat_attacks where war_key='cp:181')<>1 or
    (select attack_order from public.cwl_stat_attacks where war_key='cp:181')<>17
 then raise exception 'Failed batch was partially imported or old evidence changed'; end if;
end
$$;

-- No cross-tenant write, and viewer cannot invoke the new version either.
set request.jwt.claim.sub='44444444-4444-4444-8444-444444444444';
do $$
begin
 begin
  perform public.cwl_import_clashperk_canonical_atomic(
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    public.clashperk_test_payload('184'));
  raise exception 'Viewer unexpectedly allowed to rekey';
 exception when insufficient_privilege then null;
 end;
end
$$;
reset role;

-- A Missed-only follow-up must remain accepted for an older ClashPerk war.
-- Without an accompanying Attack Log, historical attack PKs are untouched.
-- The user can upload the full attack log later for safe canonicalization.
reset role;
insert into public.cwl_stat_wars(
 clan_id,war_key,war_type,started_at,team_size,opponent_tag,
 opponent_name,source,finalized)
values(
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','cp:185','normal',
 '2026-01-01'::timestamptz+185*interval '1 day',
 2,'#2PYL','Older Missed-only Source','import',true);
insert into public.cwl_stat_attacks(
 clan_id,war_key,attacker_tag,attack_order,attacker_name,attacker_th,
 defender_tag,defender_name,defender_th,stars,destruction)
values
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','cp:185',
 '#8PYL',11,'Synthetic Player',18,'#2QPYL','Synthetic Enemy',18,3,100),
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','cp:185',
 '#8PYL',45,'Synthetic Player',18,'#2QPYL','Synthetic Enemy',18,2,90);
set role authenticated;
set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $missed_case$
declare payload jsonb; out jsonb;
begin
 payload:=jsonb_set(public.clashperk_test_payload('185'),
    '{attacks}','[]'::jsonb);
 out:=public.cwl_import_clashperk_canonical_atomic(
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',payload);
 if out->>'extended'<>'1' or out->>'missed'<>'1' or
    out->>'reconciledLegacyAttacks'<>'0' then
   raise exception 'Missed-only reimport rejected: %',out;
 end if;
 if (select count(*) from public.cwl_stat_attacks
      where war_key='cp:185' and attack_order in(11,45))<>2 or
    (select count(*) from public.cwl_stat_missed
      where war_key='cp:185' and player_tag='#QPYL'
        and missed_count=2)<>1 then
   raise exception 'Missed-only import incorrectly modified stored attack keys';
 end if;
 out:=public.cwl_import_clashperk_canonical_atomic(
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',payload);
 if out->>'extended'<>'1' or
    (select count(*) from public.cwl_stat_missed where war_key='cp:185')<>1
 then raise exception 'Missed-only reupload was not idempotent'; end if;
end
$missed_case$;
reset role;

select 'legacy global-to-per-player attack order and missed-only follow-ups: verified' as result;

-- Enrichment uses the existing transaction and tenant authorization.
do $$
begin
  if has_function_privilege('anon','public.cwl_import_clashperk_enriched_atomic(uuid,jsonb)','EXECUTE')
     or (select prosecdef from pg_proc where oid='public.cwl_import_clashperk_enriched_atomic(uuid,jsonb)'::regprocedure)
  then raise exception 'Unrestricted enriched import'; end if;
end
$$;
set role authenticated;
set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$
declare
  clan uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  original jsonb := public.clashperk_test_payload('244');
  partial jsonb := jsonb_set(jsonb_set(original,'{attacks,0,attacker_th}','null'),'{attacks,0,defender_th}','17');
  result jsonb;
begin
  perform public.cwl_import_clashperk_enriched_atomic(clan,partial);
  result := public.cwl_import_clashperk_enriched_atomic(clan,original);
  if (result->>'enrichedAttacks')::integer <> 1 or not exists (
    select 1 from public.cwl_stat_attacks where clan_id=clan and war_key='cp:244'
    and attack_order=1 and attacker_th=18 and defender_th=17
  ) then raise exception 'Metadata enrichment failed or replaced a known value'; end if;
  result := public.cwl_import_clashperk_enriched_atomic(clan,original);
  if (result->>'enrichedAttacks')::integer <> 0 then raise exception 'Reimport enriched rows again'; end if;
  perform set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
  begin
    perform public.cwl_import_clashperk_enriched_atomic(clan,original);
    raise exception 'Viewer wrote metadata';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
  begin
    perform public.cwl_import_clashperk_enriched_atomic(clan,original);
    raise exception 'Cross-clan metadata write';
  exception when insufficient_privilege then null;
  end;
end
$$;
reset role;

-- Two scheduler lanes may try older and newer snapshots in either order.
do $$
begin
  if has_function_privilege('authenticated','public.cwl_record_api_stat_war(uuid,jsonb,jsonb,jsonb)','EXECUTE')
   or has_function_privilege('anon','public.cwl_record_api_stat_war(uuid,jsonb,jsonb,jsonb)','EXECUTE') then
    raise exception 'Service writer was granted to a browser role';
  end if;
end
$$;
set role service_role;
do $$
declare
  clan uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  other uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  input jsonb := public.clashperk_test_payload('242');
  war jsonb;
  attacks jsonb := input->'attacks';
  missed jsonb := input->'missed';
begin
  war := (input->'wars'->0) || jsonb_build_object('war_key','normal:fixture:atomic',
    'source','api','source_clash_tag','#99JP2RL2','finalized',false,'missed_log_complete',false,
    'roster_tags',jsonb_build_array('#8PYL','#QPYL'));
  if public.cwl_record_api_stat_war(other,war,attacks,'[]') <> 'out_of_scope' then
    raise exception 'Wrong linked clan accepted';
  end if;
  if public.cwl_record_api_stat_war(clan,war,attacks,'[]') <> 'saved' then
    raise exception 'Provisional snapshot missing';
  end if;
  war := war || '{"finalized":true,"missed_log_complete":true}'::jsonb;
  if public.cwl_record_api_stat_war(clan,war,attacks-1,missed) <> 'conflicting_attacks' then
    raise exception 'A missing observed attack permitted a false finalization';
  end if;
  if exists(select from public.cwl_stat_wars where clan_id=clan and war_key='normal:fixture:atomic' and finalized) then
    raise exception 'A conflicting ending left a finalized record';
  end if;
  if public.cwl_record_api_stat_war(clan,war,attacks,missed) <> 'saved' then
    raise exception 'Consistent official ending could not promote';
  end if;
  if public.cwl_record_api_stat_war(clan,war || '{"finalized":false,"missed_log_complete":false}',attacks-1,'[]') <> 'already_final' then
    raise exception 'A stale snapshot touched a confirmed result';
  end if;
  if not exists(select from public.cwl_stat_wars where clan_id=clan and war_key='normal:fixture:atomic' and finalized and missed_log_complete)
   or (select count(*) from public.cwl_stat_attacks where clan_id=clan and war_key='normal:fixture:atomic')<>2
   or (select sum(missed_count) from public.cwl_stat_missed where clan_id=clan and war_key='normal:fixture:atomic')<>2 then
    raise exception 'Final proof did not survive replay';
  end if;
end
$$;
reset role;

begin;
set role service_role;
do $$
declare x jsonb:=public.clashperk_test_payload('295');
begin
 if public.cwl_record_api_stat_war('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
 (x#>'{wars,0}')||'{"source":"api","war_key":"normal:test:partial","finalized":false,"source_clash_tag":"#99JP2RL2","roster_tags":["#8PYL","#QPYL"],"missed_log_complete":false}'::jsonb,x->'attacks','[]')<>'saved' then raise exception 'stage failed'; end if;
end $$;
reset role;
set role authenticated;
set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$
declare x jsonb:=public.clashperk_test_payload('295'); c uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
begin
 begin
 perform public.cwl_import_clashperk_enriched_atomic(c,jsonb_set(x,'{attacks,1,stars}','1'));
 raise exception 'conflicting subset accepted';
 exception when unique_violation then null; end;
 if public.cwl_import_clashperk_enriched_atomic(c,x)->>'inserted'<>'1' then raise exception 'completion rejected'; end if;
 if public.cwl_import_clashperk_enriched_atomic(c,x)->>'inserted'<>'0' then raise exception 'duplicate'; end if;
end $$;
rollback;
