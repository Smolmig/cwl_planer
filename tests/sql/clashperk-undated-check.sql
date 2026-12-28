-- Disposable fixture only. Both supported undated snapshot kinds, hash
-- compatibility with the browser, replay, forged/subset digests and tenant isolation.
begin;
set local role authenticated;
set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
do $$
declare
 c uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 p jsonb:=jsonb_build_object('clanTag',(select clash_tag from public.cwl_clans where id=c),
 'wars','[]'::jsonb,'attacks','[]'::jsonb,'missed','[]'::jsonb,
 'facts','[
 {"kind":"raid","scope":"u:1e4f483d0d1abca71b1d8527660f7a1c4989d61c076d26e0a8cc8d6da2aafac0","subject":"#GQL","data":{"attacks":6,"bonus":1,"limit":5,"loot":1200,"missed":0,"participation":1,"weekends":52}},
 {"kind":"war","scope":"u:f12c85d67cae65ba7d9b7d0e9e9191de242309ef172da3629f2ef2e01716821e","subject":"#GQL","data":{"attacks":1,"avgDistance":-1.25,"one":0,"stars":3,"three":1,"two":0,"zero":0}}
 ]'::jsonb);
 q jsonb; rev text;
begin
 rev:=public.cwl_clashperk_batch(c,p)->>'revision';
 if exists(select from private.cwl_clashperk_evidence) then raise exception 'Undated preview wrote';end if;
 perform public.cwl_clashperk_batch(c,p,rev);
 if public.cwl_clashperk_batch(c,p)->>'identical'<>'2' then raise exception 'Undated repeat not identical';end if;
 if exists(select from public.cwl_stat_wars) then
  -- fixture might already contain unrelated wars: only reject imported source
  if exists(select from public.cwl_stat_wars where war_key like 'u:%') then raise exception 'Undated created war';end if;
 end if;
 q:=jsonb_set(p,'{facts,0,scope}',to_jsonb('u:'||repeat('0',64)));
 begin
  perform public.cwl_clashperk_batch(c,q,public.cwl_clashperk_batch(c,q)->>'revision');
  raise exception 'Forged digest accepted';
 exception when raise_exception then if sqlerrm<>'Invalid undated snapshot digest' then raise;end if;end;
 q:=jsonb_set(p,'{facts,0,data,weekends}','1');
 begin
  perform public.cwl_clashperk_batch(c,q);
  raise exception 'Undated single weekend accepted';
 exception when raise_exception then if sqlerrm<>'Invalid undated source' then raise;end if;end;
 if (select count(*) from private.cwl_clashperk_evidence)<>2 then raise exception 'Partial undated write';end if;
 perform set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
 if exists(select from private.cwl_clashperk_evidence) then raise exception 'Undated viewer read';end if;
 begin perform public.cwl_clashperk_batch(c,p);raise exception 'Viewer preview';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
 begin perform public.cwl_clashperk_batch(c,p);raise exception 'Foreign tenant';exception when insufficient_privilege then null;end;
end $$;
rollback;
