-- Disposable fixture only. Clan Members (a dated snapshot) must not depend on import order:
-- as the very first import (no wars yet), later followed by wars, repeated, and in one batch with wars.
begin;
set local role authenticated;
set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
do $$
declare c uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; ct text:=(select upper(clash_tag) from public.cwl_clans where id=c);
 members jsonb:='[
  {"kind":"member","scope":"2026-12-15","subject":"#QGL","data":{"th":15,"trophies":1200,"role":"Mem","preference":"out","labPercent":90}},
  {"kind":"member","scope":"2026-12-15","subject":"#GGL","data":{"th":14,"trophies":900,"role":"Lead","preference":"in"}}]';
 first_batch jsonb; wars jsonb; r jsonb; n int; before_wars int;
begin
 select count(*) into before_wars from public.cwl_stat_wars where war_key like 'cp:%';
 if exists(select from private.cwl_clashperk_evidence where kind='member') then raise exception 'fixture already has member snapshots';end if;
 -- 1. Members ALONE as the first import: clan has no imported war at all.
 first_batch:=jsonb_build_object('clanTag',ct,'wars','[]'::jsonb,'attacks','[]'::jsonb,'missed','[]'::jsonb,'facts',members);
 r:=public.cwl_clashperk_batch(c,first_batch);
 if r->>'added'<>'2' or r->>'conflicts'<>'0' then raise exception 'Members-first preview: %',r;end if;
 if exists(select from private.cwl_clashperk_evidence where kind='member') then raise exception 'Preview wrote members';end if;
 perform public.cwl_clashperk_batch(c,first_batch,r->>'revision');
 select count(*) into n from private.cwl_clashperk_evidence where kind='member' and scope='2026-12-15';
 if n<>2 then raise exception 'Members-first stored % rows',n;end if;
 if (select count(*) from public.cwl_stat_wars where war_key like 'cp:%')<>before_wars then raise exception 'Members created a war';end if;
 -- 2. The same file again: identical, nothing new.
 r:=public.cwl_clashperk_batch(c,first_batch);
 if r->>'identical'<>'2' or r->>'added'<>'0' then raise exception 'Members repeat: %',r;end if;
 -- 3. Wars imported LATER (older than the snapshot date): no interaction with the stored snapshot.
 wars:='{"wars":[{"war_key":"cp:990101","war_type":"normal","started_at":"2025-11-09T10:00:00Z","team_size":1,"opponent_tag":"#QQL","opponent_name":"Synthetic"}],
  "attacks":[{"war_key":"cp:990101","attacker_tag":"#QGL","defender_tag":"#GGL","attack_order":1,"stars":3,"destruction":100}],"missed":[],"facts":[]}'::jsonb||jsonb_build_object('clanTag',ct);
 r:=public.cwl_clashperk_batch(c,wars);
 perform public.cwl_clashperk_batch(c,wars,r->>'revision');
 select count(*) into n from private.cwl_clashperk_evidence where kind='member' and scope='2026-12-15';
 if n<>2 then raise exception 'Later wars changed members: %',n;end if;
 -- 4. Members together with wars in ONE batch (other date) is accepted the same way.
 wars:=jsonb_set(wars,'{facts}',(select jsonb_agg(jsonb_set(m,'{scope}','"2026-12-16"')) from jsonb_array_elements(members) m));
 r:=public.cwl_clashperk_batch(c,wars);
 if r->>'added'<>'2' then raise exception 'Combined batch: %',r;end if;
 perform public.cwl_clashperk_batch(c,wars,r->>'revision');
 select count(*) into n from private.cwl_clashperk_evidence where kind='member';
 if n<>4 then raise exception 'Two snapshot dates expected 4 rows, got %',n;end if;
 -- 5. A future snapshot date is refused by the server as well (client bound = server bound).
 begin
  perform public.cwl_clashperk_batch(c,jsonb_set(first_batch,'{facts}',(select jsonb_agg(jsonb_set(m,'{scope}',to_jsonb((current_date+1)::text))) from jsonb_array_elements(members) m)));
  raise exception 'Future snapshot date accepted';
 exception when raise_exception then if sqlerrm<>'Invalid observation date' then raise;end if;end;
end $$;
rollback;
